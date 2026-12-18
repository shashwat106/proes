-- Individual email addresses that may sign in although their domain is not a firm domain (for example an owner's
-- own Gmail). Only the exact addresses listed; the domain itself stays closed. Sign-in is still Google only.
-- Add one:    update public.app_settings set allowed_emails = array_append(allowed_emails, 'name@gmail.com');
-- Remove one: update public.app_settings set allowed_emails = array_remove(allowed_emails, 'name@gmail.com');
alter table public.app_settings add column if not exists allowed_emails text[] not null default '{}';

create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  em text := lower(trim(new.email));
  dom text := split_part(em, '@', 2);
begin
  -- session_user is the login role of the connection (a security definer function changes current_user).
  if session_user = 'supabase_auth_admin'
     and coalesce(new.raw_app_meta_data ->> 'provider', '') <> 'google' then
    raise exception 'Sign in with your firm Google account.';
  end if;
  if not exists (select 1 from public.app_settings
                 where dom = any (allowed_domains)
                    or em = any (select lower(trim(x)) from unnest(allowed_emails) x)) then
    raise exception 'Only firm accounts can sign in.';
  end if;
  insert into public.profiles (id, email, full_name)
  values (new.id, em,
          coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(em, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
