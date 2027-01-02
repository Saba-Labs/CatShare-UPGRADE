-- Existing permissive policies still decide which operations are available.
-- Extra seller checks are restrictive and never grant a new permission.
set local lock_timeout='2s';
create function cs_identity.actor_namespace() returns uuid
language sql stable security definer set search_path='' as $$
 select namespace from cs_identity.businesses where owner_uid=auth.uid()
  and owner_uid=namespace and generation=1
$$;
revoke all on function cs_identity.actor_namespace() from public,service_role;
grant execute on function cs_identity.actor_namespace() to authenticated,anon;

do $$
declare target record; predicate text; rel regclass;
begin
 for target in select * from (values
 ('catalogues_definition','user_id'),('categories','user_id'),('category_covers','owner_id'),
 ('deleted_products','user_id'),('fields_definition','user_id'),('orders','seller_user_id'),
 ('product_history','user_id'),('products','user_id'),('r2_cleanup_queue','user_id'),
 ('share_links','seller_user_id'),('user_settings','user_id'),('user_subscriptions','user_id'),
 ('variant_libraries','owner_id'),('seller_integrations','seller_user_id'),('order_payments','seller_user_id'),
 ('order_shipments','seller_user_id'),('stores','seller_user_id'),('warehouses','user_id'),
 ('inventories','user_id'),('inventory_levels','user_id'),('inventory_movements','user_id'),
 ('store_homepage_configs','store_id')) x(tbl,col) order by tbl loop
  rel:=format('public.%I',target.tbl)::regclass;
  if not (select relrowsecurity from pg_class where oid=rel) then raise exception 'RLS required on %',rel; end if;
  if target.col='store_id' then
    predicate:='store_id::text in (select s.id from public.stores s where s.seller_user_id=(select cs_identity.actor_namespace())::text)';
  else
    predicate:=format('%I=(select cs_identity.actor_namespace())%s',target.col,
      case when (select atttypid from pg_attribute where attrelid=rel and attname=target.col)='uuid'::regtype then '' else '::text' end);
  end if;
  if target.tbl not in ('stores','store_homepage_configs','fields_definition','orders') then
   execute format('create policy cs_business_guard on %s as restrictive for all to anon,authenticated using (%s) with check (%s)',rel,predicate,predicate);
  else
   -- Keep public storefront reads and customer order creation on their existing rules.
   if target.tbl='orders' then
    execute format('create policy cs_business_read on %s as restrictive for select to anon,authenticated using (%s)',rel,predicate);
   else
    execute format('create policy cs_business_add on %s as restrictive for insert to anon,authenticated with check (%s)',rel,predicate);
   end if;
   execute format('create policy cs_business_edit on %s as restrictive for update to anon,authenticated using (%s) with check (%s)',rel,predicate,predicate);
   execute format('create policy cs_business_remove on %s as restrictive for delete to anon,authenticated using (%s)',rel,predicate);
  end if;
 end loop;
end $$;

-- The server can verify a checkout against the existing order even if the
-- original store has subsequently been removed. No credential data returned.
create function public.cs_order_business_v1(order_key uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',b.business_id,'namespace',b.namespace,'generation',b.generation)
 from cs_identity.orders o join cs_identity.businesses b on b.business_id=o.business_id
 where o.id=order_key and b.owner_uid is not null
$$;
revoke all on function public.cs_order_business_v1(uuid) from public,anon,authenticated;
grant execute on function public.cs_order_business_v1(uuid) to service_role;
notify pgrst,'reload schema';
