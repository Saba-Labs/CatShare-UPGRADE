-- Optional before business.sql on a disposable restore. The operator must
-- approve individual IDs and exact row snapshots. No implicit allow-list.
begin;
do $$ begin
 if current_setting('catshare.disposable',true) is distinct from 'yes'
    or to_regclass('sandbox.accounts') is null then raise exception 'Disposable staging database required'; end if;
end $$;
create table cs_identity.held_rows (
 area text not null check(area in ('public.stores','public.store_homepage_configs','public.warehouses','public.inventories')),
 record_id text not null,
 fingerprint bytea not null check(octet_length(fingerprint)=32),
 primary key(area,record_id)
);
revoke all on cs_identity.held_rows from public,anon,authenticated,service_role;
alter table cs_identity.held_rows enable row level security;
commit;
