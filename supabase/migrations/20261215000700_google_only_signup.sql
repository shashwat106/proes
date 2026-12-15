-- Security audit 15-12-2026: new accounts come from Google only.
--
-- Email sign-up was open with no confirmation step, and the app's public key ships to every browser.
-- So anyone could call the Auth API directly and create "anyone@acuproconsulting.com" with a password
-- they chose, without owning that mailbox. The account got a profile, waited in the admin's
-- "Pick a level" list under any name it liked, and if the real person later signed in with Google
-- the two logins could end up on one account whose password the outsider knows.
--
-- The fix: when the Auth service creates a user, it must have come through Google. Accounts made
-- directly in the database (seed data and tests, run as postgres) are unaffected, and existing
-- accounts keep signing in as before: this only runs when a new user is created.
create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  dom text := lower(split_part(new.email, '@', 2));
begin
  -- session_user is the login role of the connection (a security definer function changes current_user).
  if session_user = 'supabase_auth_admin'
     and coalesce(new.raw_app_meta_data ->> 'provider', '') <> 'google' then
    raise exception 'Sign in with your firm Google account.';
  end if;
  if not exists (select 1 from public.app_settings where dom = any (allowed_domains)) then
    raise exception 'Only firm accounts can sign in.';
  end if;
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email),
          coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
