-- Bug reports and suggestions from inside the app (the user, 2026-12-30), instead of screenshots sent by message.
-- A person sees their own reports. The admin sees all of them, to read only. The developers (profiles.developer, set
-- only with SQL) see all and handle them. Screenshots usually show client names, so what leaves the app for a fix is
-- a cleaned text (dev_text) and the screenshots marked cleared, never the report itself.

-- Is the caller one of the people who build the app, with access switched on?
create function public.is_developer() returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.my_role() is not null and exists (select 1 from public.profiles where id = auth.uid() and developer)
$$;
revoke execute on function public.is_developer() from public, anon;
grant execute on function public.is_developer() to authenticated;

create table public.feedback (
  id bigint generated always as identity primary key,  -- shown as F-1, F-2, ...
  created_at timestamptz not null default now(),
  created_by uuid not null references public.profiles (id),
  kind text not null check (kind in ('problem', 'suggestion')),
  body text not null check (length(trim(body)) between 1 and 4000),
  impact text check (impact in ('small', 'slow', 'stuck')),
  page text check (length(page) <= 300),
  project text check (length(project) <= 20),
  device text check (length(device) <= 400),
  screen text check (length(screen) <= 40),
  error_ref text check (length(error_ref) <= 100),
  status text not null default 'new' check (status in ('new', 'in_progress', 'fixed', 'wont_fix')),
  reply text check (length(reply) <= 1000),
  ready boolean not null default false,
  dev_text text check (length(dev_text) <= 4000),
  updated_at timestamptz not null default now(),
  -- Only a problem has an impact, and nothing is ready to hand over without its checked text.
  check ((kind = 'problem') = (impact is not null)),
  check (not ready or length(trim(coalesce(dev_text, ''))) > 0)
);
create index feedback_created_by_idx on public.feedback (created_by, id desc);
create index feedback_status_idx on public.feedback (status, id desc);

create table public.feedback_files (
  id uuid primary key default gen_random_uuid(),
  feedback_id bigint not null references public.feedback (id),
  storage_path text not null unique,
  cleared boolean not null default false
);
create index feedback_files_feedback_id_idx on public.feedback_files (feedback_id);

alter table public.feedback enable row level security;
alter table public.feedback_files enable row level security;
revoke all on public.feedback, public.feedback_files from public, anon, authenticated;
grant select on public.feedback, public.feedback_files to authenticated;
create policy "feedback: your own, the admin, developers" on public.feedback for select to authenticated
  using ((select public.my_role()) = 'admin' or (select public.is_developer()) or (created_by = (select auth.uid()) and (select public.my_role()) is not null));
create policy "feedback files: with their report" on public.feedback_files for select to authenticated
  using (exists (select 1 from public.feedback f where f.id = feedback_id));

-- ---------------------------------------------------------------- screenshots (private), at feedback/<person>/<file>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback', 'feedback', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Is this screenshot part of a sent report? (Asked without the caller's own row rules.)
create function public.feedback_file_sent(_path text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.feedback_files where storage_path = _path)
$$;
revoke execute on function public.feedback_file_sent(text) from public, anon;
grant execute on function public.feedback_file_sent(text) to authenticated;

create policy "feedback: read your own, the admin, developers" on storage.objects for select to authenticated
  using (bucket_id = 'feedback' and ((select public.my_role()) = 'admin' or (select public.is_developer())
    or ((storage.foldername(name))[1] = (select auth.uid())::text and (select public.my_role()) is not null)));
create policy "feedback: upload to your own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'feedback' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.my_role()) is not null);
create policy "feedback: remove your own unsent upload" on storage.objects for delete to authenticated
  using (bucket_id = 'feedback' and owner_id = (select auth.uid())::text and not public.feedback_file_sent(name));

-- ---------------------------------------------------------------- sending and handling
-- The report and its screenshots (already uploaded) go in together, or not at all. Returns the report's number.
create function public.send_feedback(_kind text, _body text, _impact text, _page text, _project text, _device text,
                                     _screen text, _error_ref text, _paths text[]) returns bigint
  language plpgsql security definer set search_path = '' as $$
declare
  n bigint;
  p text;
begin
  perform public.require_level();
  if length(trim(coalesce(_body, ''))) = 0 then raise exception 'Write what happened first.'; end if;
  if length(_body) > 4000 then raise exception 'Keep the report under 4,000 letters.'; end if;
  if coalesce(array_length(_paths, 1), 0) > 5 then raise exception 'Attach at most 5 screenshots.'; end if;
  if (select count(*) from public.feedback where created_by = auth.uid() and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'You have sent 20 reports in the last hour. Try again later.';
  end if;
  insert into public.feedback (created_by, kind, body, impact, page, project, device, screen, error_ref)
  values (auth.uid(), _kind, trim(_body), case when _kind = 'problem' then coalesce(_impact, 'small') end, left(_page, 300),
          left(_project, 20), left(_device, 400), left(_screen, 40), left(_error_ref, 100))
  returning id into n;
  foreach p in array coalesce(_paths, '{}') loop
    if split_part(p, '/', 1) <> auth.uid()::text then raise exception 'Wrong file location.'; end if;
    if not exists (select 1 from storage.objects where bucket_id = 'feedback' and name = p) then raise exception 'Upload the screenshot first.'; end if;
    insert into public.feedback_files (feedback_id, storage_path) values (n, p);
  end loop;
  return n;
end $$;

-- The developers' side: status, a reply the reporter sees, and what may be handed over for a fix.
create function public.handle_feedback(_id bigint, _status text, _reply text, _ready boolean, _dev_text text, _cleared uuid[]) returns void
  language plpgsql security definer set search_path = '' as $$
declare old public.feedback;
begin
  perform public.require_level();
  if not public.is_developer() then raise exception 'Only a developer can change a report.'; end if;
  select * into old from public.feedback where id = _id for update;
  if old.id is null then raise exception 'Report not found.'; end if;
  if _ready and length(trim(coalesce(_dev_text, ''))) = 0 then raise exception 'Write the text for the fix file first.'; end if;
  update public.feedback set status = _status, reply = nullif(trim(_reply), ''), ready = coalesce(_ready, false),
    dev_text = nullif(trim(_dev_text), ''), updated_at = now() where id = _id;
  update public.feedback_files set cleared = (id = any (coalesce(_cleared, '{}'))) where feedback_id = _id;
  -- The log says that it changed, never what the report says.
  if old.status <> _status then
    perform public.log_event('feedback.status', 'Report F-' || _id || ': ' || replace(old.status, '_', ' ') || ' → ' || replace(_status, '_', ' '), null, null, null);
  end if;
  if old.ready is distinct from coalesce(_ready, false) then
    perform public.log_event('feedback.ready', 'Report F-' || _id || case when _ready then ' marked ready for the fix file' else ' no longer ready for the fix file' end, null, null, null);
  end if;
end $$;
revoke execute on function public.send_feedback(text, text, text, text, text, text, text, text, text[]),
  public.handle_feedback(bigint, text, text, boolean, text, uuid[]) from public, anon;
grant execute on function public.send_feedback(text, text, text, text, text, text, text, text, text[]),
  public.handle_feedback(bigint, text, text, boolean, text, uuid[]) to authenticated;
