-- Additive, opt-in only. No account identifiers are accepted from clients.
create function public.cs_snapshot_v1(known jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
  return jsonb_build_object(
    'owner',u,
    'rows',coalesce((select jsonb_agg(jsonb_build_object('id',k,'rev',rev,
      'row',body) order by pos,k)
      from (
        select 'p:'||p.product_id k,p.id::text||':'||p.xmin::text rev,p.position pos,
          case when known->>('p:'||p.product_id) = (p.id::text||':'||p.xmin::text) then null else to_jsonb(p) end body from public.products p where p.user_id=u
        union all
        select 'd:'||d.product_id,d.id::text||':'||d.xmin::text,null,case when known->>('d:'||d.product_id) = (d.id::text||':'||d.xmin::text) then null else to_jsonb(d) end
          from public.deleted_products d where d.user_id=u
      ) items),'[]'::jsonb),
    'categories',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('rev',c.id::text||':'||c.xmin::text) order by c.created_at,c.id)
       from public.categories c where c.user_id=u),'[]'::jsonb),
    'catalogues',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('rev',c.id::text||':'||c.xmin::text) order by c.updated_at desc nulls last,c.id)
       from public.catalogues_definition c where c.user_id=u),'[]'::jsonb),
    'fields',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('rev',c.id::text||':'||c.xmin::text) order by c.updated_at desc nulls last,c.id)
       from public.fields_definition c where c.user_id=u),'[]'::jsonb),
    'settings',(select to_jsonb(s) from public.user_settings s where s.user_id=u)
  );
end $$;
revoke execute on function public.cs_snapshot_v1(jsonb) from public,anon;
grant execute on function public.cs_snapshot_v1(jsonb) to authenticated;

create function public.cs_commit_v1(owner_id uuid, changes jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  u uuid := auth.uid(); item jsonb; k text; pid text; body jsonb;
  actual text; other text; rev text; result jsonb := '{}'::jsonb;
  old_versions jsonb; stamp timestamptz;
begin
  if u is null or owner_id is distinct from u then raise exception 'Account changed' using errcode='42501'; end if;
  if jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes)>5000 then raise exception 'Invalid batch'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text, 741));
  for item in select value from jsonb_array_elements(changes) order by value->>'id' loop
    k := item->>'id'; body := item->'data'; stamp := clock_timestamp();
    if k is null or result ? k then raise exception 'Invalid or duplicate key'; end if;
    if k in ('categories','fields','catalogues') then
      if k='categories' then
        select jsonb_agg(c.id::text||':'||c.xmin::text order by c.created_at,c.id) into old_versions from public.categories c where user_id=u;
      elsif k='fields' then
        select jsonb_agg(c.id::text||':'||c.xmin::text order by c.updated_at desc nulls last,c.id) into old_versions from public.fields_definition c where user_id=u;
      else
        select jsonb_agg(c.id::text||':'||c.xmin::text order by c.updated_at desc nulls last,c.id) into old_versions from public.catalogues_definition c where user_id=u;
      end if;
      if coalesce(old_versions,'[]'::jsonb) is distinct from item->'expected' then raise exception 'Metadata conflict' using errcode='P0001'; end if;
      if k='categories' then
        if jsonb_typeof(body) is distinct from 'array' then raise exception 'Invalid categories'; end if;
        delete from public.categories c where user_id=u and not exists(select 1 from jsonb_array_elements(body) b where b->>'id'=c.category_id);
        insert into public.categories as c(user_id,category_id,name,data,updated_at)
          select u,b->>'id',coalesce(b->>'name',''),b,stamp from jsonb_array_elements(body) b
          on conflict(user_id,category_id) do update set name=excluded.name,data=excluded.data,updated_at=excluded.updated_at where c.data is distinct from excluded.data;
        select jsonb_agg(c.id::text||':'||c.xmin::text order by c.created_at,c.id) into old_versions from public.categories c where user_id=u;
      else
        if jsonb_typeof(body) is distinct from 'object' then raise exception 'Invalid definition'; end if;
        if k='fields' then
          delete from public.fields_definition where user_id=u;
          insert into public.fields_definition(user_id,data,updated_at) values(u,body,stamp) returning id::text||':'||xmin::text into rev;
        else
          delete from public.catalogues_definition where user_id=u;
          insert into public.catalogues_definition(user_id,data,updated_at) values(u,body,stamp) returning id::text||':'||xmin::text into rev;
        end if;
        old_versions := jsonb_build_array(rev);
      end if;
      result := result || jsonb_build_object(k,coalesce(old_versions,'[]'::jsonb));
      continue;
    end if;
    pid := substring(k from 3);
    if left(k,2) not in ('p:','d:') or pid='' or jsonb_typeof(body) is distinct from 'object' or body->>'id' is distinct from pid
      then raise exception 'Invalid product'; end if;
    select id::text||':'||xmin::text into actual from public.products where user_id=u and product_id=pid for update;
    select id::text||':'||xmin::text into other from public.deleted_products where user_id=u and product_id=pid for update;
    if actual is distinct from item->>'active' or other is distinct from item->>'shelf' then
      raise exception 'Product conflict. Refresh before retrying.' using errcode='P0001';
    end if;
    if left(k,2)='p:' then
      if actual is null then
        insert into public.products(user_id,product_id,name,sku,category_id,data,position,updated_at)
        values (u,pid,coalesce(body->>'name',''),nullif(body->>'sku',''),nullif(body->>'categoryId',''),body,(item->>'position')::bigint,stamp)
        returning id::text||':'||xmin::text into rev;
      else
        update public.products set name=coalesce(body->>'name',''),sku=nullif(body->>'sku',''),category_id=nullif(body->>'categoryId',''),
          data=body,position=(item->>'position')::bigint,updated_at=stamp where user_id=u and product_id=pid
        returning id::text||':'||xmin::text into rev;
      end if;
      if other is not null then delete from public.deleted_products where user_id=u and product_id=pid; end if;
    else
      insert into public.deleted_products(user_id,product_id,data,deleted_at) values (u,pid,body,coalesce((body->>'deletedAt')::timestamptz,stamp))
        on conflict(user_id,product_id) do update set data=excluded.data,deleted_at=excluded.deleted_at
        returning id::text||':'||xmin::text into rev;
      if actual is not null then delete from public.products where user_id=u and product_id=pid; end if;
    end if;
    if rev is null then raise exception 'Write not confirmed'; end if;
    result := result || jsonb_build_object(k,rev);
  end loop;
  return result;
end $$;
revoke execute on function public.cs_commit_v1(uuid,jsonb) from public,anon;
grant execute on function public.cs_commit_v1(uuid,jsonb) to authenticated;
