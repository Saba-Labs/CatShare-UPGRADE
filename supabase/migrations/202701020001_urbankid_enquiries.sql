-- Only the server may record or mark enquiries. No public read endpoint.
create schema if not exists urbankid_private;
revoke all on schema urbankid_private from public, anon, authenticated;
create table if not exists urbankid_private.enquiries (
  id uuid primary key,
  received_at timestamptz not null default now(),
  client_hash text not null,
  message text not null check (length(message) between 5 and 5000),
  accepted_at timestamptz
);
alter table urbankid_private.enquiries enable row level security;
revoke all on urbankid_private.enquiries from public, anon, authenticated;
create index if not exists urbankid_received on urbankid_private.enquiries(received_at);

create or replace function public.record_urbankid_enquiry(request_id uuid,client_hash text,enquiry text)
returns text language plpgsql security definer set search_path='' as $$
declare
  slug text;
  profile jsonb;
  prior urbankid_private.enquiries%rowtype;
begin
  select store_slug into slug from public.stores where id::text='55dfa764-bcf8-4a46-bcf3-a2a050ad7b65';
  if slug is null then return 'closed'; end if;
  profile := public.storefront_search_index(slug);
  if (profile->>'id') is distinct from '55dfa764-bcf8-4a46-bcf3-a2a050ad7b65'
     or (profile->>'host') is distinct from 'www.urbankid.in'
     or (profile->>'blush') is distinct from 'true' then return 'closed'; end if;
  perform pg_catalog.pg_advisory_xact_lock(735523003);
  select * into prior from urbankid_private.enquiries e where e.id=request_id;
  if found then
    if prior.client_hash<>$2 or prior.message<>enquiry or prior.received_at<now()-interval '1 hour' then return 'closed'; end if;
    return case when prior.accepted_at is null then 'pending' else 'sent' end;
  end if;
  if (select count(*) from urbankid_private.enquiries e where e.received_at>now()-interval '15 minutes'
      and e.client_hash=$2)>=5 or
     (select count(*) from urbankid_private.enquiries e where e.received_at>now()-interval '1 hour')>=100
     then return 'limited'; end if;
  insert into urbankid_private.enquiries(id,client_hash,message) values(request_id,$2,enquiry);
  return 'pending';
end $$;

create or replace function public.accept_urbankid_enquiry(request_id uuid)
returns void language sql security definer set search_path='' as $$
  update urbankid_private.enquiries set accepted_at=now() where id=request_id and accepted_at is null;
$$;
revoke all on function public.record_urbankid_enquiry(uuid,text,text), public.accept_urbankid_enquiry(uuid) from public, anon, authenticated;
grant execute on function public.record_urbankid_enquiry(uuid,text,text), public.accept_urbankid_enquiry(uuid) to service_role;
