-- Phase 1. Add stable business IDs without rewriting legacy tables, policies or URLs.
-- No transfer operation. One business per login until all legacy callers are retired.
set local lock_timeout='3s';
create schema cs_identity;
revoke all on schema cs_identity from public,anon,authenticated,service_role;

create table cs_identity.businesses (
 business_id uuid primary key default gen_random_uuid(),
 namespace uuid unique not null,
 owner_uid uuid unique references auth.users(id) on delete set null,
 generation integer not null default 1 check(generation=1),
 created_at timestamptz not null default now(),
 constraint same_owner_during_transition check(owner_uid is null or owner_uid=namespace),
 check(business_id<>namespace)
);
alter table cs_identity.businesses enable row level security;
revoke all on cs_identity.businesses from public,anon,authenticated,service_role;

-- Disallow reassigning a retired namespace, including on recreation of a login.
create function cs_identity.guard_binding() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.namespace is distinct from old.namespace or new.business_id is distinct from old.business_id
    or (new.owner_uid is distinct from old.owner_uid and new.owner_uid is not null)
 then raise exception 'Business binding is locked'; end if;
 return new;
end $$;
create trigger guard_business before update on cs_identity.businesses
 for each row execute function cs_identity.guard_binding();

create function cs_identity.provision_login() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into cs_identity.businesses(namespace,owner_uid) values(new.id,new.id);
 return new;
end $$;
revoke all on all functions in schema cs_identity from public,anon,authenticated,service_role;

-- Install and backfill atomically. Trigger creation serializes concurrent signups.
create trigger cs_provision_login after insert on auth.users
 for each row execute function cs_identity.provision_login();
insert into cs_identity.businesses(namespace,owner_uid)
 select id,id from auth.users;
do $$ begin
 if exists(select from auth.users u left join cs_identity.businesses b on b.owner_uid=u.id
    where b.business_id is null) then raise exception 'Incomplete account mapping'; end if;
end $$;

-- Resolve existing rows and future writes through the immutable namespace.
-- LEFT JOIN retains unmatched records for investigation. No guess based on email.
-- Private views are for the trusted backend only. Tokens remain login-scoped.
do $$
declare item record;
begin
 for item in select * from (values
  ('public','products','user_id'),('public','deleted_products','user_id'),
  ('public','product_history','user_id'),('public','categories','user_id'),
  ('public','category_covers','owner_id'),('public','variant_libraries','owner_id'),
  ('public','catalogues_definition','user_id'),('public','fields_definition','user_id'),
  ('public','user_settings','user_id'),('public','warehouses','user_id'),
  ('public','inventories','user_id'),('public','inventory_levels','user_id'),
  ('public','inventory_movements','user_id'),('public','orders','seller_user_id'),
  ('public','share_links','seller_user_id'),('public','stores','seller_user_id'),
  ('public','order_payments','seller_user_id'),('public','order_shipments','seller_user_id'),
  ('public','seller_integrations','seller_user_id'),('public','user_subscriptions','user_id'),
  ('public','r2_cleanup_queue','user_id'),('catshare_blush','assignments','owner_id'),
  ('public','store_homepage_configs','store_id'),('catshare_blush','search_copy','store_id')
 ) x(sch,tbl,col) loop
  if item.col='store_id' then
    execute format('create view cs_identity.%I with (security_invoker=true) as
      select b.business_id,t.* from %I.%I t left join public.stores s on s.id=t.store_id::text
      left join cs_identity.businesses b on b.namespace::text=s.seller_user_id',item.tbl,item.sch,item.tbl);
  else
    execute format('create view cs_identity.%I with (security_invoker=true) as
      select b.business_id,t.* from %I.%I t left join cs_identity.businesses b
      on b.namespace::text=t.%I::text',item.tbl,item.sch,item.tbl,item.col);
  end if;
 end loop;
end $$;
revoke all on all tables in schema cs_identity from public,anon,authenticated,service_role;

-- No UID parameter, client header or email can select another login.
create function public.cs_my_business_v1() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',b.business_id,'namespace',b.namespace,'generation',b.generation)
 from cs_identity.businesses b where b.owner_uid=auth.uid() and b.owner_uid=b.namespace
$$;
revoke all on function public.cs_my_business_v1() from public,anon,service_role;
grant execute on function public.cs_my_business_v1() to authenticated;
notify pgrst,'reload schema';
