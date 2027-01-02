// Server-side read-only preflight. Bind two verified account IDs. Never expose to a browser.
export const scopes = {
  "catshare_blush.assignments": "owner_id",
  "catshare_blush.search_copy": "store_id",
  "public.catalogues_definition": "user_id",
  "public.categories": "user_id",
  "public.category_covers": "owner_id",
  "public.deleted_products": "user_id",
  "public.fields_definition": "user_id",
  "public.inventories": "user_id",
  "public.inventory_levels": "user_id",
  "public.inventory_movements": "user_id",
  "public.order_payments": "seller_user_id",
  "public.order_shipments": "seller_user_id",
  "public.orders": "seller_user_id",
  "public.product_history": "user_id",
  "public.products": "user_id",
  "public.r2_cleanup_queue": "user_id",
  "public.seller_integrations": "seller_user_id",
  "public.share_links": "seller_user_id",
  "public.store_homepage_configs": "store_id",
  "public.stores": "seller_user_id",
  "public.user_push_tokens": "user_id",
  "public.user_settings": "user_id",
  "public.user_subscriptions": "user_id",
  "public.variant_libraries": "owner_id",
  "public.warehouses": "user_id"
}
export const inventorySQL = `
with parties as (
  select id, case when id=$1::uuid then 'sender' else 'recipient' end as side
  from auth.users where id in ($1::uuid,$2::uuid) and email_confirmed_at is not null
), inventory as (
${Object.entries(scopes).map(([table,col]) => {
  const indirect = col === 'store_id'
  const images = ['public.products','public.deleted_products'].includes(table)
  return `select '${table}' as area,
    count(*) filter(where side='sender') as sender,
    count(*) filter(where side='recipient') as recipient,
    ${images ? "count(*) filter(where side='sender' and coalesce(a.data->>'imageUrl','') not like 'https://%')" : '0'} as review_images
    from ${table} a ${indirect?'join public.stores s on s.id=a.store_id::text':''}
    join parties p on ${indirect?'s.seller_user_id':'a.'+col}::text=p.id::text`
}).join('\nunion all\n')}
)
select *, (select count(*) from parties) as verified from inventory order by area`

export function blockers(rows) {
  const missing = new Set(Object.keys(scopes))
  const issues = []
  for (const row of rows) {
    if (!missing.delete(row.area) || Number(row.verified)!==2 ||
        [row.sender,row.recipient,row.review_images].some(n=> !/^(0|[1-9][0-9]*)$/.test(String(n))))
      throw Error('Invalid or incomplete inventory')
    if (Number(row.recipient)) issues.push('Destination contains '+row.area)
    if (Number(row.review_images)) issues.push('Review media in '+row.area)
    if (Number(row.sender) && ['public.r2_cleanup_queue','public.seller_integrations','public.user_subscriptions',
       'public.user_push_tokens','catshare_blush.assignments'].includes(row.area)) issues.push('Resolve '+row.area)
  }
  if (missing.size) throw Error('Missing inventory areas')
  // Counts cannot establish backup completeness or verify access to object bytes.
  return [...issues,'Live transfers disabled pending restore, media and device checks']
}

