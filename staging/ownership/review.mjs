// Independent of rehearsal SQL. No production seller table, policy or trigger changes.
// Run with node review.mjs to emit the additive migration. Enrollment is admin-only.
import {scopes} from './inventory.mjs'
import {pathToFileURL} from 'node:url'
const authOnly=['public.user_push_tokens']
const areas=Object.entries(scopes).filter(([table])=>!authOnly.includes(table))
const inventory=areas.map(([table,key])=>{
  const indirect=key==='store_id'
  const text=indirect || ['public.stores','public.seller_integrations','public.order_payments','public.order_shipments',
    'public.warehouses','public.inventories','public.inventory_levels','public.inventory_movements'].includes(table)
  const expression=indirect?'s.seller_user_id':'t.'+key
  const row=table==='public.seller_integrations'?"(to_jsonb(t)-'metadata'-'account_id')":
    table==='public.user_subscriptions'?"(to_jsonb(t)-'purchase_token')":'to_jsonb(t)'
  return `'${table}',coalesce((select jsonb_agg(${row} order by ${row}::text)
    from ${table} t ${indirect?'join public.stores s on s.id=t.store_id::text':''}
    where ${expression}=account${text?'::text':''}),'[]'::jsonb)`
}).join(',\n')
export const reviewSQL=`
create schema cs_review_private;
revoke all on schema cs_review_private from public,anon,authenticated,service_role;
create table cs_review_private.pilot(
 id uuid primary key default gen_random_uuid(),
 phase text not null default 'ready' check(phase in ('ready','requested','reviewed','withdrawn')),
 revision int not null default 1,
 sender_email text not null, recipient_email text not null,
 sender uuid unique not null, recipient uuid unique not null, check(sender<>recipient),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '7 days'
);
create table cs_review_private.copies(
 pilot uuid references cs_review_private.pilot, actor uuid not null, payload jsonb not null,
 primary key(pilot,actor)
);
alter table cs_review_private.pilot enable row level security;
alter table cs_review_private.copies enable row level security;
revoke all on all tables in schema cs_review_private from public,anon,authenticated,service_role;

create function cs_review_private.capture(account uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(${inventory})
$$;

create function cs_review_private.enroll(a uuid,b uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare pair uuid;
begin
 if not exists(select 1 from cs_trial_private.shops t where t.sender=a and t.recipient=b
   and t.state='completed' and t.owner_id=b and t.enabled_until>clock_timestamp())
   or (select count(*) from auth.users where id in (a,b) and email_confirmed_at is not null and deleted_at is null)<>2
   then raise exception 'Unverified pair'; end if;
 lock table cs_review_private.pilot in exclusive mode;
 if exists(select 1 from cs_review_private.pilot where sender in (a,b) or recipient in (a,b)) then raise exception 'Already enrolled'; end if;
 insert into cs_review_private.pilot(sender,recipient,sender_email,recipient_email) select a,b,x.email,y.email from auth.users x cross join auth.users y where x.id=a and y.id=b returning id into pair;
 insert into cs_review_private.copies select pair,u,cs_review_private.capture(u) from unnest(array[a,b]) u;
end $$;

-- Compare locally inside Postgres. Only return a participant's own counts to the UI.
create function cs_review_private.summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); p cs_review_private.pilot; counts jsonb; connections jsonb;
begin
 select * into p from cs_review_private.pilot
   where actor in (sender,recipient) and expires_at>now();
 if not found then return null; end if;
 if (select count(*) from auth.users u where ((u.id=p.sender and u.email=p.sender_email)
    or (u.id=p.recipient and u.email=p.recipient_email)) and u.deleted_at is null
    and u.email_confirmed_at is not null)<>2 then return null; end if;
 if not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
    where s.id=(auth.jwt()->>'session_id')::uuid and s.user_id=actor and u.deleted_at is null
    and u.email_confirmed_at is not null and (s.not_after is null or s.not_after>now()))
    then return null; end if;
 select jsonb_object_agg(k,jsonb_array_length(v)) into counts
 from cs_review_private.copies c cross join lateral jsonb_each(c.payload) e(k,v)
 where c.pilot=p.id and c.actor=auth.uid();
 if counts is null then return null; end if;
 select coalesce(jsonb_agg(distinct provider),'[]'::jsonb) into connections
   from public.seller_integrations where seller_user_id=actor::text and status='connected';
 return jsonb_build_object('role',case when p.sender=actor then 'sender' else 'recipient' end,
   'id',p.id,'phase',p.phase,'revision',p.revision,'actor',actor,
   'other',(select email from auth.users where id=case when actor=p.sender then p.recipient else p.sender end),
   'expires',p.expires_at,'captured',p.created_at,'counts',counts,'connections',connections,
   'subscription',exists(select 1 from public.user_subscriptions where user_id=actor and status='active'),
   'theme',exists(select 1 from catshare_blush.assignments where owner_id=actor),
   'storeOpen',exists(select 1 from public.stores where seller_user_id=actor::text and is_live),
   'canTransfer',false);
end $$;
revoke all on all functions in schema cs_review_private from public,anon,authenticated,service_role;
create function public.cs_business_review() returns jsonb
language sql stable security definer set search_path='' as $$ select cs_review_private.summary() $$;
revoke all on function public.cs_business_review() from public,anon,service_role;
grant execute on function public.cs_business_review() to authenticated;
-- These acknowledgements are never usable as authorization for a transfer.
create function public.cs_review_action(pair_id uuid,expected_revision integer,action_name text) returns void
language plpgsql security definer set search_path='' as $$
declare p cs_review_private.pilot; actor uuid:=auth.uid(); next_phase text;
begin
 select * into p from cs_review_private.pilot where id=pair_id and revision=expected_revision
   and actor in (sender,recipient) and expires_at>clock_timestamp() for update;
 if not found or cs_review_private.summary() is null then raise exception 'Review unavailable'; end if;
 next_phase:=case
   when action_name='request' and actor=p.sender and p.phase in ('ready','withdrawn') then 'requested'
   when action_name='review' and actor=p.recipient and p.phase='requested' then 'reviewed'
   when action_name='withdraw' and p.phase in ('requested','reviewed') then 'withdrawn'
 end;
 if next_phase is null then raise exception 'Invalid step'; end if;
 update cs_review_private.pilot set phase=next_phase,revision=revision+1 where id=p.id;
end $$;
revoke all on function public.cs_review_action(uuid,integer,text) from public,anon,service_role;
grant execute on function public.cs_review_action(uuid,integer,text) to authenticated;
notify pgrst,'reload schema';
`
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)process.stdout.write(reviewSQL)
