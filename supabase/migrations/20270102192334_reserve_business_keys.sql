-- Set aside historical, unowned IDs. No reassignment, removal or approval.
set local lock_timeout='2s';
lock table cs_identity.businesses, public.stores, public.warehouses, public.inventories,
 public.store_homepage_configs in share row exclusive mode;
create table cs_identity.reserved_keys(
 area text not null,
 record_id text not null,
 kind text not null check(kind in ('namespace','store')),
 key_value text not null,
 primary key(area,record_id)
);
alter table cs_identity.reserved_keys enable row level security;
revoke all on cs_identity.reserved_keys from public,anon,authenticated,service_role;
insert into cs_identity.reserved_keys
 select 'stores',id::text,'namespace',seller_user_id from cs_identity.stores where business_id is null
 union all select 'warehouses',id::text,'namespace',user_id from cs_identity.warehouses where business_id is null
 union all select 'inventories',id::text,'namespace',user_id from cs_identity.inventories where business_id is null
 union all select 'store_homepage_configs',id::text,'store',store_id::text from cs_identity.store_homepage_configs where business_id is null;
create index reserved_identity on cs_identity.reserved_keys(kind,key_value);
create function cs_identity.prevent_reuse() returns trigger language plpgsql security definer set search_path='' as $$
declare k text;
begin
 if tg_argv[0]='namespace' then k:=new.namespace::text;
 else
  if tg_op='UPDATE' and old.id is not distinct from new.id then return new; end if;
  k:=new.id::text;
 end if;
 if exists(select from cs_identity.reserved_keys where kind=tg_argv[0] and key_value=k)
 then raise exception 'Identifier reserved for ownership review'; end if;
 return new;
end $$;
revoke all on function cs_identity.prevent_reuse() from public,anon,authenticated,service_role;
create trigger reserve_legacy_namespace before insert on cs_identity.businesses
 for each row execute function cs_identity.prevent_reuse('namespace');
create trigger reserve_legacy_store before insert or update of id on public.stores
 for each row execute function cs_identity.prevent_reuse('store');
