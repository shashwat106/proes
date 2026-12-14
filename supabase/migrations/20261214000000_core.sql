-- Acupro practice tool: core schema and access rules.
--
-- Security model
--   * Every table has row-level security on. Nothing is readable or writable unless a policy says so.
--   * Signed-in users can only SELECT through policies. All changes to client work go through
--     SECURITY DEFINER functions (create_project, create_subproject, act_on_subproject, ...), which check
--     the caller's level before touching anything and write the activity log in the same transaction.
--   * Nothing can be deleted by anyone: there are no DELETE grants or policies.
--   * The activity log is append-only: no role can update or delete it.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- levels and statuses
create type public.user_role as enum ('partner', 'admin', 'manager', 'member');
create type public.project_status as enum ('pending', 'active', 'rejected', 'closed');
create type public.sub_category as enum ('statutory', 'non_statutory', 'meeting');
create type public.sub_status as enum ('not_started', 'in_progress', 'submitted', 'sent_back', 'closed', 'not_applicable');
create type public.approval as enum ('pending', 'approved', 'rejected');

-- ---------------------------------------------------------------- settings
create table public.app_settings (
  id boolean primary key default true check (id),
  allowed_domains text[] not null default array['acupro.in'],
  idle_logout_minutes int not null default 30 check (idle_logout_minutes between 5 and 480)
);
insert into public.app_settings default values;

-- ---------------------------------------------------------------- people and teams
create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  email text not null unique,
  full_name text not null,
  role public.user_role,               -- null = signed in but no access until an admin gives a level
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  manager_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id),
  user_id uuid not null references public.profiles (id),
  primary key (team_id, user_id)
);

-- ---------------------------------------------------------------- client work
create sequence public.client_group_code start 5000 maxvalue 8999;
create table public.client_groups (
  id uuid primary key default gen_random_uuid(),
  code int not null unique default nextval('public.client_group_code'),
  name text not null,
  created_at timestamptz not null default now()
);

create sequence public.project_code start 20000 maxvalue 99999;
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  code int not null unique default nextval('public.project_code'),
  name text not null check (length(trim(name)) > 0),
  client_group_id uuid not null references public.client_groups (id),
  team_id uuid not null references public.teams (id),
  status public.project_status not null default 'pending',
  created_by uuid not null references public.profiles (id),
  decided_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.subprojects (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  seq int not null,
  code text not null unique,
  name text not null check (length(trim(name)) > 0),
  category public.sub_category not null default 'statutory',
  due date not null,
  doer_id uuid not null references public.profiles (id),
  reviewer_id uuid not null references public.profiles (id),
  status public.sub_status not null default 'not_started',
  approval public.approval not null default 'approved',
  ack_no text,
  date_filed text,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, seq),
  check (doer_id <> reviewer_id)
);
create index on public.subprojects (doer_id);
create index on public.subprojects (reviewer_id);
create index on public.subprojects (project_id);

create table public.comments (
  id bigint generated always as identity primary key,
  subproject_id uuid not null references public.subprojects (id),
  author_id uuid not null references public.profiles (id),
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create table public.attachments (
  id bigint generated always as identity primary key,
  subproject_id uuid not null references public.subprojects (id),
  name text not null,
  storage_path text not null unique,
  uploaded_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- activity log (append only)
create table public.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles (id),
  action text not null,
  summary text not null,
  team_id uuid references public.teams (id),
  project_id uuid references public.projects (id),
  subproject_id uuid references public.subprojects (id),
  old_value jsonb,
  new_value jsonb
);
create index on public.activity_log (team_id, at desc);
create index on public.activity_log (project_id, at desc);

create function public.forbid_change() returns trigger language plpgsql as $$
begin
  raise exception 'The activity log cannot be changed or deleted.';
end $$;
create trigger activity_log_append_only before update or delete on public.activity_log
  for each row execute function public.forbid_change();

-- ---------------------------------------------------------------- who am I (used by every rule)
create function public.my_role() returns public.user_role
  language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active
$$;

create function public.is_firmwide() returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() in ('partner', 'admin'), false)
$$;

create function public.manages_team(t uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teams where id = t and manager_id = auth.uid())
    and public.my_role() is not null
$$;

create function public.in_team(t uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = t and user_id = auth.uid())
    and public.my_role() is not null
$$;

create function public.can_see_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.is_firmwide()
      or (public.my_role() is not null and (s.doer_id = auth.uid() or s.reviewer_id = auth.uid()))
      or exists (select 1 from public.projects p where p.id = s.project_id and public.manages_team(p.team_id))
$$;

-- ---------------------------------------------------------------- row-level security
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.client_groups enable row level security;
alter table public.projects enable row level security;
alter table public.subprojects enable row level security;
alter table public.comments enable row level security;
alter table public.attachments enable row level security;
alter table public.activity_log enable row level security;

-- Only reads are granted. Every write goes through the functions below.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;

create policy "settings: anyone with a level" on public.app_settings for select
  using (public.my_role() is not null);

-- Names and emails are needed to pick a doer or reviewer from anywhere in the firm.
create policy "profiles: anyone with a level, and yourself" on public.profiles for select
  using (id = auth.uid() or public.my_role() is not null);

create policy "teams: firm-wide, their manager, their members" on public.teams for select
  using (public.is_firmwide() or manager_id = auth.uid() or public.in_team(id));

create policy "team members: firm-wide, the team's manager, yourself" on public.team_members for select
  using (public.is_firmwide() or public.manages_team(team_id) or user_id = auth.uid());

create policy "client groups: anyone with a level" on public.client_groups for select
  using (public.my_role() is not null);

-- A member sees project headings of their own teams (to request subprojects) and of any project
-- holding their work. They never see other people's subprojects: that rule is on subprojects.
create policy "projects: firm-wide, team manager, my teams, or has my work" on public.projects for select
  using (
    public.is_firmwide()
    or public.manages_team(team_id)
    or public.in_team(team_id)
    or exists (select 1 from public.subprojects s
               where s.project_id = projects.id and (s.doer_id = auth.uid() or s.reviewer_id = auth.uid())
                 and public.my_role() is not null)
  );

create policy "subprojects: firm-wide, team manager, or my own" on public.subprojects for select
  using (public.can_see_subproject(subprojects));

create policy "comments: whoever can see the subproject" on public.comments for select
  using (exists (select 1 from public.subprojects s where s.id = subproject_id and public.can_see_subproject(s)));

create policy "attachments: whoever can see the subproject" on public.attachments for select
  using (exists (select 1 from public.subprojects s where s.id = subproject_id and public.can_see_subproject(s)));

-- Members do not get the log. Managers see their own teams' entries; partner and admin see all.
create policy "log: firm-wide, or my teams as manager" on public.activity_log for select
  using (public.is_firmwide() or (team_id is not null and public.manages_team(team_id)));

-- ---------------------------------------------------------------- sign-in: firm accounts only
create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  dom text := lower(split_part(new.email, '@', 2));
begin
  if not exists (select 1 from public.app_settings where dom = any (allowed_domains)) then
    raise exception 'Only firm accounts can sign in.';
  end if;
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email),
          coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- helpers for the write functions
create function public.require_level() returns public.user_role
  language plpgsql stable security definer set search_path = '' as $$
declare r public.user_role := public.my_role();
begin
  if r is null then raise exception 'Your account has no access yet. Ask an admin.'; end if;
  return r;
end $$;

create function public.log_event(_action text, _summary text, _team uuid, _project uuid, _sub uuid,
                                 _old jsonb default null, _new jsonb default null) returns void
  language sql security definer set search_path = '' as $$
  insert into public.activity_log (actor_id, action, summary, team_id, project_id, subproject_id, old_value, new_value)
  values (auth.uid(), _action, _summary, _team, _project, _sub, _old, _new)
$$;

create function public.person_name(u uuid) returns text
  language sql stable security definer set search_path = '' as $$
  select full_name from public.profiles where id = u
$$;

create function public.check_assignable(u uuid) returns void
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = u and active and role in ('partner', 'manager', 'member')) then
    raise exception 'That person cannot be given work.';
  end if;
end $$;

-- ---------------------------------------------------------------- projects
create function public.create_project(_name text, _client_group uuid, _team uuid) returns public.projects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
begin
  if not (r = 'partner' or public.manages_team(_team)) then
    raise exception 'Only the team''s manager or a partner can create a project.';
  end if;
  insert into public.projects (name, client_group_id, team_id, created_by, status, decided_by)
  values (trim(_name), _client_group, _team, auth.uid(),
          case when r = 'partner' then 'active'::public.project_status else 'pending' end,
          case when r = 'partner' then auth.uid() end)
  returning * into p;
  perform public.log_event('project.create', 'Created project ' || p.code || ' ' || p.name, p.team_id, p.id, null, null, to_jsonb(p));
  return p;
end $$;

create function public.decide_project(_project uuid, _approve boolean, _reason text default null) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  p public.projects;
begin
  if public.require_level() <> 'partner' then raise exception 'Only a partner approves projects.'; end if;
  select * into p from public.projects where id = _project for update;
  if p.id is null or p.status <> 'pending' then raise exception 'This project is not waiting for approval.'; end if;
  if p.created_by = auth.uid() then raise exception 'You cannot approve your own request.'; end if;
  if not _approve and coalesce(trim(_reason), '') = '' then raise exception 'Give a reason for rejecting.'; end if;
  update public.projects set status = case when _approve then 'active'::public.project_status else 'rejected' end,
                             decided_by = auth.uid()
   where id = _project;
  perform public.log_event(case when _approve then 'project.approve' else 'project.reject' end,
    (case when _approve then 'Approved project ' else 'Rejected project ' end) || p.code || ' ' || p.name
      || coalesce(': ' || nullif(trim(_reason), ''), ''),
    p.team_id, p.id, null);
end $$;

-- ---------------------------------------------------------------- subprojects
create function public.create_subproject(_project uuid, _name text, _category public.sub_category, _due date,
                                         _doer uuid, _reviewer uuid) returns public.subprojects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  s public.subprojects;
  n int;
  boss boolean;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null or p.status <> 'active' then raise exception 'Subprojects can only be added to an active project.'; end if;
  boss := r = 'partner' or public.manages_team(p.team_id);
  if not (boss or (r = 'member' and public.in_team(p.team_id))) then
    raise exception 'You cannot add subprojects to this project.';
  end if;
  if _doer = _reviewer then raise exception 'The doer and reviewer must be different people.'; end if;
  perform public.check_assignable(_doer);
  perform public.check_assignable(_reviewer);
  select coalesce(max(seq), 0) + 1 into n from public.subprojects where project_id = p.id;
  if n > 999 then raise exception 'This project has reached 999 subprojects.'; end if;
  insert into public.subprojects (project_id, seq, code, name, category, due, doer_id, reviewer_id, approval, created_by)
  values (p.id, n, p.code || '-' || lpad(n::text, 3, '0'), trim(_name), _category, _due, _doer, _reviewer,
          case when boss then 'approved'::public.approval else 'pending' end, auth.uid())
  returning * into s;
  perform public.log_event('subproject.create',
    (case when boss then 'Added ' else 'Requested ' end) || s.code || ' ' || s.name || ' (doer ' || public.person_name(_doer)
      || ', reviewer ' || public.person_name(_reviewer) || ')',
    p.team_id, p.id, s.id, null, to_jsonb(s));
  return s;
end $$;

create function public.decide_subproject(_sub uuid, _approve boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  s public.subprojects;
  p public.projects;
begin
  perform public.require_level();
  select * into s from public.subprojects where id = _sub for update;
  select * into p from public.projects where id = s.project_id;
  if s.id is null or s.approval <> 'pending' then raise exception 'This subproject is not waiting for approval.'; end if;
  if not (public.manages_team(p.team_id) or public.my_role() = 'partner') then
    raise exception 'Only the team''s manager approves subprojects.';
  end if;
  if s.created_by = auth.uid() then raise exception 'You cannot approve your own request.'; end if;
  update public.subprojects set approval = case when _approve then 'approved'::public.approval else 'rejected' end,
                                updated_at = now() where id = _sub;
  perform public.log_event(case when _approve then 'subproject.approve' else 'subproject.reject' end,
    (case when _approve then 'Approved ' else 'Rejected ' end) || s.code || ' ' || s.name, p.team_id, p.id, s.id);
end $$;

-- Change doer and/or reviewer. Allowed for the doer, the reviewer, the team's manager and partners.
create function public.reassign_subproject(_sub uuid, _doer uuid, _reviewer uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  s public.subprojects;
  p public.projects;
  d uuid; v uuid;
begin
  select * into s from public.subprojects where id = _sub for update;
  if s.id is null then raise exception 'Subproject not found.'; end if;
  select * into p from public.projects where id = s.project_id;
  if not (r = 'partner' or public.manages_team(p.team_id) or auth.uid() in (s.doer_id, s.reviewer_id)) then
    raise exception 'You cannot change who works on this.';
  end if;
  if s.status in ('closed', 'not_applicable') then raise exception 'Closed work cannot be reassigned.'; end if;
  d := coalesce(_doer, s.doer_id); v := coalesce(_reviewer, s.reviewer_id);
  if d = v then raise exception 'The doer and reviewer must be different people.'; end if;
  if d = s.doer_id and v = s.reviewer_id then return; end if;
  perform public.check_assignable(d);
  perform public.check_assignable(v);
  update public.subprojects set doer_id = d, reviewer_id = v, updated_at = now() where id = _sub;
  perform public.log_event('subproject.reassign',
    'Changed ' || s.code || ' ' || s.name || ': '
      || concat_ws(', ',
           case when d <> s.doer_id then 'doer ' || public.person_name(s.doer_id) || ' → ' || public.person_name(d) end,
           case when v <> s.reviewer_id then 'reviewer ' || public.person_name(s.reviewer_id) || ' → ' || public.person_name(v) end),
    p.team_id, p.id, s.id,
    jsonb_build_object('doer', s.doer_id, 'reviewer', s.reviewer_id),
    jsonb_build_object('doer', d, 'reviewer', v));
end $$;

-- The filing pop-up. _action: comment, start, submit, not_applicable, approve, send_back, reopen
create function public.act_on_subproject(_sub uuid, _action text, _ack text default null,
                                         _filed text default null, _comment text default null) returns public.subprojects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  s public.subprojects;
  p public.projects;
  me uuid := auth.uid();
  is_doer boolean; is_rev boolean; boss boolean;
  cm text := nullif(trim(coalesce(_comment, '')), '');
  nxt public.sub_status;
  label text;
begin
  select * into s from public.subprojects where id = _sub for update;
  if s.id is null or not public.can_see_subproject(s) then raise exception 'Subproject not found.'; end if;
  select * into p from public.projects where id = s.project_id;
  if s.approval <> 'approved' then raise exception 'This subproject is still waiting for approval.'; end if;
  is_doer := s.doer_id = me; is_rev := s.reviewer_id = me;
  boss := r = 'partner' or public.manages_team(p.team_id);
  nxt := s.status;

  if _action = 'comment' then
    if cm is null then raise exception 'Write a comment first.'; end if;
  elsif _action = 'start' then
    if not is_doer or s.status <> 'not_started' then raise exception 'Only the doer can start this.'; end if;
    nxt := 'in_progress'; label := 'Started';
  elsif _action = 'submit' then
    if not is_doer or s.status not in ('not_started', 'in_progress', 'sent_back') then raise exception 'Only the doer can submit this.'; end if;
    if s.category = 'statutory' and nullif(trim(coalesce(_ack, '')), '') is null then raise exception 'Add the ack. no.'; end if;
    nxt := 'submitted'; label := 'Submitted';
  elsif _action = 'not_applicable' then
    if not (is_doer or boss) or s.status in ('closed', 'not_applicable') then raise exception 'You cannot mark this not applicable.'; end if;
    if cm is null then raise exception 'Add a comment saying why.'; end if;
    nxt := 'not_applicable'; label := 'Marked not applicable';
  elsif _action = 'approve' then
    if not is_rev or s.status <> 'submitted' then raise exception 'Only the reviewer can approve this.'; end if;
    nxt := 'closed'; label := 'Approved and closed';
  elsif _action = 'send_back' then
    if not is_rev or s.status <> 'submitted' then raise exception 'Only the reviewer can send this back.'; end if;
    if cm is null then raise exception 'Add a comment saying what to change.'; end if;
    nxt := 'sent_back'; label := 'Sent back';
  elsif _action = 'reopen' then
    if not (is_rev or boss) or s.status not in ('closed', 'not_applicable') then raise exception 'You cannot reopen this.'; end if;
    nxt := 'in_progress'; label := 'Reopened';
  else
    raise exception 'Unknown action.';
  end if;

  if _action in ('start', 'submit') and is_doer then
    update public.subprojects
       set ack_no = coalesce(nullif(trim(_ack), ''), ack_no),
           date_filed = coalesce(nullif(trim(_filed), ''), date_filed)
     where id = _sub;
  end if;
  if nxt <> s.status then
    update public.subprojects set status = nxt, updated_at = now() where id = _sub;
  end if;
  if cm is not null then
    insert into public.comments (subproject_id, author_id, body) values (_sub, me, cm);
  end if;
  perform public.log_event('subproject.' || _action,
    coalesce(label, 'Commented on') || ' ' || s.code || ' ' || s.name || coalesce(': ' || cm, ''),
    p.team_id, p.id, s.id,
    jsonb_build_object('status', s.status, 'ack_no', s.ack_no, 'date_filed', s.date_filed),
    (select jsonb_build_object('status', x.status, 'ack_no', x.ack_no, 'date_filed', x.date_filed)
       from public.subprojects x where x.id = _sub));
  select * into s from public.subprojects where id = _sub;
  return s;
end $$;

-- ---------------------------------------------------------------- admin: people and teams
create function public.set_user_level(_user uuid, _role public.user_role, _active boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare old public.profiles;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _user = auth.uid() and (_role is distinct from 'admin' or not _active) then
    raise exception 'You cannot remove your own admin access.';
  end if;
  select * into old from public.profiles where id = _user for update;
  update public.profiles set role = _role, active = _active where id = _user;
  perform public.log_event('user.level', 'Set ' || old.full_name || ' to ' || coalesce(_role::text, 'no access')
    || case when _active then '' else ' (switched off)' end, null, null, null,
    jsonb_build_object('role', old.role, 'active', old.active), jsonb_build_object('role', _role, 'active', _active));
end $$;

create function public.save_team(_team uuid, _name text, _manager uuid, _members uuid[]) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare t uuid := _team;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages teams.'; end if;
  if not exists (select 1 from public.profiles where id = _manager and role in ('manager', 'partner') and active) then
    raise exception 'The team manager must be a manager or partner.';
  end if;
  if t is null then
    insert into public.teams (name, manager_id) values (trim(_name), _manager) returning id into t;
  else
    update public.teams set name = trim(_name), manager_id = _manager where id = t;
  end if;
  delete from public.team_members where team_id = t and not (user_id = any (_members));
  insert into public.team_members (team_id, user_id) select t, unnest(_members) on conflict do nothing;
  perform public.log_event('team.save', 'Saved team ' || trim(_name) || ' (' || coalesce(array_length(_members, 1), 0) || ' members)', t, null, null);
  return t;
end $$;

-- Functions are callable only by signed-in users; each one checks the caller's level itself.
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.create_project(text, uuid, uuid),
  public.decide_project(uuid, boolean, text),
  public.create_subproject(uuid, text, public.sub_category, date, uuid, uuid),
  public.decide_subproject(uuid, boolean),
  public.reassign_subproject(uuid, uuid, uuid),
  public.act_on_subproject(uuid, text, text, text, text),
  public.set_user_level(uuid, public.user_role, boolean),
  public.save_team(uuid, text, uuid, uuid[]),
  public.my_role(), public.is_firmwide(), public.manages_team(uuid), public.in_team(uuid),
  public.can_see_subproject(public.subprojects)
  to authenticated;
-- Internal helpers stay private.
revoke execute on function public.log_event(text, text, uuid, uuid, uuid, jsonb, jsonb),
  public.require_level(), public.person_name(uuid), public.check_assignable(uuid),
  public.handle_new_user(), public.forbid_change() from authenticated;

-- ---------------------------------------------------------------- proof files (private bucket)
insert into storage.buckets (id, name, public, file_size_limit)
values ('proof', 'proof', false, 26214400)
on conflict (id) do nothing;

-- Files live at proof/<subproject id>/<file>. Read and upload follow the subproject's visibility;
-- uploading also needs the doer, reviewer, manager or partner.
create policy "proof: read if you can see the subproject" on storage.objects for select to authenticated
  using (bucket_id = 'proof' and exists (
    select 1 from public.subprojects s where s.id::text = (storage.foldername(objects.name))[1] and public.can_see_subproject(s)));

create policy "proof: upload if you work on it" on storage.objects for insert to authenticated
  with check (bucket_id = 'proof' and exists (
    select 1 from public.subprojects s join public.projects p on p.id = s.project_id
     where s.id::text = (storage.foldername(objects.name))[1]
       and (auth.uid() in (s.doer_id, s.reviewer_id) or public.manages_team(p.team_id) or public.my_role() = 'partner')));

create function public.record_attachment(_sub uuid, _name text, _path text) returns void
  language plpgsql security definer set search_path = '' as $$
declare s public.subprojects;
begin
  perform public.require_level();
  select * into s from public.subprojects where id = _sub;
  if s.id is null or not public.can_see_subproject(s) then raise exception 'Subproject not found.'; end if;
  if split_part(_path, '/', 1) <> _sub::text then raise exception 'Wrong file location.'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'proof' and name = _path) then
    raise exception 'Upload the file first.';
  end if;
  insert into public.attachments (subproject_id, name, storage_path, uploaded_by) values (_sub, _name, _path, auth.uid());
  perform public.log_event('subproject.attach', 'Attached ' || _name || ' to ' || s.code,
    (select team_id from public.projects where id = s.project_id), s.project_id, s.id);
end $$;
revoke execute on function public.record_attachment(uuid, text, text) from public, anon;
grant execute on function public.record_attachment(uuid, text, text) to authenticated;
