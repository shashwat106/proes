-- IP addresses on every logged change, and a log of sign-ins and sign-outs. Only the admin can read either.
--
-- Two addresses are kept, because the first one is only as honest as whoever sent it:
--   ip          what the app says the person's address is (the app sends it as x-client-ip on every request)
--   gateway_ip  the address that connected to Supabase, set by Supabase's own edge. For work done in the app this is
--               the app's server. Someone who skips the app and calls the API with their own token can send any "ip"
--               they like, but this one shows where they really were.

-- One address from the request's headers, or null. Never raises: a bad header must not stop anyone's work.
create function public.header_ip(_name text) returns inet
  language plpgsql stable set search_path = '' as $$
begin
  return host(nullif(trim(current_setting('request.headers', true)::json ->> _name), '')::inet)::inet;
exception when others then
  return null;
end $$;
revoke all on function public.header_ip(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- every logged change
-- Added empty first, so old lines stay blank rather than getting the address of whoever runs this.
alter table public.activity_log add column ip inet, add column gateway_ip inet;
alter table public.activity_log
  alter column ip set default public.header_ip('x-client-ip'),
  alter column gateway_ip set default public.header_ip('cf-connecting-ip');

-- Teams read each other's log lines, but not each other's addresses: everything except the two new columns.
revoke select on public.activity_log from authenticated;
grant select (id, at, actor_id, action, summary, team_id, project_id, subproject_id, old_value, new_value)
  on public.activity_log to authenticated;

create function public.change_ips(_ids bigint[]) returns table (id bigint, ip text, gateway_ip text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin can see IP addresses.'; end if;
  return query select l.id, host(l.ip), host(l.gateway_ip) from public.activity_log l where l.id = any (_ids);
end $$;
revoke all on function public.change_ips(bigint[]) from public, anon;
grant execute on function public.change_ips(bigint[]) to authenticated;

-- ---------------------------------------------------------------- sign-ins and sign-outs
create table public.sign_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null references public.profiles (id),
  session_id uuid not null,
  event text not null check (event in ('sign_in', 'sign_out', 'idle_sign_out')),
  ip inet default public.header_ip('x-client-ip'),
  gateway_ip inet default public.header_ip('cf-connecting-ip'),
  device text check (length(device) <= 400),
  -- Each session starts once and ends once, so calling again cannot fill the table.
  unique (session_id, event)
);
create index sign_events_at_idx on public.sign_events (at desc, id desc);
create index sign_events_user_id_at_idx on public.sign_events (user_id, at desc, id desc);

create function public.forbid_sign_event_change() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'The sign-in log cannot be changed or deleted.';
end $$;
revoke all on function public.forbid_sign_event_change() from public, anon, authenticated;
create trigger sign_events_append_only before update or delete on public.sign_events
  for each row execute function public.forbid_sign_event_change();

alter table public.sign_events enable row level security;
revoke all on public.sign_events from public, anon, authenticated;
grant select on public.sign_events to authenticated;
create policy "sign_events: admin only" on public.sign_events for select to authenticated
  using ((select public.my_role()) = 'admin');

-- The person and session come from the signed token, never from the caller. Needs no level: someone switched off
-- who still signs in is worth seeing.
create function public.record_sign_event(_event text, _device text) returns void
  language plpgsql security definer set search_path = '' as $$
declare s uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if auth.uid() is null or s is null then raise exception 'Sign in first.'; end if;
  insert into public.sign_events (user_id, session_id, event, device)
  values (auth.uid(), s, _event, left(nullif(trim(_device), ''), 400))
  on conflict (session_id, event) do nothing;
end $$;
revoke all on function public.record_sign_event(text, text) from public, anon;
grant execute on function public.record_sign_event(text, text) to authenticated;

-- ---------------------------------------------------------------- index
-- "What did this person do, and from where": the one unindexed link column that is worth an index.
create index activity_log_actor_id_at_idx on public.activity_log (actor_id, at desc);
