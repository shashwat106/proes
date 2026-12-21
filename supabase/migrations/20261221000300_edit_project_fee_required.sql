-- Edit project, and a fee on every project (the firm's request, 2026-12-21).
-- Who edits: whoever may create the project — the admin, or a senior or partner in its team. Only an active project
-- that is not waiting to close (a closed project never changes; a waiting one takes only comments).
-- What: name, client group, close date, renewal date, fee and fee status. The team is not changed here: its people
-- are the project's doers and reviewers.
-- The fee is required: every live project has one (checked 2026-12-21), so the column is made NOT NULL.

-- 1. A fee on every project.
alter table public.projects alter column fee set not null;

-- 2. Create project asks for the fee (the column would refuse it anyway; this gives the plain reason).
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

-- 3. Edit project. Billing and archive follows the close date while it is open and still due on the old one.
create function public.edit_project(_project uuid, _name text, _client_group uuid, _close date, _renewal date, _fee_status text, _fee numeric)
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

revoke execute on function public.edit_project(uuid, text, uuid, date, date, text, numeric) from public, anon;
grant execute on function public.edit_project(uuid, text, uuid, date, date, text, numeric) to authenticated;

notify pgrst, 'reload schema';
