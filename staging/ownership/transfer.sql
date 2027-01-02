-- Disposable projects only. No grant to issue clearance or modify the owner directly.
begin;
do $$ begin
 if current_setting('catshare.disposable',true) is distinct from 'yes'
    or to_regclass('sandbox.accounts') is null then raise exception 'Disposable staging database required'; end if;
end $$;

-- An administrator supplies verified file digests from the isolated backup.
-- Match the product revision so an old photo cannot replace an updated one.
create table business_private.originals(
 business_id uuid references business_private.businesses, product_id text,
 revision text not null, sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 primary key(business_id,product_id)
);
revoke all on business_private.originals from public,anon,authenticated;
create function public.cs_originals(bid uuid) returns table(product_key text,sha256 text)
language sql security definer set search_path='' as $$
 select m.product_id,m.sha256 from business_private.originals m
 join business_private.businesses b on b.id=m.business_id
 join public.products p on p.business_id=b.id and p.product_id=m.product_id and p.xmin::text=m.revision
 where b.id=bid and b.owner_uid=auth.uid() and b.namespace=auth.uid() and b.generation=1
 order by m.product_id
$$;
revoke all on function public.cs_originals(uuid) from public,anon;
grant execute on function public.cs_originals(uuid) to authenticated;

-- The server holds the business longer than the offline device permit.
-- A review and a new permit serialize on the same row. Do not renew while reviewed.
alter table business_private.businesses add column device_until timestamptz;
create function public.cs_device_open(bid uuid,epoch integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare ns uuid;
begin
 select namespace into ns from business_private.businesses
 where id=bid and owner_uid=auth.uid() and generation=epoch for update;
 if ns is null then raise exception 'Refresh business access'; end if;
 if exists(select 1 from business_private.clearance where business_id=bid and valid_until>clock_timestamp())
   then raise exception 'Business under review'; end if;
 update business_private.businesses set device_until=clock_timestamp()+interval '6 minutes' where id=bid
   and (device_until is null or device_until<clock_timestamp()+interval '5 minutes 20 seconds');
 return ns;
end $$;
revoke all on function public.cs_device_open(uuid,integer) from public,anon;
grant execute on function public.cs_device_open(uuid,integer) to authenticated;

-- Keep the review lock in force until outstanding signed PUTs have expired.
-- Use the same row lock and expiry as offline devices. No separate client grant.
create or replace function public.cs_media_namespace(bid uuid,epoch integer)
returns uuid language sql security definer set search_path='' as $$
 select public.cs_device_open(bid,epoch)
$$;
revoke all on function public.cs_media_namespace(uuid,integer) from public,anon;
grant execute on function public.cs_media_namespace(uuid,integer) to authenticated;

create function business_private.require_idle() returns trigger language plpgsql security definer set search_path='' as $$
declare until_time timestamptz;
begin
 select device_until into until_time from business_private.businesses
   where id=new.business_id and generation=new.generation for update;
 if not found or until_time>clock_timestamp() then raise exception 'Wait for active devices to finish'; end if;
 return new;
end $$;
create trigger require_idle before insert or update on business_private.clearance
 for each row execute function business_private.require_idle();
revoke all on function business_private.require_idle() from public;

create function public.cs_transfer_list() returns table(
  business uuid, epoch integer, recipient uuid, sender uuid, request_id uuid,
  accepted boolean, expires timestamptz, cleared boolean)
language sql security definer set search_path='' as $$
 select b.id,b.generation,coalesce((p.info->>'to')::uuid,c.recipient),b.owner_uid,
   (p.info->>'id')::uuid,p.info ? 'accepted',to_timestamp((p.info->>'expires')::bigint/1000.0),
   coalesce(c.valid_until>clock_timestamp() and c.generation=b.generation and
     (p.info is null or c.id=(p.info->>'clearance')::uuid),false)
 from business_private.businesses b left join business_private.pending p on p.business_id=b.id
 left join business_private.clearance c on c.business_id=b.id
 where (b.owner_uid=auth.uid() and (p.info is not null or c.id is not null))
    or (p.info->>'to')::uuid=auth.uid()
$$;

create function public.cs_transfer_step(bid uuid,epoch integer,target uuid,expected uuid,step text)
returns text language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); sender uuid; info jsonb; gate uuid;
 signed_at timestamptz; stamp bigint; rid uuid; services jsonb;
begin
 if actor is null or step is null or step not in ('invite','accept','confirm','cancel','decline') then
   raise exception 'Invalid action'; end if;
 select user_id,created_at into actor,signed_at from auth.sessions
   where id=(auth.jwt()->>'session_id')::uuid and user_id=auth.uid()
   and (not_after is null or not_after>clock_timestamp()) for share;
 if actor is null then raise exception 'Sign in again'; end if;
 select owner_uid into sender from business_private.businesses
   where id=bid and generation=epoch and (owner_uid=auth.uid() or
     exists(select 1 from business_private.pending p
      where p.business_id=bid and (p.info->>'to')::uuid=actor)) for update;
 if sender is null or target is null or target=sender then raise exception 'Refresh business access'; end if;
 select p.info into info from business_private.pending p where business_id=bid for update;
 rid:=(info->>'id')::uuid;
 if rid is distinct from expected or (info is not null and
    ((info->>'from')::uuid is distinct from sender or (info->>'to')::uuid is distinct from target
     or (info->>'version')::integer is distinct from epoch)) then raise exception 'Stale invitation'; end if;
 if (step in ('accept','decline') and (actor<>target or info is null))
   or (step in ('invite','confirm','cancel') and actor<>sender) then raise exception 'Wrong account'; end if;
 if step in ('cancel','decline') then
   if info is null then raise exception 'No invitation'; end if;
   delete from business_private.pending where business_id=bid;
   delete from business_private.clearance where business_id=bid;
   return step;
 end if;
 if signed_at is null or signed_at<clock_timestamp()-interval '5 minutes' or signed_at>clock_timestamp()
   then raise exception 'Sign in again'; end if;
 perform 1 from auth.users where id in (sender,target) and email_confirmed_at is not null for share;
 if (select count(*) from auth.users where id in (sender,target) and email_confirmed_at is not null)<>2
   then raise exception 'Two verified logins required'; end if;
 lock table public.user_subscriptions,public.seller_integrations,public.user_push_tokens,catshare_blush.assignments in share row exclusive mode nowait;
 if cardinality(business_private.holds(bid,sender,target))>0 then raise exception 'Resolve transfer holds'; end if;
 select id,approved_services into gate,services from business_private.clearance where business_id=bid and generation=epoch
   and recipient=target and valid_until>clock_timestamp() for update;
 if services is not null and services is distinct from business_private.services(bid,sender,target)
   then raise exception 'Service review expired'; end if;
 if info is not null and coalesce(services,'null'::jsonb) is distinct from info->'services'
   then raise exception 'Service scope changed'; end if;
 if gate is null or (info is not null and gate is distinct from (info->>'clearance')::uuid)
   then raise exception 'Review backup, devices and media again'; end if;
 stamp:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 if info is not null and stamp >= (info->>'expires')::bigint then raise exception 'Expired invitation'; end if;
 if step='invite' and info is null then
   insert into business_private.pending values(bid,jsonb_build_object('id',gen_random_uuid(),
    'from',sender,'to',target,'workspace',bid,'version',epoch,'created',stamp,'created_at',clock_timestamp(),
    'expires',stamp+86400000,'clearance',gate,'services',services));
 elsif step='accept' and not (info ? 'accepted') and signed_at > (info->>'created_at')::timestamptz then
   update business_private.pending set info=business_private.pending.info||jsonb_build_object('accepted',stamp,'accepted_at',clock_timestamp())
    where business_id=bid;
 elsif step='confirm' and info ? 'accepted' and signed_at > (info->>'accepted_at')::timestamptz then
   -- Paid plan and provider keys remain on the immutable business namespace.
   update business_private.businesses set owner_uid=target,generation=generation+1
     where id=bid and generation=epoch and owner_uid=sender;
   if not found then raise exception 'Ownership changed'; end if;
   insert into business_private.businesses(owner_uid)
     select sender where not exists(select 1 from business_private.businesses where owner_uid=sender);
   insert into business_private.events(request_id,business_id,previous_owner,next_owner,generation)
     values(rid,bid,sender,target,epoch+1);
   delete from business_private.pending where business_id=bid;
   delete from business_private.clearance where business_id=bid;
 else raise exception 'Refresh and sign in again after the previous approval'; end if;
 return step;
end $$;
revoke all on function public.cs_transfer_list(),public.cs_transfer_step(uuid,integer,uuid,uuid,text) from public,anon;
grant execute on function public.cs_transfer_list(),public.cs_transfer_step(uuid,integer,uuid,uuid,text) to authenticated;
commit;
