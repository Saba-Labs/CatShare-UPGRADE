-- Append only. The reviewed copy is retained and cannot authorize later edits.
create table cs_review_private.checkpoints(
 pilot uuid not null,actor uuid not null, captured_at timestamptz not null default clock_timestamp(),
 payload jsonb not null, primary key(pilot,actor,captured_at),
 foreign key(pilot,actor) references cs_review_private.copies(pilot,actor)
);
alter table cs_review_private.checkpoints enable row level security;
revoke all on cs_review_private.checkpoints from public,anon,authenticated,service_role;
create function cs_review_private.checkpoint(pair uuid) returns void language plpgsql
security invoker set search_path='' as $$
begin
 perform 1 from cs_review_private.pilot where id=pair and phase='reviewed'
   and expires_at>clock_timestamp() for update;
 if not found then raise exception 'Review expired'; end if;
 insert into cs_review_private.checkpoints(pilot,actor,payload)
 select pilot,actor,cs_review_private.capture(actor) from cs_review_private.copies where pilot=pair;
end $$;
revoke all on function cs_review_private.checkpoint(uuid) from public,anon,authenticated,service_role;
-- Review participants only. Private snapshots and provider credentials stay in Postgres.
create or replace function public.cs_review_readiness() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb:=cs_review_private.summary(); original jsonb; snapshot jsonb; urls jsonb;
begin
 if r is null or r->>'phase' is distinct from 'reviewed' then return null; end if;
 select payload into strict original from cs_review_private.copies
 where pilot=(r->>'id')::uuid and actor=auth.uid();
 select payload into snapshot from cs_review_private.checkpoints
 where pilot=(r->>'id')::uuid and actor=auth.uid() order by captured_at desc limit 1;
 snapshot:=coalesce(snapshot,original);
 if r->>'role'='sender' then
   select coalesce(jsonb_agg(distinct split_part(value,'?',1)),'[]'::jsonb) into urls
    from jsonb_path_query(snapshot,'strict $.** ? (@.type() == "string")') x(v)
    cross join lateral (select v#>>'{}' as value) u
    where value ~ '^https://[^/]+[.]r2[.]dev/' and
     (value like '%/'||auth.uid()::text||'/%');
 end if;
 return jsonb_build_object('actor',auth.uid(),'id',r->'id','revision',r->'revision',
   'role',r->'role','urls',urls,'changed',original<>snapshot,'matches',snapshot=cs_review_private.capture(auth.uid()),
   'sessions',(select count(*) from auth.sessions where user_id=auth.uid()
      and (not_after is null or not_after>now())));
end $$;
revoke all on function public.cs_review_readiness() from public,anon,service_role;
grant execute on function public.cs_review_readiness() to authenticated;
notify pgrst,'reload schema';
