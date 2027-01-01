create table public.category_covers (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  covers jsonb not null check (jsonb_typeof(covers)='object' and octet_length(covers::text)<=524288)
);
alter table public.category_covers enable row level security;
revoke all on public.category_covers from public, anon, authenticated;
grant select, insert, update (covers,revision) on public.category_covers to authenticated;
create policy covers_read on public.category_covers for select to authenticated using (owner_id=(select auth.uid()));
create policy covers_insert on public.category_covers for insert to authenticated with check (owner_id=(select auth.uid()));
create policy covers_edit on public.category_covers for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
