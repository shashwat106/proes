-- 2026-12-30, the user: "Project closure request must have acknowledgement number. Project can be sent for closure only
-- if the fee is at final status." The number is typed by whoever sends the project, and kept with it. A project already
-- waiting when this arrived stays waiting: the admin can still close it or send it back.
alter table public.projects add column close_ack_no text
  constraint projects_close_ack_no_check check (length(trim(close_ack_no)) between 1 and 100);

drop function public.request_close(uuid);
-- _ack has a default so that a page opened before this change gets the message below, not a technical error.
create function public.request_close(_project uuid, _ack text default null)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare
  r public.user_role := public.require_level();
  p public.projects;
  open_left int;
  ack text := nullif(trim(regexp_replace(coalesce(_ack, ''), '\s+', ' ', 'g')), '');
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
  if p.fee_status is distinct from 'Final' then
    raise exception 'The fee must be Final first. Change the fee status in Edit project.';
  end if;
  if ack is null then raise exception 'Enter the acknowledgement number.'; end if;
  if length(ack) > 100 then raise exception 'Keep the acknowledgement number under 100 letters.'; end if;
  update public.projects set close_requested_at = now(), close_requested_by = auth.uid(), close_note = null, close_ack_no = ack where id = p.id;
  perform public.log_event('project.close_request', 'Sent ' || p.code || ' ' || p.name || ' to the admin to close (ack. no. ' || ack || ')',
    p.team_id, p.id, null, null, null);
end $function$;
revoke execute on function public.request_close(uuid, text) from public, anon;
grant execute on function public.request_close(uuid, text) to authenticated;
