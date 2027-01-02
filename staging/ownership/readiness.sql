-- Review participants only. Private snapshots and provider credentials stay in Postgres.
create function public.cs_review_readiness() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb:=cs_review_private.summary(); snapshot jsonb; urls jsonb;
begin
 if r is null or r->>'phase' is distinct from 'reviewed' then return null; end if;
 select payload into strict snapshot from cs_review_private.copies
 where pilot=(r->>'id')::uuid and actor=auth.uid();
 if r->>'role'='sender' then
   select coalesce(jsonb_agg(distinct split_part(value,'?',1)),'[]'::jsonb) into urls
    from jsonb_path_query(snapshot,'strict $.** ? (@.type() == "string")') x(v)
    cross join lateral (select v#>>'{}' as value) u
    where value ~ '^https://[^/]+[.]r2[.]dev/' and
     (value like '%/'||auth.uid()::text||'/%');
 end if;
 return jsonb_build_object('actor',auth.uid(),'id',r->'id','revision',r->'revision',
   'role',r->'role','urls',urls,'matches',snapshot=cs_review_private.capture(auth.uid()),
   'sessions',(select count(*) from auth.sessions where user_id=auth.uid()
      and (not_after is null or not_after>now())));
end $$;
revoke all on function public.cs_review_readiness() from public,anon,service_role;
grant execute on function public.cs_review_readiness() to authenticated;
notify pgrst,'reload schema';
