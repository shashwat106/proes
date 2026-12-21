-- Roles and teams, as the firm decided on 2026-12-20 (review P1-01, P1-02, P1-04):
-- - The levels are Team member, Senior, Partner and Admin. "Manager" is renamed Senior; a Senior can do what a
--   manager could, in the teams they are in.
-- - Teams have no manager. A team is a set of people (team members, seniors, partners); anyone can be in several.
--   Admins are in every team without being added.
-- - Partners see only the teams they are in (before, they saw every team).
-- - On a subproject the doer is a Team member or a Senior, the reviewer a Senior or a Partner, both from the
--   project's team, and never the same person.

-- 1. The level is renamed; every person keeps theirs.
alter type public.user_role rename value 'manager' to 'senior';

-- 2. Who may be put in a team: anyone with a level except admins, who are in every team already.
--    (A team member is no longer limited to one team.)
create or replace function public.check_team_row() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = new.user_id;
  if p.left_at is not null then raise exception '% has left the firm.', p.full_name; end if;
  if p.role = 'admin' then raise exception '% is an admin, and admins are in every team already.', p.full_name; end if;
  return new;
end $$;

-- 3. Nobody loses what they could see: each team's manager joins it as a member, and each partner joins every
--    team (partners saw every team until now; the admin takes them out of teams that are not theirs).
insert into public.team_members (team_id, user_id)
select t.id, t.manager_id from public.teams t join public.profiles p on p.id = t.manager_id
where p.role is distinct from 'admin' and p.left_at is null
on conflict do nothing;
insert into public.team_members (team_id, user_id)
select t.id, p.id from public.teams t cross join public.profiles p
where p.role = 'partner' and p.left_at is null
on conflict do nothing;

-- 4. Teams have no manager any more.
drop policy if exists "teams: firm-wide, their manager, their members" on public.teams;
alter table public.teams drop column manager_id;
create policy "teams: the admin, and the people in them" on public.teams for select to authenticated
  using ((select public.is_firmwide()) or id in (select public.my_team_ids()));

-- 5. Who sees everything: only the admin now (partners see their own teams).
create or replace function public.is_firmwide() returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

-- The teams I am in.
create or replace function public.my_team_ids() returns setof uuid
  language sql stable security definer rows 3 set search_path = '' as $$
  select m.team_id from public.team_members m where m.user_id = auth.uid() and public.my_role() is not null
$$;

-- A Senior or Partner in the team: what a team's manager could do before (start or reopen work for others,
-- mark it not applicable, create projects, upload proof). The name is kept so the rules that use it stay as they were.
create or replace function public.manages_team(t uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() in ('senior', 'partner'), false)
     and exists (select 1 from public.team_members where team_id = t and user_id = auth.uid())
$$;

create or replace function public.in_project_team(_team uuid, _u uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = _team and user_id = _u)
$$;

-- Projects of my teams. Partners also see their teams' archived projects (closed over a year ago); before,
-- they saw every archived project.
create or replace function public.my_team_project_ids() returns setof uuid
  language sql stable security definer rows 300 set search_path = '' as $$
  select p.id from public.projects p
  where p.team_id = any (array(select public.my_team_ids()))
    and ((select public.my_role()) = 'partner'
         or not (p.status = 'closed' and coalesce(p.closed_at, (p.close_date::timestamp at time zone 'Asia/Kolkata')) < now() - interval '1 year'))
$$;

drop policy if exists "log: firm-wide, my teams as manager or member" on public.activity_log;
create policy "log: the admin, and my teams" on public.activity_log for select to authenticated
  using ((select public.is_firmwide())
         or (team_id in (select public.my_team_ids())
             and (project_id is null or (select public.my_role()) = 'partner'
                  or not (project_id in (select public.archived_project_ids())))));

create or replace function public.guard_archived() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if public.is_firmwide() or public.my_role() = 'partner' or auth.uid() is null then return coalesce(new, old); end if;
  if tg_table_name = 'subprojects' then pid := coalesce(new.project_id, old.project_id);
  else select s.project_id into pid from public.subprojects s where s.id = coalesce(new.subproject_id, old.subproject_id);
  end if;
  if exists (select 1 from public.projects p where p.id = pid and public.is_archived(p)) then
    raise exception 'This project is archived. Only the admin and partners can see it.';
  end if;
  return coalesce(new, old);
end $$;

-- 6. Doer and reviewer.
alter table public.subprojects add constraint doer_is_not_reviewer check (doer_id <> reviewer_id);

-- Can this person take this position on a subproject of this team? The doer is a Team member or a Senior, the
-- reviewer a Senior or a Partner; both must be in the project's team, have access, and not have left.
create or replace function public.check_pick(_team uuid, _u uuid, _as text) returns void
  language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = _u;
  if p.id is null or not p.active or p.left_at is not null or p.role is null or p.role = 'admin' then
    raise exception '% cannot be given work.', coalesce(p.full_name, 'That person');
  end if;
  if _as = 'doer' and p.role not in ('member', 'senior') then
    raise exception '% cannot be the doer. The doer must be a team member or a senior.', p.full_name;
  end if;
  if _as = 'reviewer' and p.role not in ('senior', 'partner') then
    raise exception '% cannot be the reviewer. The reviewer must be a senior or a partner.', p.full_name;
  end if;
  if not exists (select 1 from public.team_members where team_id = _team and user_id = _u) then
    raise exception '% is not in this project''s team.', p.full_name;
  end if;
end $$;
-- Used only inside the database's own functions; nobody calls it directly.
revoke all on function public.check_pick(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.can_edit_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(
    public.my_role() in ('admin', 'partner', 'senior', 'member') and (
         public.my_role() = 'admin'
      or s.doer_id = auth.uid() or s.reviewer_id = auth.uid()
      or exists (select 1 from public.projects p where p.id = s.project_id and public.in_team(p.team_id))),
    false)
$$;

create or replace function public.create_subproject(_project uuid, _name text, _category public.sub_category, _due date, _doer uuid, _reviewer uuid)
  returns public.subprojects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  s public.subprojects;
  n int;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null or p.status <> 'active' then raise exception 'Subprojects can only be added to an active project.'; end if;
  if p.close_requested_at is not null then raise exception 'This project is waiting for the admin to close it. Send it back first to add work.'; end if;
  if _doer is null or _reviewer is null then raise exception 'Pick a doer and a reviewer.'; end if;
  if not (r = 'admin' or public.in_team(p.team_id)) then
    raise exception 'You cannot add subprojects to this project.';
  end if;
  if _doer = _reviewer then raise exception 'The doer and reviewer must be different people.'; end if;
  perform public.check_pick(p.team_id, _doer, 'doer');
  perform public.check_pick(p.team_id, _reviewer, 'reviewer');
  n := public.next_sub_seq(p.id);
  insert into public.subprojects (project_id, seq, code, name, category, due, doer_id, reviewer_id, approval, created_by)
  values (p.id, n, p.code || '-' || n, trim(_name), _category, _due, _doer, _reviewer, 'approved', auth.uid())
  returning * into s;
  perform public.log_event('subproject.create',
    'Added ' || s.code || ' ' || s.name || ' (doer ' || public.person_name(_doer) || ', reviewer ' || public.person_name(_reviewer) || ')',
    p.team_id, p.id, s.id, null, to_jsonb(s));
  return s;
end $$;

-- A change checks only the person who changes: work given before these rules keeps its people until someone
-- changes them.
create or replace function public.reassign_subproject(_sub uuid, _doer uuid, _reviewer uuid) returns void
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
  if not public.can_edit_subproject(s) then raise exception 'You cannot change who works on this.'; end if;
  if s.status in ('closed', 'not_applicable') then raise exception 'Closed work cannot be reassigned.'; end if;
  d := coalesce(_doer, s.doer_id); v := coalesce(_reviewer, s.reviewer_id);
  if d = v then raise exception '% %: the doer and reviewer must be different people.', s.code, s.name; end if;
  if d is not distinct from s.doer_id and v is not distinct from s.reviewer_id then return; end if;
  if d is distinct from s.doer_id then perform public.check_pick(p.team_id, d, 'doer'); end if;
  if v is distinct from s.reviewer_id then perform public.check_pick(p.team_id, v, 'reviewer'); end if;
  update public.subprojects set doer_id = d, reviewer_id = v, updated_at = now() where id = _sub;
  perform public.log_event('subproject.reassign',
    'Changed ' || s.code || ' ' || s.name || ': '
      || concat_ws(', ',
           case when d is distinct from s.doer_id then 'doer ' || public.person_name(s.doer_id) || ' → ' || public.person_name(d) end,
           case when v is distinct from s.reviewer_id then 'reviewer ' || public.person_name(s.reviewer_id) || ' → ' || public.person_name(v) end),
    p.team_id, p.id, s.id,
    jsonb_build_object('doer', s.doer_id, 'reviewer', s.reviewer_id),
    jsonb_build_object('doer', d, 'reviewer', v));
end $$;

drop function public.check_member_pick(uuid, uuid);

-- 7. What a manager could do, a Senior or Partner in the team can now do; partners only in their own teams.
create or replace function public.act_on_subproject(_sub uuid, _action text, _ack text default null, _filed text default null, _comment text default null)
  returns public.subprojects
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
  filed text;
begin
  select * into s from public.subprojects where id = _sub for update;
  if s.id is null or not public.can_see_subproject(s) then raise exception 'Subproject not found.'; end if;
  select * into p from public.projects where id = s.project_id for update;
  is_doer := coalesce(s.doer_id = me, false); is_rev := coalesce(s.reviewer_id = me, false);
  if p.status <> 'active' then raise exception 'This project is closed. Its work can no longer be changed.'; end if;
  if p.close_requested_at is not null and _action <> 'comment' then
    raise exception 'This project is waiting for the admin to close it. Only comments can be added now.';
  end if;
  boss := public.manages_team(p.team_id);
  nxt := s.status;
  filed := s.date_filed;

  if _action = 'comment' then
    if cm is null then raise exception 'Write a comment first.'; end if;
  elsif _action = 'start' then
    if not is_doer or s.status <> 'not_started' then raise exception 'Only the doer can start this.'; end if;
    nxt := 'in_progress'; label := 'Started';
  elsif _action = 'submit' then
    if not is_doer or s.status not in ('not_started', 'in_progress') then raise exception 'Only the doer can send this for review.'; end if;
    if s.category = 'statutory' and nullif(trim(coalesce(_ack, '')), '') is null then raise exception 'Add the ack. no.'; end if;
    nxt := 'submitted'; label := 'Sent for review';
  elsif _action = 'not_applicable' then
    if s.status = 'closed' or not (boss or (is_doer and s.status in ('not_started', 'in_progress'))) then
      raise exception 'You cannot mark this not applicable.';
    end if;
    if cm is null then raise exception 'Add a comment saying why.'; end if;
    nxt := 'closed'; filed := 'NA'; label := 'Closed as not applicable';
  elsif _action = 'approve' then
    if not is_rev or s.status <> 'submitted' then raise exception 'Only the reviewer can close this.'; end if;
    nxt := 'closed'; label := 'Reviewed and closed';
  elsif _action = 'send_back' then
    if not is_rev or s.status <> 'submitted' then raise exception 'Only the reviewer can send this back.'; end if;
    if cm is null then raise exception 'Add a comment saying what to change.'; end if;
    nxt := 'in_progress'; label := 'Sent back to work in progress';
  elsif _action = 'reopen' then
    if not (is_rev or boss) or s.status <> 'closed' then raise exception 'You cannot reopen this.'; end if;
    nxt := 'in_progress'; label := 'Reopened';
    if filed = 'NA' then filed := null; end if;
  else
    raise exception 'Unknown action.';
  end if;

  if _action in ('start', 'submit') and is_doer then
    update public.subprojects
       set ack_no = coalesce(nullif(trim(_ack), ''), ack_no),
           date_filed = coalesce(nullif(trim(_filed), ''), date_filed)
     where id = _sub;
  elsif filed is distinct from s.date_filed then
    update public.subprojects set date_filed = filed where id = _sub;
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

create or replace function public.create_project(_name text, _client_group uuid, _team uuid, _close date, _renewal date, _fee_basis text, _fee_status text, _fee numeric)
  returns public.projects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
begin
  if not (r = 'admin' or public.manages_team(_team)) then
    raise exception 'Only the admin, or a senior or partner in the team, can create a project for it.';
  end if;
  if length(trim(coalesce(_name, ''))) = 0 then raise exception 'Add a project name.'; end if;
  if _close is null then raise exception 'Add a close date.'; end if;
  if _renewal is not null and _renewal < _close then raise exception 'The renewal date cannot be before the close date.'; end if;
  if not exists (select 1 from public.teams where id = _team) then raise exception 'Pick a team.'; end if;
  if not exists (select 1 from public.client_groups where id = _client_group) then raise exception 'Pick a group.'; end if;
  insert into public.projects (name, client_group_id, team_id, created_by, status, decided_by,
                               close_date, renewal_date, fee_basis, fee_status, fee)
  values (trim(_name), _client_group, _team, auth.uid(), 'active', auth.uid(),
          _close, _renewal, nullif(trim(_fee_basis), ''), nullif(trim(_fee_status), ''), _fee)
  returning * into p;
  perform public.log_event('project.create', 'Created project ' || p.code || ' ' || p.name, p.team_id, p.id, null, null, to_jsonb(p));
  -- Every project ends with billing and archiving.
  insert into public.subprojects (project_id, seq, code, name, category, due, approval, created_by, is_billing)
  values (p.id, 1, p.code || '-001', 'Billing and archive', 'non_statutory', _close, 'approved', auth.uid(), true);
  return p;
end $$;

create or replace function public.import_subprojects(_rows jsonb) returns integer
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  row jsonb;
  p public.projects;
  n int;
  added int := 0;
  nm text;
  dd date;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can import subprojects.'; end if;
  if jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) = 0 then raise exception 'There are no rows to import.'; end if;
  if jsonb_array_length(_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time.'; end if;
  for row in select * from jsonb_array_elements(_rows) loop
    select * into p from public.projects where code = (row->>'code')::int for update;
    if p.id is null or (r = 'partner' and not public.in_team(p.team_id)) then raise exception 'No project with code %.', row->>'code'; end if;
    if p.status <> 'active' then raise exception 'Project % is not active.', p.code; end if;
    nm := trim(coalesce(row->>'name', ''));
    if nm = '' then raise exception 'A row for project % has no subproject name.', p.code; end if;
    dd := (row->>'due')::date;
    if dd is null then raise exception 'Subproject "%" has no due date.', nm; end if;
    n := public.next_sub_seq(p.id);
    insert into public.subprojects (project_id, seq, code, name, category, due, approval, created_by)
    values (p.id, n, p.code || '-' || n, nm, 'statutory', dd, 'approved', auth.uid());
    added := added + 1;
  end loop;
  perform public.log_event('subproject.import', 'Imported ' || added || ' subprojects from Excel', null, null, null, null, null);
  return added;
end $$;

create or replace function public.decide_close(_project uuid, _close boolean, _note text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  note text := nullif(trim(coalesce(_note, '')), '');
begin
  select * into p from public.projects where id = _project for update;
  if not (r = 'admin' or (r = 'partner' and p.id is not null and public.in_team(p.team_id))) then
    raise exception 'Only the admin, or a partner in the project''s team, can close a project.';
  end if;
  if p.id is null then raise exception 'Project not found.'; end if;
  if p.close_requested_at is null or p.status <> 'active' then raise exception 'This project is not waiting to close.'; end if;
  if _close then
    if exists (select 1 from public.subprojects where project_id = p.id and approval <> 'rejected' and status <> 'closed') then
      raise exception 'Some of this project''s work is open again. Send it back to the team instead.';
    end if;
    update public.projects set status = 'closed', closed_at = now(), decided_by = auth.uid() where id = p.id;
    perform public.log_event('project.close', 'Closed project ' || p.code || ' ' || p.name, p.team_id, p.id, null, null, null);
  else
    if note is null then raise exception 'Add a note to say what needs fixing.'; end if;
    update public.projects set close_requested_at = null, close_requested_by = null, close_note = note where id = p.id;
    update public.subprojects set status = 'in_progress', date_filed = nullif(date_filed, 'NA'), updated_at = now()
     where project_id = p.id and is_billing;
    perform public.log_event('project.close_send_back', 'Sent ' || p.code || ' ' || p.name || ' back: ' || note,
      p.team_id, p.id, null, null, null);
  end if;
end $$;

-- Anyone in the project's team sends a finished project to the admin (the admin only receives).
create or replace function public.request_close(_project uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  open_left int;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null then raise exception 'Project not found.'; end if;
  if not coalesce(r <> 'admin' and public.in_team(p.team_id), false) then
    raise exception 'Only someone in the project''s team can send it to close.';
  end if;
  if p.status <> 'active' then raise exception 'Only an active project can be sent to close.'; end if;
  if p.close_requested_at is not null then raise exception 'This project is already waiting for the admin.'; end if;
  select count(*) into open_left from public.subprojects
   where project_id = p.id and approval <> 'rejected' and status <> 'closed';
  if open_left > 0 then
    raise exception 'All subprojects must be reviewed and closed first (% still open).', open_left;
  end if;
  update public.projects set close_requested_at = now(), close_requested_by = auth.uid(), close_note = null where id = p.id;
  perform public.log_event('project.close_request', 'Sent ' || p.code || ' ' || p.name || ' to the admin to close',
    p.team_id, p.id, null, null, null);
end $$;

alter policy "proof: upload if you work on it" on storage.objects
  with check (bucket_id = 'proof' and exists (
    select 1 from public.subprojects s join public.projects p on p.id = s.project_id
    where (s.id)::text = (storage.foldername(objects.name))[1]
      and (auth.uid() = s.doer_id or auth.uid() = s.reviewer_id or public.manages_team(p.team_id))));

-- 8. The pickers: each team's people with their level, so the doer and reviewer lists can follow the rules.
drop function public.team_people(uuid[]);
create function public.team_people(_teams uuid[])
  returns table (team_id uuid, id uuid, full_name text, role public.user_role)
  language sql stable security definer set search_path = '' as $$
  select m.team_id, pr.id, pr.full_name, pr.role
  from public.team_members m
  join public.profiles pr on pr.id = m.user_id
  where m.team_id = any(_teams)
    and pr.active and pr.left_at is null and pr.role in ('partner', 'senior', 'member')
    and (public.is_firmwide() or public.in_team(m.team_id)
         or exists (select 1 from public.subprojects s join public.projects pj on pj.id = s.project_id
                    where pj.team_id = m.team_id and pj.status = 'active' and s.status <> 'closed'
                      and auth.uid() in (s.doer_id, s.reviewer_id)))
  order by pr.full_name
$$;
revoke all on function public.team_people(uuid[]) from public, anon;
grant execute on function public.team_people(uuid[]) to authenticated;

-- 9. People & teams (admin only).
drop function public.save_team(uuid, text, uuid, uuid[]);
create function public.save_team(_team uuid, _name text, _members uuid[]) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  t uuid := _team;
  keep uuid[];
  bad text;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages teams.'; end if;
  if trim(coalesce(_name, '')) = '' then raise exception 'Give the team a name.'; end if;
  -- Refuse, rather than quietly drop, anyone who cannot be in a team (an admin, or someone who has left).
  select string_agg(full_name, ', ') into bad from public.profiles
  where id = any (coalesce(_members, '{}')) and (role is null or role = 'admin' or left_at is not null);
  if bad is not null then raise exception '% cannot be put in a team (admins are in every team; people who have left are in none).', bad; end if;
  if t is null then
    insert into public.teams (name) values (trim(_name)) returning id into t;
  else
    perform 1 from public.teams where id = t for update;
    if not found then raise exception 'This team no longer exists.'; end if;
    update public.teams set name = trim(_name) where id = t;
  end if;
  select coalesce(array_agg(id), '{}') into keep from public.profiles
  where id = any (coalesce(_members, '{}')) and role in ('partner', 'senior', 'member') and left_at is null;
  delete from public.team_members where team_id = t and not (user_id = any (keep));
  insert into public.team_members (team_id, user_id) select t, unnest(keep) on conflict do nothing;
  perform public.log_event('team.save', 'Saved team ' || trim(_name) || ' (' || coalesce(array_length(keep, 1), 0) || ' people)', t, null, null);
  return t;
end $$;
revoke all on function public.save_team(uuid, text, uuid[]) from public, anon;
grant execute on function public.save_team(uuid, text, uuid[]) to authenticated;

-- Put someone in a team, or take them out (the Team cell on the People tab). Anyone can be in several teams.
drop function public.set_member_team(uuid, uuid);
create function public.set_in_team(_user uuid, _team uuid, _in boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare p public.profiles; tn text;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages teams.'; end if;
  select * into p from public.profiles where id = _user for update;
  if p.id is null then raise exception 'Person not found.'; end if;
  select name into tn from public.teams where id = _team;
  if tn is null then raise exception 'This team no longer exists.'; end if;
  if _in then
    if p.role is null or p.role = 'admin' then raise exception '% is in every team already, or has no level.', p.full_name; end if;
    if exists (select 1 from public.team_members where team_id = _team and user_id = _user) then return; end if;
    insert into public.team_members (team_id, user_id) values (_team, _user);
    perform public.log_event('team.member', 'Put ' || p.full_name || ' in ' || tn, _team, null, null);
  else
    delete from public.team_members where team_id = _team and user_id = _user;
    if not found then return; end if;
    perform public.log_event('team.member', 'Took ' || p.full_name || ' out of ' || tn, _team, null, null);
  end if;
end $$;
revoke all on function public.set_in_team(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_in_team(uuid, uuid, boolean) to authenticated;

create or replace function public.set_user_level(_user uuid, _role public.user_role, _active boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare old public.profiles; n int;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _user = auth.uid() and (_role is distinct from 'admin' or not _active) then
    raise exception 'You cannot remove your own admin access.';
  end if;
  select * into old from public.profiles where id = _user for update;
  if old.left_at is not null then raise exception '% has left. Bring them back first.', old.full_name; end if;
  if (not _active or _role = 'admin' or _role is null) and old.active and old.role is distinct from 'admin' then
    select count(*) into n from public.subprojects s join public.projects pj on pj.id = s.project_id
     where pj.status = 'active' and s.status <> 'closed' and _user in (s.doer_id, s.reviewer_id);
    if n > 0 then
      raise exception '% still has % open subproject%. Give them to someone else first, or use Move to Left.',
        old.full_name, n, case when n = 1 then '' else 's' end;
    end if;
  end if;
  -- The new level must still fit the work they hold: a doer is a team member or senior, a reviewer a senior or partner.
  if _role is distinct from old.role and _role in ('member', 'partner') then
    select count(*) into n from public.subprojects s join public.projects pj on pj.id = s.project_id
     where pj.status = 'active' and s.status <> 'closed'
       and ((_role = 'member' and s.reviewer_id = _user) or (_role = 'partner' and s.doer_id = _user));
    if n > 0 then
      raise exception '% % % open subproject%. A % cannot be the %; give them to someone else first.',
        old.full_name, case when _role = 'member' then 'reviews' else 'does' end, n, case when n = 1 then '' else 's' end,
        case when _role = 'member' then 'team member' else 'partner' end, case when _role = 'member' then 'reviewer' else 'doer' end;
    end if;
  end if;
  if _role = 'admin' then delete from public.team_members where user_id = _user; end if;
  update public.profiles set role = _role, active = _active where id = _user;
  perform public.log_event('user.level', 'Set ' || old.full_name || ' to ' || coalesce(_role::text, 'no access')
    || case when _active then '' else ' (switched off)' end, null, null, null,
    jsonb_build_object('role', old.role, 'active', old.active), jsonb_build_object('role', _role, 'active', _active));
end $$;

-- Leaving: every open subproject goes to someone in that project's team who may hold that position.
-- Teams have no manager, so there is nothing else to hand over.
drop function public.hand_over_and_leave(uuid, date, jsonb, jsonb);
create function public.hand_over_and_leave(_user uuid, _last_day date, _items jsonb) returns integer
  language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  s public.subprojects;
  dest uuid;
  ends timestamptz := ((_last_day + 1)::timestamp at time zone 'Asia/Kolkata');
  moved int := 0;
  who text;
  pos text;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _user = auth.uid() then raise exception 'You cannot move yourself to Left.'; end if;
  select * into p from public.profiles where id = _user for update;
  if p.id is null then raise exception 'Person not found.'; end if;
  if p.left_at is not null then raise exception '% has already left.', p.full_name; end if;
  if _last_day is null then raise exception 'Pick the last working day.'; end if;
  if _last_day < (now() at time zone 'Asia/Kolkata')::date - 31 then raise exception 'The last working day is more than a month ago.'; end if;

  for s in select * from public.subprojects
           where status <> 'closed' and _user in (doer_id, reviewer_id) for update loop
    select (i ->> 'to')::uuid into dest from jsonb_array_elements(coalesce(_items, '[]')) i where (i ->> 'sub')::uuid = s.id;
    if dest is null then raise exception 'Pick who takes % %.', s.code, s.name; end if;
    if dest = _user then raise exception '% % must go to someone else.', s.code, s.name; end if;
    pos := case when s.doer_id = _user then 'doer' else 'reviewer' end;
    if (pos = 'doer' and dest = s.reviewer_id) or (pos = 'reviewer' and dest = s.doer_id) then
      select full_name into who from public.profiles where id = dest;
      raise exception '% would be both doer and reviewer of % %. Pick someone else.', who, s.code, s.name;
    end if;
    perform public.check_pick((select team_id from public.projects where id = s.project_id), dest, pos);
    select full_name into who from public.profiles where id = dest;
    if pos = 'doer' then
      update public.subprojects set doer_id = dest, updated_at = now() where id = s.id;
    else
      update public.subprojects set reviewer_id = dest, updated_at = now() where id = s.id;
    end if;
    perform public.log_event('subproject.handover',
      'Handed over ' || s.code || ' ' || s.name || ' (' || pos || ') from ' || p.full_name || ' to ' || who,
      (select team_id from public.projects where id = s.project_id), s.project_id, s.id,
      jsonb_build_object(pos, _user), jsonb_build_object(pos, dest));
    moved := moved + 1;
  end loop;

  delete from public.team_members where user_id = _user;
  update public.profiles set left_at = ends, last_day = _last_day, active = (ends > now()) where id = _user;
  perform public.log_event('user.left', 'Moved ' || p.full_name || ' to Left, last working day ' || to_char(_last_day, 'DD Mon YYYY')
    || ' (' || moved || ' subprojects handed over)', null, null, null,
    jsonb_build_object('active', p.active), jsonb_build_object('left', true, 'last_day', _last_day));
  return moved;
end $$;
revoke all on function public.hand_over_and_leave(uuid, date, jsonb) from public, anon;
grant execute on function public.hand_over_and_leave(uuid, date, jsonb) to authenticated;

-- check_assignable was only used by the rules replaced above (check_pick checks the same and more).
drop function public.check_assignable(uuid);

notify pgrst, 'reload schema';
