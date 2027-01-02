-- Staging cutover. Run on a disposable restored DB only. Outside supabase/migrations.
-- Existing seller columns become immutable storage namespaces, not login identities.
begin;
do $$ begin
  if to_regclass('sandbox.accounts') is null or current_setting('catshare.disposable',true) is distinct from 'yes'
    then raise exception 'Disposable staging database required'; end if;
end $$;
set local lock_timeout='3s';
create schema business_private;
revoke all on schema business_private from public;
-- Upgrade the actual Phase 1 registry in place. Never mint replacement IDs
-- for existing accounts. Dependencies on this table follow its PostgreSQL OID.
do $$ begin
 if to_regprocedure('public.delete_user_account(uuid)') is not null then
  revoke all on function public.delete_user_account(uuid) from public,anon,authenticated,service_role;
 end if;
end $$;
lock table auth.users in share row exclusive mode;
lock table cs_identity.businesses in access exclusive mode;
do $$ begin
 if exists(select 1 from auth.users u full join cs_identity.businesses b on u.id=b.owner_uid
   where u.id is null or b.business_id is null or b.namespace<>u.id or b.generation<>1)
 then raise exception 'Unresolved Phase 1 identity'; end if;
end $$;
drop trigger cs_provision_login on auth.users;
drop trigger guard_business on cs_identity.businesses;
drop function cs_identity.guard_binding();
drop function cs_identity.provision_login();
drop function public.cs_my_business_v1();
alter table cs_identity.businesses set schema business_private;
alter table business_private.businesses rename column business_id to id;
alter table business_private.businesses
 drop constraint businesses_owner_uid_key,
 drop constraint businesses_owner_uid_fkey,
 drop constraint same_owner_during_transition,
 drop constraint businesses_generation_check,
 alter column namespace set default gen_random_uuid(),
 alter column owner_uid set not null,
 add foreign key(owner_uid) references auth.users(id) on delete restrict,
 add check(generation>0), add unique(id,namespace);
-- Preserve the locked private lookup used by the checkout service.
create view cs_identity.businesses with (security_invoker=true) as
 select id as business_id,namespace,owner_uid,generation,created_at from business_private.businesses;
revoke all on cs_identity.businesses from public,authenticated,anon,service_role;
create index businesses_by_owner on business_private.businesses(owner_uid);
create table business_private.events(
  request_id uuid primary key, business_id uuid not null references business_private.businesses,
  previous_owner uuid not null, next_owner uuid not null,
  generation integer not null, changed_at timestamptz not null default clock_timestamp(),
  unique(business_id,generation)
);
revoke all on all tables in schema business_private from public;

-- Provision new logins with a random namespace. Never reuse a previous owner's ID.
create function business_private.provision() returns trigger language plpgsql security definer
set search_path='' as $$
begin
  insert into business_private.businesses(owner_uid) values(new.id);
  return new;
end $$;
revoke all on function business_private.provision() from public;
create trigger provision_business after insert on auth.users
for each row execute function business_private.provision();
revoke all on function business_private.provision() from public;

create function business_private.bind_business() returns trigger language plpgsql
security definer set search_path='' as $$
declare resolved uuid;
begin
  if tg_op in ('UPDATE','DELETE') and old.business_id is null then
    raise exception 'Held record requires separate reconciliation';
  end if;
  if tg_op='DELETE' then return old; end if;
  if tg_argv[0]='store_id' then
    select s.business_id into strict resolved from public.stores s where s.id=new.store_id::text;
  else
    select id into strict resolved from business_private.businesses
      where namespace=(to_jsonb(new)->>tg_argv[0])::uuid;
  end if;
  if resolved is null or (new.business_id is not null and new.business_id<>resolved)
    or (tg_op='UPDATE' and old.business_id is distinct from resolved)
    then raise exception 'Cross-business assignment'; end if;
  new.business_id:=resolved;
  return new;
end $$;
revoke all on function business_private.bind_business() from public;

-- Column backfills must never enqueue notifications, trim history or change timestamps.
-- A regular role cannot disable constraint triggers. Preserve already-disabled states.
do $$
declare held boolean:=to_regclass('cs_identity.held_rows') is not null;
 mismatch boolean; item record; fk record; tr record; rel regclass; disabled text[];
begin
  if held then lock table cs_identity.held_rows in access exclusive mode; end if;
  for item in select * from (values
    ('public.user_subscriptions','user_id'), ('public.seller_integrations','seller_user_id'), ('public.stores','seller_user_id'), ('public.products','user_id'),
    ('public.categories','user_id'), ('public.category_covers','owner_id'),
    ('public.catalogues_definition','user_id'), ('public.deleted_products','user_id'),
    ('public.fields_definition','user_id'), ('public.variant_libraries','owner_id'),
    ('public.user_settings','user_id'), ('public.warehouses','user_id'),
    ('public.inventories','user_id'), ('public.inventory_levels','user_id'),
    ('public.inventory_movements','user_id'), ('public.orders','seller_user_id'),
    ('public.order_payments','seller_user_id'), ('public.order_shipments','seller_user_id'),
    ('public.product_history','user_id'), ('public.share_links','seller_user_id'),
    ('public.r2_cleanup_queue','user_id'), ('public.store_homepage_configs','store_id'),
    ('catshare_blush.search_copy','store_id'), ('catshare_blush.assignments','owner_id')
  ) as x(tbl,col) loop
    rel:=item.tbl::regclass;
    execute format('alter table %s add column business_id uuid references business_private.businesses(id) on delete restrict',rel);
    disabled:=array[]::text[];
    for tr in select tgname,tgenabled from pg_trigger where tgrelid=rel and not tgisinternal loop
      if tr.tgenabled='D' then continue; end if;
      if tr.tgenabled<>'O' then raise exception 'Review special trigger on %',rel; end if;
      execute format('alter table %s disable trigger %I',rel,tr.tgname);
      disabled:=array_append(disabled,tr.tgname);
    end loop;
    if item.col='store_id' then
      execute format('update %s t set business_id=s.business_id from public.stores s where s.id=t.store_id::text',rel);
    else
      execute format('update %s t set business_id=b.id from business_private.businesses b where b.namespace::text=t.%I::text',rel,item.col);
    end if;
    for tr in select unnest(disabled) as name loop
      execute format('alter table %s enable trigger %I',rel,tr.name);
    end loop;
    if held and item.tbl in ('public.stores','public.store_homepage_configs','public.warehouses','public.inventories') then
      -- Compare both ways. Refuse new, changed, missing or now-resolved records.
      execute format('select exists(
        select 1 from (select id::text k,sha256(convert_to((to_jsonb(t)-''business_id'')::text,''UTF8'')) fingerprint
          from %s t where business_id is null) a
        full join (select record_id k,fingerprint from cs_identity.held_rows where area=$1) b using(k,fingerprint)
        where a.k is null or b.k is null)',rel) into mismatch using item.tbl;
      if mismatch then raise exception 'Held record mismatch on %',rel; end if;
      -- Historical NULLs stay private. New writes must always have a business.
      execute format('alter table %s add constraint require_business check(business_id is not null) not valid',rel);
    else
      execute format('alter table %s alter column business_id set not null',rel);
    end if;
    execute format('create index on %s (business_id)',rel);
    for fk in select c.conname,a.attname from pg_constraint c
      join pg_attribute a on a.attrelid=rel and a.attnum=c.conkey[1]
      where c.conrelid=rel and c.contype='f' and c.confrelid='auth.users'::regclass loop
      if fk.attname is distinct from item.col then raise exception 'Unexpected auth dependency on %',rel; end if;
      execute format('alter table %s drop constraint %I, add foreign key (%I) references business_private.businesses(namespace) on delete restrict',rel,fk.conname,item.col);
    end loop;
    execute format('create trigger bind_business before insert or update or delete on %s for each row execute function business_private.bind_business(%L)',rel,item.col);
    -- Replace compatibility restrictions with the selected-workspace rules.
    for tr in select polname from pg_policy where polrelid=rel and polname in
      ('cs_business_guard','cs_business_read','cs_business_add','cs_business_edit','cs_business_remove') loop
      execute format('drop policy %I on %s',tr.polname,rel);
    end loop;
    -- Deny direct legacy callers after cutover. Existing privileged routes MUST be
    -- replaced before release. The staging service uses a trusted database connection.
    execute format('alter table %s enable row level security',rel);
    execute format('create policy block_legacy_identity on %s as restrictive for all to public using(false) with check(false)',rel);
  end loop;
end $$;

-- A previously missing store must never inherit an unclaimed homepage.
create function business_private.reserve_parent() returns trigger language plpgsql
security definer set search_path='' as $$
begin
 if exists(select from public.store_homepage_configs where business_id is null and store_id::text=new.id)
 then raise exception 'Store ID reserved for reconciliation'; end if;
 return new;
end $$;
revoke all on function business_private.reserve_parent() from public;
create trigger reserve_parent before insert or update of id on public.stores
 for each row execute function business_private.reserve_parent();

-- Keeping namespace and business identity stable preserves object keys and store links.
create function business_private.fixed_keys() returns trigger language plpgsql as $$
begin
  if new.id<>old.id or new.namespace<>old.namespace then raise exception 'Immutable business keys'; end if;
  if new.generation<>old.generation+(new.owner_uid<>old.owner_uid)::int then raise exception 'Missing ownership fence'; end if;
  return new;
end $$;
create trigger fixed_keys before update on business_private.businesses for each row execute function business_private.fixed_keys();
revoke all on function business_private.fixed_keys() from public;
create table business_private.pending(
  business_id uuid primary key references business_private.businesses, info jsonb not null
);
-- No client or automatic issuer. Only isolated tests supply evidence.
create table business_private.clearance(
  id uuid primary key default gen_random_uuid(),
  business_id uuid unique not null references business_private.businesses,
  generation integer not null, recipient uuid not null references auth.users,
  restore_verified boolean not null check(restore_verified),
  devices_synced boolean not null check(devices_synced),
  media_verified boolean not null check(media_verified),
  billing_cleared boolean not null check(billing_cleared),
  integrations_cleared boolean not null check(integrations_cleared),
  valid_until timestamptz not null
);
revoke all on business_private.pending,business_private.clearance from public;
-- Enforce tenant boundaries even if a foreign ID refers to a valid row.
alter table public.stores add unique(id,business_id);
alter table public.warehouses add unique(id,business_id);
alter table public.inventories add unique(id,business_id),
  add foreign key(warehouse_id,business_id) references public.warehouses(id,business_id);
alter table public.inventory_levels add foreign key(inventory_id,business_id) references public.inventories(id,business_id);
alter table public.inventory_movements add foreign key(inventory_id,business_id) references public.inventories(id,business_id);
alter table public.orders add unique(id,business_id),
  add foreign key(store_id,business_id) references public.stores(id,business_id);
alter table public.order_shipments add foreign key(order_id,business_id) references public.orders(id,business_id);
alter table public.order_payments add foreign key(order_id,business_id) references public.orders(id,business_id);

-- Any intervening business write invalidates the approval evidence, including new orders.
create function business_private.invalidate() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from business_private.clearance where business_id=case when tg_op='DELETE' then old.business_id else new.business_id end;
  return null;
end $$;
revoke all on function business_private.invalidate() from public;
do $$ declare rel regclass;
begin
  for rel in select tgrelid::regclass from pg_trigger where tgfoid='business_private.bind_business()'::regprocedure
     -- Service revisions are independently fenced by approved_services.
     and tgrelid not in ('public.seller_integrations'::regclass,'public.user_subscriptions'::regclass) loop
    execute format('create trigger invalidate_clearance after insert or update or delete on %s for each row execute function business_private.invalidate()',rel);
  end loop;
end $$;
commit;
