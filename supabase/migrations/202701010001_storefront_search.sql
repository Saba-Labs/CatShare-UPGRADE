-- Only the published page index. No layout blocks, seller drafts or checkout settings.
create or replace function public.storefront_search_index(p_slug text)
returns jsonb language sql stable security invoker set search_path = '' as $$
with live as (
  select s.*, public.get_store_by_slug(s.store_slug) as profile,
    case when h.published_at is not null then h.published_layout::jsonb->'websiteConfig' end as site
  from public.stores s left join public.store_homepage_configs h on h.store_id::text=s.id::text
  where s.store_slug=p_slug and s.is_live and not coalesce(s.maintenance_mode,false)
  and coalesce(s.security_settings->>'passwordProtected','false') <> 'true'
)
select jsonb_build_object(
  'id',id,'slug',store_slug,'host', case when custom_domain_status='active' then lower(trim(custom_hostname)) end,
  'name',profile->>'sellerBusinessName','description', coalesce(profile->>'sellerDescription',profile->>'sellerAbout'),
  'logo',profile->>'sellerLogoUrl','currency',profile->>'sellerCurrencyCode',
  'catalogue',catalogue_id,'website',website_mode_enabled,
  'seo',site->'seo','marketing',marketing_settings->'seo',
  'verification',marketing_settings#>>'{tracking,googleSearchConsoleVerification}',
  'blush',jsonb_typeof(site->'urbanKid')='object','products',site#>'{urbanKid,products}',
  'pages',case when website_mode_enabled then (
    select jsonb_agg(jsonb_build_object('slug',p->>'slug','title',p->>'title'))
    from jsonb_array_elements(case when jsonb_typeof(site#>'{pages,custom}')='array'
      then site#>'{pages,custom}' else '[]'::jsonb end) p
  ) end
) from live where profile->>'storeId'=id::text and profile->>'passwordProtected'='false'
$$;
revoke all on function public.storefront_search_index(text) from public;
grant execute on function public.storefront_search_index(text) to anon, authenticated;
