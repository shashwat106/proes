-- Anyone in a project's team (members too), its manager or a partner can send it to the admin to close,
-- once every subproject is reviewed and closed (the firm's decision, 2026-12-17). The admin or a partner
-- still decides; the admin is not in a team and only receives.
create or replace function public.request_close(_project uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  open_left int;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null then raise exception 'Project not found.'; end if;
  if not coalesce(r = 'partner' or public.manages_team(p.team_id) or (r in ('manager', 'member') and public.in_team(p.team_id)), false) then
    raise exception 'Only someone in the project''s team or a partner can send it to close.';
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
