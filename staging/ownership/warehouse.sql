-- Included inside the guarded seller.sql transaction. Never trust identity headers.
create function public.cs_stock_business(operation text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  bid uuid:=business_private.selected();
  ns text:=business_private.selected_namespace()::text;
  inv uuid:=(args->>'p_inventory_id')::uuid;
  src uuid:=(args->>'p_from_inventory_id')::uuid;
  dst uuid:=(args->>'p_to_inventory_id')::uuid;
  pid text:=args->>'p_product_id';
  variant text:=coalesce(args->>'p_variant_combination_id','');
  oid text:=args->>'p_order_id';
  saved text:=current_setting('request.headers',true);
  result jsonb; line jsonb;
begin
 if bid is null or ns is null then raise exception 'Business required'; end if;
 perform set_config('request.headers',jsonb_set(saved::jsonb,'{x-user-id}',to_jsonb(ns))::text,true);
 if operation='ensure_default_warehouse' then
   perform pg_advisory_xact_lock(hashtextextended(ns, 876));
   select public.ensure_default_warehouse(ns) into result;
 elsif operation in ('adjust_inventory_level','adjust_inventory_levels_batch') then
   perform 1 from public.inventories where business_id=bid and id=inv for update;
   if not found then raise exception 'Inventory unavailable'; end if;
   if operation='adjust_inventory_level' then
     select public.adjust_inventory_level(inv,pid,variant,(args->>'p_new_on_hand')::numeric,
       (args->>'p_low_stock_threshold')::numeric,args->>'p_note') into result;
   else
     if jsonb_typeof(args->'p_lines') is distinct from 'array' or jsonb_array_length(args->'p_lines')>500
       then raise exception 'Invalid stock batch'; end if;
     result:='[]'::jsonb;
     for line in select value from jsonb_array_elements(args->'p_lines') loop
       result:=result||jsonb_build_array(public.adjust_inventory_level(inv,line->>'productId',
         coalesce(line->>'variantCombinationId',''),(line->>'onHand')::numeric,(line->>'lowStockThreshold')::numeric,null));
     end loop;
   end if;
 elsif operation='transfer_inventory' then
   if src=dst or (args->>'p_qty')::numeric<=0 then raise exception 'Invalid stock transfer'; end if;
   perform 1 from public.inventories where business_id=bid and id in (src,dst) order by id for update;
   if (select count(*) from public.inventories where business_id=bid and id in (src,dst))<>2
     then raise exception 'Inventory unavailable'; end if;
   select public.transfer_inventory(src,dst,pid,variant,(args->>'p_qty')::numeric,args->>'p_note') into result;
 elsif operation in ('apply_order_inventory','restore_order_inventory') then
   perform 1 from public.orders where business_id=bid and id=oid::uuid for update;
   if not found then raise exception 'Order unavailable'; end if;
   if operation='apply_order_inventory' then select public.apply_order_inventory(oid) into result;
   else select public.restore_order_inventory(oid) into result; end if;
 else raise exception 'Unsupported stock operation'; end if;
 perform set_config('request.headers',saved,true);
 return result;
end $$;
revoke all on function public.cs_stock_business(text,jsonb) from public,anon;
grant execute on function public.cs_stock_business(text,jsonb) to authenticated;
-- Do not expose legacy direct mutations to the staging API.
do $$ declare fn regprocedure;
begin
 for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
 ('ensure_default_warehouse','adjust_inventory_level','adjust_inventory_levels_batch','apply_order_inventory',
 'restore_order_inventory','transfer_inventory','cs_commit_v1','cs_snapshot_v1','delete_user_account')
 loop execute format('revoke execute on function %s from public,anon,authenticated',fn); end loop;
end $$;
