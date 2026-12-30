-- 2026-12-30, the user: "Project code closure right can be given only to admin." Until now a partner in the project's
-- team could also close it or send it back. The team (partners included) still sends a finished project to the admin.
create or replace function public.decide_close(_project uuid, _close boolean, _note text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare
  r public.user_role := public.require_level();
  p public.projects;
  note text := nullif(trim(coalesce(_note, '')), '');
begin
  if r <> 'admin' then raise exception 'Only the admin can close a project or send it back.'; end if;
  select * into p from public.projects where id = _project for update;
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
end $function$;
