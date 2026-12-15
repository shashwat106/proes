-- Admin project screens (see INSTRUCTIONS.md, "Projects and closing", "Importing", "Client groups").
--
--  * Client groups get a client category; the admin (or a partner) creates them. The group number is the
--    existing automatic code.
--  * Projects carry a close date, renewal date and fee. The admin, a partner or the team's manager creates
--    one; it always starts with a "Billing and archive" subproject due on the close date.
--  * Subprojects made by the system (Billing and archive, Excel import) start with no doer or reviewer.
--    Everyone in the project's team can see them and set doer and reviewer (Select all).
--  * Closing: when every subproject is reviewed and closed, the team's manager (or a partner) sends the
--    project to the admin. The admin closes it, or sends it back with a note.

-- ---------------------------------------------------------------- columns
alter table public.client_groups add column category text not null default 'Private limited company'
  check (length(trim(category)) > 0);
alter table public.client_groups add column created_by uuid references public.profiles (id);

alter table public.projects add column close_date date;
alter table public.projects add column renewal_date date;
alter table public.projects add column fee_basis text;
alter table public.projects add column fee_status text;
alter table public.projects add column fee numeric(14, 2) check (fee is null or fee >= 0);
alter table public.projects add column close_requested_at timestamptz;
alter table public.projects add column close_requested_by uuid references public.profiles (id);
alter table public.projects add column close_note text;
alter table public.projects add column closed_at timestamptz;

alter table public.subprojects alter column doer_id drop not null;
alter table public.subprojects alter column reviewer_id drop not null;
alter table public.subprojects add column is_billing boolean not null default false;

-- ---------------------------------------------------------------- who sees what
-- Work nobody has been given yet is visible to the whole team, so they can pick it up.
create or replace function public.can_see_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.is_firmwide()
      or (public.my_role() is not null and (s.doer_id = auth.uid() or s.reviewer_id = auth.uid()))
      or exists (select 1 from public.projects p where p.id = s.project_id
                 and (public.manages_team(p.team_id)
                      or ((s.doer_id is null or s.reviewer_id is null) and public.in_team(p.team_id))))
$$;

create or replace function public.person_name(u uuid) returns text
  language sql stable security definer set search_path = '' as $$
  select coalesce((select full_name from public.profiles where id = u), 'nobody')
$$;

-- ---------------------------------------------------------------- client groups
create function public.create_group(_name text, _category text) returns public.client_groups
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  g public.client_groups;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can create a client group.'; end if;
  if length(trim(coalesce(_name, ''))) = 0 then raise exception 'Give the group a name.'; end if;
  if length(trim(coalesce(_category, ''))) = 0 then raise exception 'Pick a client category.'; end if;
  if exists (select 1 from public.client_groups where lower(name) = lower(trim(_name))) then
    raise exception 'A group with this name already exists.';
  end if;
  insert into public.client_groups (name, category, created_by) values (trim(_name), trim(_category), auth.uid())
  returning * into g;
  perform public.log_event('group.create', 'Created group ' || g.code || ' ' || g.name || ' (' || g.category || ')',
    null, null, null, null, to_jsonb(g));
  return g;
end $$;

-- ---------------------------------------------------------------- projects
drop function if exists public.create_project(text, uuid, uuid);

create function public.create_project(_name text, _client_group uuid, _team uuid, _close date, _renewal date,
                                      _fee_basis text, _fee_status text, _fee numeric) returns public.projects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
begin
  if not (r in ('admin', 'partner') or public.manages_team(_team)) then
    raise exception 'Only the admin, a partner or the team''s manager can create a project.';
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

-- Excel import: rows of {code, name, due}. One transaction: every row is added or none is.
create function public.import_subprojects(_rows jsonb) returns int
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
    if p.id is null then raise exception 'No project with code %.', row->>'code'; end if;
    if p.status <> 'active' then raise exception 'Project % is not active.', p.code; end if;
    nm := trim(coalesce(row->>'name', ''));
    if nm = '' then raise exception 'A row for project % has no subproject name.', p.code; end if;
    dd := (row->>'due')::date;
    if dd is null then raise exception 'Subproject "%" has no due date.', nm; end if;
    select coalesce(max(seq), 0) + 1 into n from public.subprojects where project_id = p.id;
    if n > 999 then raise exception 'Project % has reached 999 subprojects.', p.code; end if;
    insert into public.subprojects (project_id, seq, code, name, category, due, approval, created_by)
    values (p.id, n, p.code || '-' || lpad(n::text, 3, '0'), nm, 'statutory', dd, 'approved', auth.uid());
    added := added + 1;
  end loop;
  perform public.log_event('subproject.import', 'Imported ' || added || ' subprojects from Excel', null, null, null, null, null);
  return added;
end $$;

-- ---------------------------------------------------------------- doer and reviewer for unassigned work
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
  if not (r = 'partner' or public.manages_team(p.team_id) or auth.uid() in (s.doer_id, s.reviewer_id)
          or ((s.doer_id is null or s.reviewer_id is null) and public.in_team(p.team_id))) then
    raise exception 'You cannot change who works on this.';
  end if;
  if s.status in ('closed', 'not_applicable') then raise exception 'Closed work cannot be reassigned.'; end if;
  d := coalesce(_doer, s.doer_id); v := coalesce(_reviewer, s.reviewer_id);
  if d = v then raise exception 'The doer and reviewer must be different people.'; end if;
  if d is not distinct from s.doer_id and v is not distinct from s.reviewer_id then return; end if;
  if d is distinct from s.doer_id then perform public.check_assignable(d); perform public.check_member_pick(p.team_id, d); end if;
  if v is distinct from s.reviewer_id then perform public.check_assignable(v); perform public.check_member_pick(p.team_id, v); end if;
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

-- ---------------------------------------------------------------- closing a project
create function public.request_close(_project uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  open_left int;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null then raise exception 'Project not found.'; end if;
  if not (r = 'partner' or public.manages_team(p.team_id)) then
    raise exception 'Only the team''s manager or a partner can send a project to close.';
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

create function public.decide_close(_project uuid, _close boolean, _note text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  note text := nullif(trim(coalesce(_note, '')), '');
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can close a project.'; end if;
  select * into p from public.projects where id = _project for update;
  if p.id is null then raise exception 'Project not found.'; end if;
  if p.close_requested_at is null or p.status <> 'active' then raise exception 'This project is not waiting to close.'; end if;
  if _close then
    update public.projects set status = 'closed', closed_at = now(), decided_by = auth.uid() where id = p.id;
    perform public.log_event('project.close', 'Closed project ' || p.code || ' ' || p.name, p.team_id, p.id, null, null, null);
  else
    if note is null then raise exception 'Add a note to say what needs fixing.'; end if;
    update public.projects set close_requested_at = null, close_requested_by = null, close_note = note where id = p.id;
    update public.subprojects set status = 'in_progress', updated_at = now() where project_id = p.id and is_billing;
    perform public.log_event('project.close_send_back', 'Sent ' || p.code || ' ' || p.name || ' back: ' || note,
      p.team_id, p.id, null, null, null);
  end if;
end $$;

-- ---------------------------------------------------------------- grants
revoke execute on function public.create_group(text, text) from public, anon;
grant execute on function public.create_group(text, text) to authenticated;
revoke execute on function public.create_project(text, uuid, uuid, date, date, text, text, numeric) from public, anon;
grant execute on function public.create_project(text, uuid, uuid, date, date, text, text, numeric) to authenticated;
revoke execute on function public.import_subprojects(jsonb) from public, anon;
grant execute on function public.import_subprojects(jsonb) to authenticated;
revoke execute on function public.request_close(uuid) from public, anon;
grant execute on function public.request_close(uuid) to authenticated;
revoke execute on function public.decide_close(uuid, boolean, text) from public, anon;
grant execute on function public.decide_close(uuid, boolean, text) to authenticated;
