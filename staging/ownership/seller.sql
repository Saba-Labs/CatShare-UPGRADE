-- Disposable staging only. Never run on production or a shared database.
begin;
do $$ begin
 if current_setting('catshare.disposable',true) is distinct from 'yes'
    or to_regclass('sandbox.accounts') is null then raise exception 'Disposable staging database required'; end if;
end $$;
create function business_private.selected() returns uuid
language plpgsql security definer set search_path='' as $$
declare h jsonb:=nullif(current_setting('request.headers',true),'')::jsonb;
  bid uuid:=(h->>'x-cs-business')::uuid; epoch integer:=(h->>'x-cs-generation')::integer;
begin
  if auth.uid() is null or bid is null or epoch is null then return null; end if;
  if current_setting('transaction_read_only')='on' then
    return (select id from business_private.businesses
      where id=bid and owner_uid=auth.uid() and generation=epoch);
  end if;
  perform business_private.lock_scope(bid,epoch);
  return bid;
end $$;
revoke all on function business_private.selected() from public;
grant execute on function business_private.selected() to authenticated;
create function business_private.selected_namespace() returns uuid
language plpgsql security definer set search_path='' as $$
declare bid uuid:=business_private.selected();
begin
  if bid is null then raise exception 'Select a business' using errcode='42501'; end if;
  return (select namespace from business_private.businesses where id=bid);
end $$;
revoke all on function business_private.selected_namespace() from public;

-- Restrictive fences also constrain any permissive policies inherited from the old app.
-- Keep catalogue edits on the revision-checked transaction path.
do $$
declare tbl text;
begin
 foreach tbl in array array['products','deleted_products','catalogues_definition','categories',
 'fields_definition','category_covers','variant_libraries','product_history','user_settings',
 'stores','store_homepage_configs','orders','order_payments','order_shipments','warehouses',
 'inventories','inventory_levels','inventory_movements','share_links'] loop
   execute format('drop policy block_legacy_identity on public.%I',tbl);
   execute format('create policy isolated_seller on public.%I as restrictive for all to public
     using (business_id=(select business_private.selected()))
     with check (business_id=(select business_private.selected()))',tbl);
   execute format('create policy read_seller on public.%I for select to authenticated using (true)',tbl);
   execute format('grant select on public.%I to authenticated',tbl);
   if tbl=any(array['products','deleted_products','catalogues_definition','categories',
       'fields_definition','order_payments','order_shipments','inventory_levels','inventory_movements']) then
     execute format('revoke insert,update,delete on public.%I from public,anon,authenticated',tbl);
   else
     execute format('create policy change_seller on public.%I for all to authenticated using (true) with check (true)',tbl);
     execute format('grant insert,update on public.%I to authenticated',tbl);
   end if;
   execute format('revoke delete on public.%I from public,anon,authenticated',tbl);
 end loop;
end $$;
-- Payment credentials and account entitlements are never business rows.
revoke all on public.seller_integrations from public,anon,authenticated;
alter table public.user_subscriptions enable row level security;
create policy own_subscription on public.user_subscriptions as restrictive for all to public
 using (user_id=(select auth.uid())) with check(false);
revoke insert,update,delete on public.user_subscriptions from public,anon,authenticated;
-- STOCK_FUNCTIONS
-- CATALOGUE_FUNCTIONS
commit;
