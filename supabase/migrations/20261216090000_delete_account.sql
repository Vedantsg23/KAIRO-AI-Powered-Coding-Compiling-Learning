-- Delete account: lets a signed-in student remove their own account.
--
-- Deleting the auth.users row also deletes every row the account owns, because
-- profiles, code_files, progress, settings, notebooks and runs all reference
-- auth.users with "on delete cascade" (see 20261014193302_kairo_accounts.sql).
--
-- The function runs with its owner's rights (security definer) so it may delete
-- from auth.users, but it only ever deletes the caller's own row: the id comes
-- from auth.uid() (the signed-in user's JWT), never from an argument. Visitors
-- without an account cannot call it.
--
-- The web app calls it from Profile -> Delete account (supabase.rpc), then
-- signs out and removes the account's copies from that browser.
--
-- Apply it once to the project: `supabase db push`, or paste it into the SQL
-- editor (Dashboard -> SQL Editor -> New query -> Run).

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to delete your account.' using errcode = '42501';
  end if;
  delete from auth.users where id = me;
end;
$$;

comment on function public.delete_my_account() is
  'Deletes the signed-in user and, through on-delete-cascade, all of their KAIRO data.';

revoke all on function public.delete_my_account() from public;
revoke all on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;
