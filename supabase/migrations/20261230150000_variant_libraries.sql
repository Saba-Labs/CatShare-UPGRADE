create table public.variant_libraries (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  library jsonb not null check (
    jsonb_typeof(library) = 'object' and library ?& array['groups','templates']
    and jsonb_typeof(library->'groups') = 'array'
    and jsonb_typeof(library->'templates') = 'array'
    and octet_length(library::text) <= 524288
  )
);
alter table public.variant_libraries enable row level security;
revoke all on public.variant_libraries from public, anon, authenticated;
grant select, insert, update (library,revision) on public.variant_libraries to authenticated;
create policy own_library_read on public.variant_libraries for select to authenticated using (owner_id = (select auth.uid()));
create policy own_library_create on public.variant_libraries for insert to authenticated with check (owner_id = (select auth.uid()));
create policy own_library_update on public.variant_libraries for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
