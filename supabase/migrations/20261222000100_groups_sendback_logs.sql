-- Review of 20 Dec 2026, items P1-05, P1-05A, P1-14 and P1-19.
-- P1-05  Edit a client group (name and category; the number never changes), and deactivate / reactivate it.
--        A deactivated group is not offered when creating or importing a project, and no project can be created
--        for it or moved into it. A group with an active project (waiting to close counts) cannot be deactivated.
-- P1-05A Client categories are now Multinational Corporation, Start-up, Domestic Company, Individual and Internal.
--        New groups and edited groups must use one of them. Existing groups keep their old value (Not set,
--        Private limited company, ...) until someone edits them: an old legal form cannot be mapped safely.
-- P1-14  Sending work back needs a reason of at least 15 characters.
-- P1-19  Activity log buttons read the log through the existing row rules; no change is needed here for them,
--        only an index so a subproject's log is quick to find.
-- Who edits groups: the same people who create them, the admin or a partner. Every change is logged.

-- ---------------------------------------------------------------- P1-05 / P1-05A columns
alter table public.client_groups add column active boolean not null default true;
alter table public.client_groups add column deactivated_at timestamptz;
alter table public.client_groups alter column category drop default;

create or replace function public.group_category_ok(_category text) returns boolean
  language sql immutable set search_path = '' as $$
  select trim(coalesce(_category, '')) in ('Multinational Corporation', 'Start-up', 'Domestic Company', 'Individual', 'Internal')
$$;

-- ---------------------------------------------------------------- create, now with the new categories
create or replace function public.create_group(_name text, _category text) returns public.client_groups
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  g public.client_groups;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can create a client group.'; end if;
  if length(trim(coalesce(_name, ''))) = 0 then raise exception 'Give the group a name.'; end if;
  if length(trim(coalesce(_category, ''))) = 0 then raise exception 'Pick a client category.'; end if;
  if not public.group_category_ok(_category) then raise exception 'Client category "%" is not one of the choices.', _category; end if;
  if exists (select 1 from public.client_groups where lower(name) = lower(trim(_name))) then
    raise exception 'A group with this name already exists.';
  end if;
  insert into public.client_groups (name, category, created_by) values (trim(_name), trim(_category), auth.uid())
  returning * into g;
  perform public.log_event('group.create', 'Created group ' || g.code || ' ' || g.name || ' (' || g.category || ')',
    null, null, null, null, to_jsonb(g));
  return g;
end $$;

-- ---------------------------------------------------------------- edit
create or replace function public.edit_group(_group uuid, _name text, _category text) returns public.client_groups
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  o public.client_groups;
  g public.client_groups;
  what text;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can edit a client group.'; end if;
  select * into o from public.client_groups where id = _group for update;
  if o.id is null then raise exception 'Group not found.'; end if;
  if length(trim(coalesce(_name, ''))) = 0 then raise exception 'Give the group a name.'; end if;
  if length(trim(coalesce(_category, ''))) = 0 then raise exception 'Pick a client category.'; end if;
  if not public.group_category_ok(_category) then raise exception 'Client category "%" is not one of the choices.', _category; end if;
  if exists (select 1 from public.client_groups where lower(name) = lower(trim(_name)) and id <> o.id) then
    raise exception 'A group with this name already exists.';
  end if;
  update public.client_groups set name = trim(_name), category = trim(_category) where id = o.id returning * into g;
  what := nullif(concat_ws(', ',
    case when g.name <> o.name then 'name ' || o.name || ' → ' || g.name end,
    case when g.category <> o.category then 'category ' || o.category || ' → ' || g.category end), '');
  if what is not null then
    perform public.log_event('group.edit', 'Edited group ' || g.code || ' ' || g.name || ': ' || what, null, null, null,
      jsonb_build_object('name', o.name, 'category', o.category), jsonb_build_object('name', g.name, 'category', g.category));
  end if;
  return g;
end $$;

-- ---------------------------------------------------------------- deactivate / reactivate
create or replace function public.set_group_active(_group uuid, _active boolean) returns public.client_groups
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  o public.client_groups;
  g public.client_groups;
  n int;
  seen int;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can deactivate or reactivate a client group.'; end if;
  if _active is null then raise exception 'Say whether the group is active.'; end if;
  select * into o from public.client_groups where id = _group for update;
  if o.id is null then raise exception 'Group not found.'; end if;
  if o.active = _active then raise exception 'This group is already %.', case when _active then 'active' else 'deactivated' end; end if;
  if not _active then
    select count(*) into n from public.projects where client_group_id = o.id and status = 'active';
    if n > 0 then
      -- A partner sees only his teams' projects, so say when some are in other teams.
      select count(*) into seen from public.projects
       where client_group_id = o.id and status = 'active' and (public.is_firmwide() or public.in_team(team_id));
      raise exception '%', 'This group has ' || n || ' active project' || case when n = 1 then '' else 's' end
        || case when seen < n then ' (' || (n - seen) || ' in teams you are not in)' else '' end
        || '. Close ' || case when n = 1 then 'it' else 'them' end || ' first.';
    end if;
  end if;
  update public.client_groups set active = _active, deactivated_at = case when _active then null else now() end
   where id = o.id returning * into g;
  perform public.log_event(case when _active then 'group.reactivate' else 'group.deactivate' end,
    case when _active then 'Reactivated' else 'Deactivated' end || ' group ' || g.code || ' ' || g.name, null, null, null,
    jsonb_build_object('active', o.active), jsonb_build_object('active', g.active));
  return g;
end $$;

revoke execute on function public.edit_group(uuid, text, text) from public, anon;
grant execute on function public.edit_group(uuid, text, text) to authenticated;
revoke execute on function public.set_group_active(uuid, boolean) from public, anon;
grant execute on function public.set_group_active(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------- no new or moved projects for a deactivated group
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
  if _fee is null then raise exception 'Add the fee for "%".', trim(_name); end if;
  if _fee < 0 then raise exception 'A fee cannot be negative.'; end if;
  if not exists (select 1 from public.teams where id = _team) then raise exception 'Pick a team.'; end if;
  if not exists (select 1 from public.client_groups where id = _client_group) then raise exception 'Pick a group.'; end if;
  if exists (select 1 from public.client_groups where id = _client_group and not active) then
    raise exception 'The group % is deactivated. Reactivate it first.', (select name from public.client_groups where id = _client_group);
  end if;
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

create or replace function public.edit_project(_project uuid, _name text, _client_group uuid, _close date, _renewal date, _fee_status text, _fee numeric)
  returns public.projects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  o public.projects;
  p public.projects;
  moved int := 0;
  what text;
begin
  select * into o from public.projects where id = _project for update;
  if o.id is null or not (r = 'admin' or public.manages_team(o.team_id)) then
    raise exception 'Only the admin, or a senior or partner in the project''s team, can edit it.';
  end if;
  if o.status <> 'active' then raise exception 'A closed project cannot be changed.'; end if;
  if o.close_requested_at is not null then raise exception 'This project is waiting for the admin to close it. Send it back first to edit it.'; end if;
  if length(trim(coalesce(_name, ''))) = 0 then raise exception 'Add a project name.'; end if;
  if _close is null then raise exception 'Add a close date.'; end if;
  if _renewal is not null and _renewal < _close then raise exception 'The renewal date cannot be before the close date.'; end if;
  if _fee is null then raise exception 'Add the fee.'; end if;
  if _fee < 0 then raise exception 'A fee cannot be negative.'; end if;
  if nullif(trim(_fee_status), '') is not null and trim(_fee_status) not in ('Final', 'Not yet decided', 'Likely to change') then
    raise exception 'Fee status "%" is not one of the choices.', _fee_status;
  end if;
  if not exists (select 1 from public.client_groups where id = _client_group) then raise exception 'Pick a group.'; end if;
  if _client_group <> o.client_group_id and exists (select 1 from public.client_groups where id = _client_group and not active) then
    raise exception 'The group % is deactivated. Reactivate it first.', (select name from public.client_groups where id = _client_group);
  end if;

  update public.projects set name = trim(_name), client_group_id = _client_group, close_date = _close, renewal_date = _renewal,
    fee_status = nullif(trim(_fee_status), ''), fee = _fee
  where id = o.id returning * into p;
  if p.close_date is distinct from o.close_date then
    update public.subprojects set due = p.close_date, updated_at = now()
    where project_id = p.id and is_billing and status not in ('closed', 'not_applicable') and due is not distinct from o.close_date;
    get diagnostics moved = row_count;
  end if;

  what := nullif(concat_ws(', ',
    case when p.name <> o.name then 'name "' || o.name || '" → "' || p.name || '"' end,
    case when p.client_group_id <> o.client_group_id then 'group ' || (select name from public.client_groups where id = o.client_group_id)
                                                        || ' → ' || (select name from public.client_groups where id = p.client_group_id) end,
    case when p.close_date is distinct from o.close_date then 'close date ' || coalesce(to_char(o.close_date, 'DD-MM-YYYY'), 'none')
                                                        || ' → ' || to_char(p.close_date, 'DD-MM-YYYY')
                                                        || case when moved > 0 then ' (Billing and archive moved too)' else '' end end,
    case when p.renewal_date is distinct from o.renewal_date then 'renewal ' || coalesce(to_char(o.renewal_date, 'DD-MM-YYYY'), 'none')
                                                        || ' → ' || coalesce(to_char(p.renewal_date, 'DD-MM-YYYY'), 'none') end,
    case when p.fee is distinct from o.fee then 'fee ' || coalesce(trim_scale(o.fee)::text, 'none') || ' → ' || trim_scale(p.fee)::text end,
    case when p.fee_status is distinct from o.fee_status then 'fee status ' || coalesce(o.fee_status, 'none') || ' → ' || coalesce(p.fee_status, 'none') end), '');
  if what is not null then
    perform public.log_event('project.edit', 'Edited project ' || p.code || ' ' || p.name || ': ' || what, p.team_id, p.id, null,
      jsonb_build_object('name', o.name, 'client_group', o.client_group_id, 'close_date', o.close_date, 'renewal_date', o.renewal_date, 'fee', o.fee, 'fee_status', o.fee_status),
      jsonb_build_object('name', p.name, 'client_group', p.client_group_id, 'close_date', p.close_date, 'renewal_date', p.renewal_date, 'fee', p.fee, 'fee_status', p.fee_status));
  end if;
  return p;
end $$;

-- A project's group is always active while the project is (deactivating needs every project closed),
-- and creating or moving a project into a deactivated group is refused, so a new project never lands in one.

-- ---------------------------------------------------------------- P1-14: a send-back reason of 15 characters or more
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
    if char_length(coalesce(cm, '')) < 15 then
      raise exception 'Write the reason for sending it back (at least 15 characters).';
    end if;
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

-- ---------------------------------------------------------------- P1-19: a subproject's own log, quickly
create index if not exists activity_log_subproject_at on public.activity_log (subproject_id, at desc) where subproject_id is not null;
