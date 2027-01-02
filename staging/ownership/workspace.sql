-- Install after business.sql on a disposable staging project only.
begin;
do $$ begin
 if current_setting('catshare.disposable',true) is distinct from 'yes'
    or to_regclass('sandbox.accounts') is null then raise exception 'Disposable staging database required'; end if;
end $$;

create function business_private.lock_scope(bid uuid,epoch integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare ns uuid;
begin
 select namespace into ns from business_private.businesses
   where id=bid and generation=epoch and owner_uid=auth.uid() for share;
 if ns is null then raise exception 'Refresh business access' using errcode='42501'; end if;
 return ns;
end $$;
revoke all on function business_private.lock_scope(uuid,integer) from public;

create function public.cs_my_businesses() returns table(id uuid,generation integer,label text)
language sql stable security definer set search_path='' as $$
 select b.id,b.generation,coalesce((select min(s.store_slug) from public.stores s where s.business_id=b.id),
   'Business '||left(b.id::text,8))
 from business_private.businesses b where b.owner_uid=auth.uid() order by b.id
$$;

-- Server issues fresh object keys only. Old signed URLs cannot replace a live image.
create function public.cs_media_namespace(bid uuid,epoch integer)
returns uuid language sql security definer set search_path='' as $$
 select business_private.lock_scope(bid,epoch)
$$;

-- An administrator must expressly attach the reviewed services to this clearance.
-- No credential values are included. Revisions change even on secret rotation.
alter table business_private.clearance add column approved_services jsonb;
create function business_private.services(bid uuid,source_uid uuid,dest_uid uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('business',bid,'from',source_uid,'to',dest_uid,
 'plans',(select jsonb_agg(xmin::text order by xmin::text) from public.user_subscriptions where business_id=bid),
 'connections',(select jsonb_object_agg(id::text,xmin::text) from public.seller_integrations where business_id=bid),
 'themes',(select jsonb_object_agg(store_id::text,xmin::text) from catshare_blush.assignments where business_id=bid))
$$;
revoke all on function business_private.services(uuid,uuid,uuid) from public,anon,authenticated;

-- Orders, settlement records and integrations must share one stable namespace.
-- Only an authenticated current owner may resolve the service scope.
create function public.cs_service_scope(bid uuid,epoch integer)
returns uuid language sql security definer set search_path='' as $$
 select business_private.lock_scope(bid,epoch)
$$;
revoke all on function public.cs_service_scope(uuid,integer) from public,anon;
grant execute on function public.cs_service_scope(uuid,integer) to authenticated;

-- Read the paid plan under the same lock as ownership validation.
-- Never expose purchase tokens, payment IDs or provider payloads.
create function public.cs_business_plan(bid uuid,epoch integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform business_private.lock_scope(bid,epoch);
 return (select jsonb_build_object('platform',p.platform,'product_id',p.product_id,
   'status',p.status,'expires_at',p.expires_at,'created_at',p.updated_at,'updated_at',p.updated_at)
   from public.user_subscriptions p where p.business_id=bid);
end $$;
revoke all on function public.cs_business_plan(uuid,integer) from public,anon;
grant execute on function public.cs_business_plan(uuid,integer) to authenticated;

-- Scope Blush to the assigned store and the current business owner, never the old login.
create function public.cs_owns_blush(bid uuid,epoch integer,store uuid)
returns boolean language sql security definer set search_path='' as $$
 select exists(select 1 from catshare_blush.assignments a join public.stores s
   on s.id=a.store_id::text and s.business_id=a.business_id
   join business_private.businesses b on b.id=a.business_id
   where b.id=bid and b.generation=epoch and b.owner_uid=auth.uid() and a.store_id=store)
$$;
revoke all on function public.cs_owns_blush(uuid,integer,uuid) from public,anon;
grant execute on function public.cs_owns_blush(uuid,integer,uuid) to authenticated;

create function business_private.holds(bid uuid,sender uuid,recipient uuid)
returns text[] language sql security definer set search_path='' as $$
 with verified as (
  select exists(select 1 from business_private.clearance c
   join business_private.businesses b on b.id=c.business_id and c.generation=b.generation
   where b.id=bid and b.owner_uid=sender and c.recipient=$3 and sender<>$3
     and c.valid_until>clock_timestamp()
     and c.approved_services=business_private.services(bid,sender,$3)
     and (select count(*) from business_private.businesses where owner_uid=sender)=1
  ) as ok
 )
 select array_remove(array[
   case when exists(select 1 from public.user_subscriptions p join business_private.businesses s on s.id=p.business_id where s.owner_uid=recipient or (s.id=bid and not verified.ok))
     then 'Review subscriptions' end,
   case when exists(select 1 from public.seller_integrations i join business_private.businesses s on s.id=i.business_id
     where s.owner_uid=recipient or (s.id=bid and not verified.ok))
     then 'Review seller integrations' end,
   case when exists(select 1 from public.user_push_tokens where user_id=sender)
     then 'Revoke seller notifications' end,
   case when exists(select 1 from public.r2_cleanup_queue where business_id=bid)
     then 'Resolve pending file cleanup' end,
   case when not verified.ok and exists(select 1 from catshare_blush.assignments where business_id=bid)
     then 'Review private theme access' end
 ],null) from verified
$$;
revoke all on function business_private.holds(uuid,uuid,uuid) from public;
create function public.cs_business_checks(bid uuid,epoch integer)
returns text[] language plpgsql security definer set search_path='' as $$
begin
 perform business_private.lock_scope(bid,epoch);
 return business_private.holds(bid,auth.uid(),auth.uid());
end $$;

-- Explicit projection. Never return tokens, provider secrets or private store settings.
create function public.cs_business_rows(bid uuid,epoch integer,area text,after_id uuid default null)
returns table(row_id uuid,revision text,item jsonb) language plpgsql security definer set search_path='' as $$
declare rel text; projection text;
begin
 perform business_private.lock_scope(bid,epoch);
 case area
 when 'products' then rel:='products'; projection:='jsonb_build_object(''name'',t.data->>''name'',''subtitle'',t.data->>''subtitle'',''photo'',t.data->>''imageUrl'',''productId'',t.product_id)';
 when 'shelf' then rel:='deleted_products'; projection:='jsonb_build_object(''name'',t.data->>''name'',''photo'',t.data->>''imageUrl'',''productId'',t.product_id)';
 when 'categories' then rel:='categories'; projection:='t.data';
 when 'catalogues' then rel:='catalogues_definition'; projection:='t.data';
 when 'orders' then rel:='orders'; projection:='jsonb_build_object(''total'',t.total_amount,''store'',t.store_slug,''items'',t.items)';
 when 'stores' then rel:='stores'; projection:='jsonb_build_object(''slug'',t.store_slug)';
 when 'pages' then rel:='store_homepage_configs'; projection:='jsonb_build_object(''store'',t.store_id,''draft'',t.layout is not null,''published'',t.published_layout is not null)';
 when 'stock' then rel:='inventory_levels'; projection:='jsonb_build_object(''productId'',t.product_id,''stock'',t.on_hand,''variant'',t.variant_combination_id)';
 else raise exception 'Unsupported collection'; end case;
 return query execute format('select t.id::uuid,t.xmin::text,%s from public.%I t where t.business_id=$1 and ($2 is null or t.id::uuid>$2) order by t.id::uuid limit 26',projection,rel) using bid,after_id;
end $$;

-- Narrow patch, no overwriting variants, stock, catalogue-specific overrides or unrelated edits.
create function public.cs_business_subtitle(bid uuid,epoch integer,pid uuid,expected text,subtitle text)
returns text language plpgsql security definer set search_path='' as $$
declare rev text;
begin
 perform business_private.lock_scope(bid,epoch);
 if subtitle is null or length(subtitle)>200 then raise exception 'Invalid subtitle'; end if;
 update public.products t set data=t.data||jsonb_build_object('subtitle',subtitle,'masterSubtitle',subtitle),
   updated_at=clock_timestamp()
 where t.id=pid and t.business_id=bid and t.xmin::text=expected and jsonb_typeof(t.data)='object'
 returning t.xmin::text into rev;
 if rev is null then raise exception 'Product changed. Keep draft and refresh.' using errcode='40001'; end if;
 return rev;
end $$;
do $$ declare sig text;
begin
 foreach sig in array array['cs_my_businesses()','cs_media_namespace(uuid,integer)','cs_business_checks(uuid,integer)',
    'cs_business_rows(uuid,integer,text,uuid)','cs_business_subtitle(uuid,integer,uuid,text,text)'] loop
 execute 'revoke all on function public.'||sig||' from public,anon';
 execute 'grant execute on function public.'||sig||' to authenticated';
 end loop;
end $$;
-- Configure exactly one staging bucket origin using the database administrator.
create table business_private.media_origin(singleton boolean primary key check(singleton), origin text not null check(origin ~ '^https://[a-zA-Z0-9.-]+$'));
revoke all on business_private.media_origin from public;
create function public.cs_business_photo(bid uuid,epoch integer,pid uuid,expected text,photo text)
returns text language plpgsql security definer set search_path='' as $$
declare ns uuid; prefix text; rev text;
begin
 ns:=business_private.lock_scope(bid,epoch);
 select m.origin||'/products/'||ns::text||'/'||t.product_id||'/' into strict prefix
 from business_private.media_origin m cross join public.products t where t.id=pid and t.business_id=bid;
 if prefix is null or photo is null or left(photo,length(prefix))<>prefix
    or substring(photo from length(prefix)+1) !~ '^[0-9a-f-]{36}[.](jpg|webp|png)[?]v=[0-9]+$'
 then raise exception 'Invalid media reference'; end if;
 update public.products t set data=jsonb_set(t.data,'{imageUrls}',
   coalesce(t.data->'imageUrls',case when nullif(t.data->>'imageUrl','') is null then '[]'::jsonb else jsonb_build_array(t.data->>'imageUrl') end)
   ||jsonb_build_array(photo)), updated_at=clock_timestamp()
 where t.id=pid and t.business_id=bid and t.xmin::text=expected and jsonb_typeof(t.data)='object'
   and (not (t.data ? 'imageUrls') or jsonb_typeof(t.data->'imageUrls')='array')
 returning t.xmin::text into rev;
 if rev is null then raise exception 'Product changed. Refresh first.' using errcode='40001'; end if;
 return rev;
end $$;
revoke all on function public.cs_business_photo(uuid,integer,uuid,text,text) from public,anon;
grant execute on function public.cs_business_photo(uuid,integer,uuid,text,text) to authenticated;
commit;
