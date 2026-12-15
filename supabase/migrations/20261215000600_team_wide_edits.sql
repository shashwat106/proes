-- Team-wide work (decided 2026-12-15, see docs/design/DECISIONS.md):
-- * everyone in a team sees all of the team's subprojects, not only their own;
-- * anyone in the team (and partners and the team's manager) can change any open subproject's
--   name, due date, doer and reviewer, on anyone's behalf. Every change is logged with who made it.
-- Status actions (submit, review, send back, not applicable, reopen) stay with the doer, reviewer and bosses.
-- The admin stays view only for client work.

-- ---------------------------------------------------------------- who sees what
create or replace function public.can_see_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.is_firmwide()
      or (public.my_role() is not null and (s.doer_id = auth.uid() or s.reviewer_id = auth.uid()))
      or exists (select 1 from public.projects p where p.id = s.project_id
                 and (public.manages_team(p.team_id) or public.in_team(p.team_id)))
$$;

-- ---------------------------------------------------------------- who may edit name, due date, doer and reviewer
create function public.can_edit_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.my_role() in ('partner', 'manager', 'member') and (
       public.my_role() = 'partner'
    or auth.uid() in (s.doer_id, s.reviewer_id)
    or exists (select 1 from public.projects p where p.id = s.project_id
               and (public.manages_team(p.team_id) or public.in_team(p.team_id))))
$$;
revoke execute on function public.can_edit_subproject(public.subprojects) from public, anon, authenticated;

-- ---------------------------------------------------------------- doer and reviewer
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

-- ---------------------------------------------------------------- due date
create or replace function public.change_due(_sub uuid, _due date) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  s public.subprojects;
  p public.projects;
begin
  select * into s from public.subprojects where id = _sub for update;
  if s.id is null then raise exception 'Subproject not found.'; end if;
  select * into p from public.projects where id = s.project_id;
  if not public.can_edit_subproject(s) then raise exception 'You cannot change the due date of this.'; end if;
  if s.status in ('closed', 'not_applicable') then raise exception 'Closed work cannot get a new due date.'; end if;
  if _due is null then raise exception 'Pick a due date.'; end if;
  if _due = s.due then return; end if;
  update public.subprojects set due = _due, updated_at = now() where id = _sub;
  perform public.log_event('subproject.due',
    'Changed ' || s.code || ' ' || s.name || ': due ' || to_char(s.due, 'DD-MM-YYYY') || ' → ' || to_char(_due, 'DD-MM-YYYY'),
    p.team_id, p.id, s.id, jsonb_build_object('due', s.due), jsonb_build_object('due', _due));
end $$;

-- Several at once, all or nothing (the bulk bar).
create function public.change_due_many(_subs uuid[], _due date) returns void
  language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  foreach s in array _subs loop
    perform public.change_due(s, _due);
  end loop;
end $$;
revoke execute on function public.change_due_many(uuid[], date) from public, anon;
grant execute on function public.change_due_many(uuid[], date) to authenticated;

-- ---------------------------------------------------------------- name
create function public.rename_subproject(_sub uuid, _name text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  s public.subprojects;
  p public.projects;
  n text := trim(coalesce(_name, ''));
begin
  select * into s from public.subprojects where id = _sub for update;
  if s.id is null then raise exception 'Subproject not found.'; end if;
  select * into p from public.projects where id = s.project_id;
  if not public.can_edit_subproject(s) then raise exception 'You cannot rename this.'; end if;
  if s.status in ('closed', 'not_applicable') then raise exception 'Closed work cannot be renamed.'; end if;
  if length(n) = 0 then raise exception 'Give the subproject a name.'; end if;
  if length(n) > 200 then raise exception 'Keep the name under 200 characters.'; end if;
  if n = s.name then return; end if;
  update public.subprojects set name = n, updated_at = now() where id = _sub;
  perform public.log_event('subproject.rename',
    'Renamed ' || s.code || ': ' || s.name || ' → ' || n,
    p.team_id, p.id, s.id, jsonb_build_object('name', s.name), jsonb_build_object('name', n));
end $$;
revoke execute on function public.rename_subproject(uuid, text) from public, anon;
grant execute on function public.rename_subproject(uuid, text) to authenticated;
