create or replace function public.adjust_inventory_levels_batch(
  p_inventory_id uuid,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line jsonb;
  v_results jsonb := '[]'::jsonb;
begin
  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_results := v_results || jsonb_build_array(
      public.adjust_inventory_level(
        p_inventory_id,
        v_line->>'productId',
        coalesce(v_line->>'variantCombinationId', ''),
        (v_line->>'onHand')::numeric,
        (v_line->>'lowStockThreshold')::numeric,
        null
      )
    );
  end loop;
  return v_results;
end;
$$;

revoke all on function public.adjust_inventory_levels_batch(uuid, jsonb) from public;
grant execute on function public.adjust_inventory_levels_batch(uuid, jsonb) to anon, authenticated;
