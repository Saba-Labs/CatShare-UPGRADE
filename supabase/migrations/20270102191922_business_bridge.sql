-- Phase 2 compatibility migration. No seller rows, login IDs or object keys change.
-- Repoint exactly the existing seller FKs. Auth-only notification tokens stay put.
set local lock_timeout='2s';
set local statement_timeout='20s';
do $$
declare item record; rel regclass; old_name name; owner_col smallint;
begin
 if exists(select 1 from auth.users u left join cs_identity.businesses b
    on b.owner_uid=u.id and b.namespace=u.id and b.generation=1 where b.business_id is null)
 then raise exception 'Incomplete business registration'; end if;
 for item in select * from (values
 ('catalogues_definition','user_id'),('categories','user_id'),('category_covers','owner_id'),
 ('deleted_products','user_id'),('fields_definition','user_id'),('orders','seller_user_id'),
 ('product_history','user_id'),('products','user_id'),('r2_cleanup_queue','user_id'),
 ('share_links','seller_user_id'),('user_settings','user_id'),('user_subscriptions','user_id'),
 ('variant_libraries','owner_id')) v(tbl,col) order by tbl loop
  rel:=format('public.%I',item.tbl)::regclass;
  select attnum into strict owner_col from pg_attribute
    where attrelid=rel and attname=item.col and atttypid='uuid'::regtype and not attisdropped;
  select conname into strict old_name from pg_constraint
    where conrelid=rel and confrelid='auth.users'::regclass and contype='f'
      and conkey=array[owner_col] and confdeltype='c' and confupdtype='a'
      and convalidated and not condeferrable;
  -- PostgreSQL validates all existing rows. Any mismatch aborts the whole transaction.
  execute format('alter table %s add constraint cs_namespace_fk foreign key (%I)
    references cs_identity.businesses(namespace) on delete restrict',rel,item.col);
  execute format('alter table %s drop constraint %I',rel,old_name);
  execute format('alter table %s rename constraint cs_namespace_fk to %I',rel,old_name);
 end loop;
end $$;

-- A login disappearing outside the explicit self-delete flow no longer purges
-- business records. Preserve the original scope of explicit account deletion.
create or replace function public.delete_user_account(user_id uuid) returns json
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result json; original uuid;
begin
 if actor is null or actor is distinct from user_id then
   raise exception 'Sign in to your own account' using errcode='42501';
 end if;
 select b.business_id into original from cs_identity.businesses b
   where b.owner_uid=actor and b.namespace=actor and b.generation=1 for update;
 if original is null then raise exception 'Business ownership requires review' using errcode='42501'; end if;
 result:=cs_identity.delete_user_account(actor);
 if (result->>'success') is distinct from 'true' or exists(select from auth.users where id=actor)
    or not exists(select from cs_identity.businesses where business_id=original
        and namespace=actor and owner_uid is null and generation=1)
 then raise exception 'Account deletion unconfirmed'; end if;
 -- These six tables formerly depended solely on auth.users cascading.
 delete from public.orders where seller_user_id=actor;
 delete from public.share_links where seller_user_id=actor;
 delete from public.user_subscriptions where user_subscriptions.user_id=actor;
 delete from public.category_covers where owner_id=actor;
 delete from public.variant_libraries where owner_id=actor;
 delete from public.product_history where product_history.user_id=actor;
 return result;
end $$;
revoke all on function public.delete_user_account(uuid) from public,anon,service_role;
grant execute on function public.delete_user_account(uuid) to authenticated;
