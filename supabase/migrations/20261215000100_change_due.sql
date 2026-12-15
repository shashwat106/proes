-- Change a subproject's due date. Same people as for changing doer and reviewer:
-- a partner, the team's manager, or the subproject's own doer or reviewer. Logged with old and new date.
create function public.change_due(_sub uuid, _due date) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  s public.subprojects;
  p public.projects;
begin
  select * into s from public.subprojects where id = _sub for update;
  if s.id is null then raise exception 'Subproject not found.'; end if;
  select * into p from public.projects where id = s.project_id;
  if not (r = 'partner' or public.manages_team(p.team_id) or auth.uid() in (s.doer_id, s.reviewer_id)) then
    raise exception 'You cannot change the due date of this.';
  end if;
  if s.status in ('closed', 'not_applicable') then raise exception 'Closed work cannot get a new due date.'; end if;
  if _due is null then raise exception 'Pick a due date.'; end if;
  if _due = s.due then return; end if;
  update public.subprojects set due = _due, updated_at = now() where id = _sub;
  perform public.log_event('subproject.due',
    'Changed ' || s.code || ' ' || s.name || ': due ' || to_char(s.due, 'DD-MM-YYYY') || ' → ' || to_char(_due, 'DD-MM-YYYY'),
    p.team_id, p.id, s.id, jsonb_build_object('due', s.due), jsonb_build_object('due', _due));
end $$;
revoke all on function public.change_due(uuid, date) from public, anon;
grant execute on function public.change_due(uuid, date) to authenticated;
