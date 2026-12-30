-- 1. Import client groups from Excel: name, category, the firm's own group code (optional), active or not.
-- 2. Project import can carry the firm's own project number. Left empty, the app gives the number, as before.

-- ---------------------------------------------------------------- 1. groups
-- One transaction: every row goes in, or none does. Same rules as create_group. A code given must be one of the
-- firm's own (9000 and up), so it can never meet the app's own numbers, which stop at 8999.
create function public.import_groups(_rows jsonb) returns int
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  row jsonb;
  g public.client_groups;
  _name text;
  _category text;
  _code int;
  _active boolean;
  added int := 0;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can import client groups.'; end if;
  if _rows is null or jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) = 0 then raise exception 'There are no rows to import.'; end if;
  if jsonb_array_length(_rows) > 1000 then raise exception 'Import at most 1000 groups at a time.'; end if;
  for row in select * from jsonb_array_elements(_rows) loop
    _name := trim(coalesce(row->>'name', ''));
    _category := trim(coalesce(row->>'category', ''));
    if _name = '' then raise exception 'Every group needs a name.'; end if;
    if not public.group_category_ok(_category) then raise exception '%: client category "%" is not one of the choices.', _name, _category; end if;
    if coalesce(row->>'active', 'true') not in ('true', 'false') then raise exception '%: say whether the group is active.', _name; end if;
    _active := coalesce(row->>'active', 'true')::boolean;
    if exists (select 1 from public.client_groups where lower(name) = lower(_name)) then
      raise exception 'A group called "%" already exists.', _name;
    end if;
    _code := null;
    if nullif(trim(row->>'code'), '') is not null then
      if trim(row->>'code') !~ '^(9[0-9]{3}|[1-9][0-9]{4})$' then
        raise exception '%: the group code must be a number from 9000 to 99999.', _name;
      end if;
      _code := trim(row->>'code')::int;
      if exists (select 1 from public.client_groups where code = _code) then
        raise exception '%: group code % is already used.', _name, _code;
      end if;
    end if;
    insert into public.client_groups (code, name, category, active, deactivated_at, created_by)
    values (coalesce(_code, nextval('public.client_group_code')::int), _name, _category, _active,
            case when _active then null else now() end, auth.uid())
    returning * into g;
    perform public.log_event('group.create', 'Created group ' || g.code || ' ' || g.name || ' (' || g.category
      || case when g.active then ')' else ', inactive)' end, null, null, null, null, to_jsonb(g));
    added := added + 1;
  end loop;
  perform public.log_event('group.import', 'Imported ' || added || ' group' || case when added = 1 then '' else 's' end || ' from Excel',
    null, null, null, null, null);
  return added;
end $$;
revoke execute on function public.import_groups(jsonb) from public, anon;
grant execute on function public.import_groups(jsonb) to authenticated;

-- ---------------------------------------------------------------- 2. the firm's own project number
-- create_project gets one more input, the number; the admin and partners only, and only through the import page.
-- Everything else in it is unchanged (20261222000100). Calls without a number work as before.
drop function public.create_project(text, uuid, uuid, date, date, text, text, numeric);
create function public.create_project(_name text, _client_group uuid, _team uuid, _close date, _renewal date, _fee_basis text, _fee_status text, _fee numeric,
                                      _code int default null)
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
  if _code is not null then
    if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can give a project its number.'; end if;
    if _code < 1 or _code > 99999 then raise exception '%: the project number must be from 1 to 99999.', trim(_name); end if;
    if exists (select 1 from public.projects where code = _code) then
      raise exception '%: project number % is already used.', trim(_name), _code;
    end if;
  end if;
  insert into public.projects (code, name, client_group_id, team_id, created_by, status, decided_by,
                               close_date, renewal_date, fee_basis, fee_status, fee)
  values (coalesce(_code, public.next_project_code()), trim(_name), _client_group, _team, auth.uid(), 'active', auth.uid(),
          _close, _renewal, nullif(trim(_fee_basis), ''), nullif(trim(_fee_status), ''), _fee)
  returning * into p;
  perform public.log_event('project.create', 'Created project ' || p.code || ' ' || p.name, p.team_id, p.id, null, null, to_jsonb(p));
  -- Every project ends with billing and archiving.
  insert into public.subprojects (project_id, seq, code, name, category, due, approval, created_by, is_billing)
  values (p.id, 1, p.code || '-001', 'Billing and archive', 'non_statutory', _close, 'approved', auth.uid(), true);
  return p;
end $$;
revoke execute on function public.create_project(text, uuid, uuid, date, date, text, text, numeric, int) from public, anon;
grant execute on function public.create_project(text, uuid, uuid, date, date, text, text, numeric, int) to authenticated;

create or replace function public.import_projects(_rows jsonb) returns int
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  row jsonb;
  added int := 0;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can import projects.'; end if;
  if jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) = 0 then raise exception 'There are no rows to import.'; end if;
  if jsonb_array_length(_rows) > 500 then raise exception 'Import at most 500 projects at a time.'; end if;
  for row in select * from jsonb_array_elements(_rows) loop
    if nullif(row->>'fee_basis', '') is not null
       and row->>'fee_basis' not in ('Per month', 'Per quarter', 'Fixed', 'Per deliverable', 'Time-based') then
      raise exception 'Fee basis "%" is not one of the choices.', row->>'fee_basis';
    end if;
    if nullif(row->>'fee_status', '') is not null
       and row->>'fee_status' not in ('Final', 'Not yet decided', 'Likely to change') then
      raise exception 'Fee status "%" is not one of the choices.', row->>'fee_status';
    end if;
    if nullif(row->>'fee', '') is not null and (row->>'fee')::numeric < 0 then
      raise exception 'A fee cannot be negative.';
    end if;
    if nullif(trim(row->>'code'), '') is not null and trim(row->>'code') !~ '^[1-9][0-9]{0,4}$' then
      raise exception '%: the project number must be from 1 to 99999.', row->>'name';
    end if;
    perform public.create_project(row->>'name', (row->>'group')::uuid, (row->>'team')::uuid,
      (row->>'close')::date, nullif(row->>'renewal', '')::date,
      row->>'fee_basis', row->>'fee_status', nullif(row->>'fee', '')::numeric, nullif(trim(row->>'code'), '')::int);
    added := added + 1;
  end loop;
  perform public.log_event('project.import', 'Imported ' || added || ' projects from Excel', null, null, null, null, null);
  return added;
end $$;
