-- 1. Archive: a project closed before closing times were recorded uses its close date, read in the firm's
--    time (India), not the database's UTC, so the app and the database agree on the exact day.
create or replace function public.is_archived(p public.projects) returns boolean
  language sql stable set search_path = '' as $$
  select p.status = 'closed'
     and coalesce(p.closed_at, (p.close_date::timestamp at time zone 'Asia/Kolkata')) < now() - interval '1 year'
$$;

-- 2. Subproject actions (review 2026-12-17):
--    * Work with no doer or reviewer yet (Billing and archive, imported rows) could be submitted, closed,
--      marked not applicable or reopened by anyone in the team: comparing an empty doer gave "unknown",
--      which slipped past every check. Empty now means "not you".
--    * Nothing can be done to work in a closed project, and only comments while it waits for the admin.
--    * The doer marks Not applicable only before sending for review (a submitted row is the reviewer's).
CREATE OR REPLACE FUNCTION public.act_on_subproject(_sub uuid, _action text, _ack text DEFAULT NULL::text, _filed text DEFAULT NULL::text, _comment text DEFAULT NULL::text)
 RETURNS subprojects
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  boss := r = 'partner' or public.manages_team(p.team_id);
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
end $function$;

-- 3. Add subproject: a manager-level person who is also a member of another team can add work there,
--    as they can already edit it (can_edit_subproject); a project waiting to close takes no new work.
CREATE OR REPLACE FUNCTION public.create_subproject(_project uuid, _name text, _category sub_category, _due date, _doer uuid, _reviewer uuid)
 RETURNS subprojects
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not (r in ('admin', 'partner') or public.manages_team(p.team_id) or (r in ('member', 'manager') and public.in_team(p.team_id))) then
    raise exception 'You cannot add subprojects to this project.';
  end if;
  if _doer = _reviewer then raise exception 'The doer and reviewer must be different people.'; end if;
  perform public.check_assignable(_doer);
  perform public.check_assignable(_reviewer);
  perform public.check_member_pick(p.team_id, _doer);
  perform public.check_member_pick(p.team_id, _reviewer);
  n := public.next_sub_seq(p.id);
  insert into public.subprojects (project_id, seq, code, name, category, due, doer_id, reviewer_id, approval, created_by)
  values (p.id, n, p.code || '-' || n, trim(_name), _category, _due, _doer, _reviewer, 'approved', auth.uid())
  returning * into s;
  perform public.log_event('subproject.create',
    'Added ' || s.code || ' ' || s.name || ' (doer ' || public.person_name(_doer) || ', reviewer ' || public.person_name(_reviewer) || ')',
    p.team_id, p.id, s.id, null, to_jsonb(s));
  return s;
end $function$;

-- 4. Close: the admin cannot close a project while any of its work is open again; sending back a project whose
--    Billing and archive was closed as not applicable clears the "NA" filing date too.
CREATE OR REPLACE FUNCTION public.decide_close(_project uuid, _close boolean, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

-- 5. Pickers: a team member who is doer or reviewer of open work in another team (moved teams, or given it by a
--    partner) gets that team's people too, matching what reassign accepts, instead of an empty list.
CREATE OR REPLACE FUNCTION public.team_people(_teams uuid[])
 RETURNS TABLE(team_id uuid, id uuid, full_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select t.id, pr.id, pr.full_name
  from public.teams t
  join public.profiles pr
    on pr.id = t.manager_id or pr.role = 'partner'
    or pr.id in (select m.user_id from public.team_members m where m.team_id = t.id)
  where t.id = any(_teams)
    and pr.active and pr.left_at is null and pr.role in ('partner', 'manager', 'member')
    and (public.is_firmwide() or public.manages_team(t.id) or public.in_team(t.id)
         or exists (select 1 from public.subprojects s join public.projects pj on pj.id = s.project_id
                    where pj.team_id = t.id and pj.status = 'active' and s.status <> 'closed'
                      and auth.uid() in (s.doer_id, s.reviewer_id)))
  order by pr.full_name
$function$;

-- 6. Switching off someone's access, or making them admin, while work still sits with them left it stuck
--    (nobody could pick them, a submitted item waited forever for its reviewer). Refused now, with the count.
--    A team's manager cannot be switched off either: pick a new manager first.
CREATE OR REPLACE FUNCTION public.set_user_level(_user uuid, _role user_role, _active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old public.profiles; led text; n int;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _user = auth.uid() and (_role is distinct from 'admin' or not _active) then
    raise exception 'You cannot remove your own admin access.';
  end if;
  select * into old from public.profiles where id = _user for update;
  if old.left_at is not null then raise exception '% has left. Bring them back first.', old.full_name; end if;
  if _role in ('member', 'admin') then
    select string_agg(name, ', ' order by name) into led from public.teams where manager_id = _user;
    if led is not null then raise exception '% manages %. Pick a new manager there first.', old.full_name, led; end if;
  end if;
  if (not _active or _role = 'admin' or _role is null) and old.active and old.role is distinct from 'admin' then
    select count(*) into n from public.subprojects s join public.projects pj on pj.id = s.project_id
     where pj.status = 'active' and s.status <> 'closed' and _user in (s.doer_id, s.reviewer_id);
    if n > 0 then
      raise exception '% still has % open subproject%. Give them to someone else first, or use Move to Left.',
        old.full_name, n, case when n = 1 then '' else 's' end;
    end if;
  end if;
  if not _active and old.active then
    select string_agg(name, ', ' order by name) into led from public.teams where manager_id = _user;
    if led is not null then raise exception '% manages %. Pick a new manager there first.', old.full_name, led; end if;
  end if;
  if _role = 'member' then
    select count(*) into n from public.team_members where user_id = _user;
    if n > 1 then raise exception '% is in % teams. A team member can be in one; take them out of the others first.', old.full_name, n; end if;
  end if;
  if _role in ('partner', 'admin') then delete from public.team_members where user_id = _user; end if;
  update public.profiles set role = _role, active = _active where id = _user;
  perform public.log_event('user.level', 'Set ' || old.full_name || ' to ' || coalesce(_role::text, 'no access')
    || case when _active then '' else ' (switched off)' end, null, null, null,
    jsonb_build_object('role', old.role, 'active', old.active), jsonb_build_object('role', _role, 'active', _active));
end $function$;

-- 7. Bulk changes name the subproject that stopped them.
CREATE OR REPLACE FUNCTION public.reassign_subproject(_sub uuid, _doer uuid, _reviewer uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;

-- 8. Closed and waiting projects stay as they are, whichever function is used: no subproject, comment or file
--    changes in a closed project; while it waits for the admin, only comments. (Archived ones were already locked.)
--    decide_close's send-back clears the wait before it reopens Billing and archive, so it passes.
create or replace function public.guard_closed() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare pid uuid; pst public.project_status; waiting boolean;
begin
  if auth.uid() is null then return coalesce(new, old); end if;  -- setup and maintenance, not app users
  if tg_table_name = 'subprojects' then pid := coalesce(new.project_id, old.project_id);
  else select s.project_id into pid from public.subprojects s where s.id = coalesce(new.subproject_id, old.subproject_id);
  end if;
  select status, close_requested_at is not null into pst, waiting from public.projects where id = pid;
  if pst = 'closed' then raise exception 'This project is closed. Its work can no longer be changed.'; end if;
  if waiting and tg_table_name <> 'comments' then
    raise exception 'This project is waiting for the admin to close it. Only comments can be added now.';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.guard_closed() from public, anon, authenticated;
create trigger subprojects_closed before insert or update or delete on public.subprojects
  for each row execute function public.guard_closed();
create trigger comments_closed before insert or update or delete on public.comments
  for each row execute function public.guard_closed();
create trigger attachments_closed before insert or update or delete on public.attachments
  for each row execute function public.guard_closed();

-- 9. The activity log hides archived projects from managers and team members, like everything else under them.
drop policy "log: firm-wide, my teams as manager or member" on public.activity_log;
create policy "log: firm-wide, my teams as manager or member" on public.activity_log for select
  using (public.is_firmwide() or (team_id is not null and (public.manages_team(team_id) or public.in_team(team_id))
         and (project_id is null or not exists (select 1 from public.projects p where p.id = project_id and public.is_archived(p)))));
