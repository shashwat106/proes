-- No approvals anywhere: a project made by a manager or partner is active at once,
-- and a subproject added by anyone in the team is live at once.
-- The reviewer's own step (approve or send back a submitted filing) is unchanged.

update public.projects set status = 'active' where status = 'pending';
update public.subprojects set approval = 'approved' where approval = 'pending';

drop function if exists public.decide_project(uuid, boolean, text);
drop function if exists public.decide_subproject(uuid, boolean);

create or replace function public.create_project(_name text, _client_group uuid, _team uuid) returns public.projects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
begin
  if not (r = 'partner' or public.manages_team(_team)) then
    raise exception 'Only the team''s manager or a partner can create a project.';
  end if;
  insert into public.projects (name, client_group_id, team_id, created_by, status, decided_by)
  values (trim(_name), _client_group, _team, auth.uid(), 'active', auth.uid())
  returning * into p;
  perform public.log_event('project.create', 'Created project ' || p.code || ' ' || p.name, p.team_id, p.id, null, null, to_jsonb(p));
  return p;
end $$;

create or replace function public.create_subproject(_project uuid, _name text, _category public.sub_category, _due date,
                                                    _doer uuid, _reviewer uuid) returns public.subprojects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  s public.subprojects;
  n int;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null or p.status <> 'active' then raise exception 'Subprojects can only be added to an active project.'; end if;
  if not (r = 'partner' or public.manages_team(p.team_id) or (r = 'member' and public.in_team(p.team_id))) then
    raise exception 'You cannot add subprojects to this project.';
  end if;
  if _doer = _reviewer then raise exception 'The doer and reviewer must be different people.'; end if;
  perform public.check_assignable(_doer);
  perform public.check_assignable(_reviewer);
  perform public.check_member_pick(p.team_id, _doer);
  perform public.check_member_pick(p.team_id, _reviewer);
  select coalesce(max(seq), 0) + 1 into n from public.subprojects where project_id = p.id;
  if n > 999 then raise exception 'This project has reached 999 subprojects.'; end if;
  insert into public.subprojects (project_id, seq, code, name, category, due, doer_id, reviewer_id, approval, created_by)
  values (p.id, n, p.code || '-' || lpad(n::text, 3, '0'), trim(_name), _category, _due, _doer, _reviewer, 'approved', auth.uid())
  returning * into s;
  perform public.log_event('subproject.create',
    'Added ' || s.code || ' ' || s.name || ' (doer ' || public.person_name(_doer) || ', reviewer ' || public.person_name(_reviewer) || ')',
    p.team_id, p.id, s.id, null, to_jsonb(s));
  return s;
end $$;
