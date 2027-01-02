-- Only authenticated single-owner legacy workspaces can use account deletion.
-- Keep the implementation private. The Phase 2 cutover retires this entry point.
set local lock_timeout='3s';
alter function public.delete_user_account(uuid) set schema cs_identity;
revoke all on function cs_identity.delete_user_account(uuid) from public,anon,authenticated,service_role;

create function public.delete_user_account(user_id uuid) returns json
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or actor is distinct from user_id then
   raise exception 'Sign in to your own account' using errcode='42501';
 end if;
 perform 1 from cs_identity.businesses b
 where b.owner_uid=actor and b.namespace=actor and b.generation=1 for update;
 if not found then
   raise exception 'Business ownership requires review' using errcode='42501';
 end if;
 return cs_identity.delete_user_account(actor);
end $$;
revoke all on function public.delete_user_account(uuid) from public,anon,service_role;
grant execute on function public.delete_user_account(uuid) to authenticated;
notify pgrst,'reload schema';
