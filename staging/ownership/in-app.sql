-- Standalone, optional two-login trial. Never install the disposable seller
-- migrations on a shared project. This schema contains only synthetic shops.
begin;
create schema cs_trial_private;
revoke all on schema cs_trial_private from public, anon, authenticated;
create table cs_trial_private.shops(
 id uuid primary key default gen_random_uuid(),
 sender uuid not null, recipient uuid not null, owner_id uuid not null,
 revision integer not null default 1,
 state text not null default 'ready' check(state in ('ready','invited','accepted','completed')),
 changed_at timestamptz not null default clock_timestamp(), expires_at timestamptz,
 enabled_until timestamptz not null default clock_timestamp()+interval '7 days',
 sample jsonb not null default '{"name":"Aurora Boutique","products":["Cedar Maxi","Rani Border Saree","Olive Grove Set"],"catalogue":"The Jaipur edit","orders":["DEMO-101","DEMO-102"]}',
 check (sender<>recipient and owner_id=case when state='completed' then recipient else sender end),
 unique(sender,recipient)
);
alter table cs_trial_private.shops enable row level security;
revoke all on cs_trial_private.shops from public,anon,authenticated;

create function public.cs_trial_transfer(op text default 'list', shop uuid default null,
  version integer default null, address text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); r cs_trial_private.shops; signed_at timestamptz; result jsonb;
begin
 select s.created_at into signed_at from auth.sessions s join auth.users u on u.id=s.user_id
 where s.id=(auth.jwt()->>'session_id')::uuid and s.user_id=actor
   and u.email_confirmed_at is not null and (s.not_after is null or s.not_after>clock_timestamp());
 if signed_at is null then raise exception 'Sign in again'; end if;
 if op is null or op not in ('list','invite','accept','confirm','cancel','decline') then raise exception 'Invalid action'; end if;
 if op<>'list' then
   select * into r from cs_trial_private.shops t where t.id=shop and actor in (t.sender,t.recipient)
    and t.enabled_until>clock_timestamp() for update;
   if not found or version is distinct from r.revision or r.state='completed' then raise exception 'Refresh transfers'; end if;
   if op in ('invite','accept','confirm') then
     if signed_at<clock_timestamp()-interval '5 minutes' or signed_at>clock_timestamp()
       or (op<>'invite' and signed_at<=r.changed_at) then raise exception 'Sign in again'; end if;
     if (select count(*) from auth.users u where u.id in (r.sender,r.recipient) and u.email_confirmed_at is not null)<>2
       then raise exception 'Accounts unavailable'; end if;
   end if;
   if op='invite' and actor=r.sender and r.state='ready' then
     if not exists(select 1 from auth.users u where u.id=r.recipient and lower(u.email)=lower(trim(address)))
       then raise exception 'Use the approved recipient'; end if;
     r.state:='invited'; r.expires_at:=least(clock_timestamp()+interval '24 hours',r.enabled_until);
   elsif r.state in ('invited','accepted') and ((actor=r.sender and op='cancel') or (actor=r.recipient and op='decline')) then
     r.state:='ready'; r.expires_at:=null;
   elsif r.expires_at>clock_timestamp() and actor=r.recipient and op='accept' and r.state='invited' then
     r.state:='accepted';
   elsif r.expires_at>clock_timestamp() and actor=r.sender and op='confirm' and r.state='accepted' then
     r.state:='completed'; r.owner_id:=r.recipient; r.expires_at:=null;
   else raise exception 'Refresh transfers'; end if;
   update cs_trial_private.shops set state=r.state,owner_id=r.owner_id,expires_at=r.expires_at,
     revision=r.revision+1,changed_at=clock_timestamp() where id=r.id;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'version',t.revision,'state',t.state,
  'sender',actor=t.sender,'owner',actor=t.owner_id,'expires',t.expires_at,
  'other',case when t.state<>'ready' then u.email end,
  'sample',case when t.owner_id=actor then t.sample end) order by t.changed_at desc),'[]'::jsonb) into result
 from cs_trial_private.shops t join auth.users u on u.id=case when t.sender=actor then t.recipient else t.sender end
 where actor in (t.sender,t.recipient) and t.enabled_until>clock_timestamp();
 return result;
end $$;
revoke all on function public.cs_trial_transfer(text,uuid,integer,text) from public,anon;
grant execute on function public.cs_trial_transfer(text,uuid,integer,text) to authenticated;
commit;
