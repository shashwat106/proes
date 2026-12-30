-- 1. Only the admin creates projects, one at a time or by import (the user, 2026-12-30). Before, a senior or partner
--    could too, for their own teams. Editing a project is unchanged. create_project_with_subprojects calls
--    create_project, so the same rule covers it.
-- 2. A project's name starts with a capital letter and has no stray spaces, however it is typed or imported.
--    Only the first letter changes: the rest (GST, FY, a client's own spelling) stays as written.

create or replace function public.create_project(_name text, _client_group uuid, _team uuid, _close date, _renewal date, _fee_basis text, _fee_status text, _fee numeric,
                                      _code int default null)
  returns public.projects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
begin
  if r <> 'admin' then raise exception 'Only the admin can create a project.'; end if;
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

create or replace function public.import_projects(_rows jsonb) returns int
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  row jsonb;
  added int := 0;
begin
  if r <> 'admin' then raise exception 'Only the admin can import projects.'; end if;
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

create function public.tidy_project_name() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.name := trim(regexp_replace(new.name, '\s+', ' ', 'g'));
  new.name := upper(left(new.name, 1)) || substr(new.name, 2);
  return new;
end $$;
revoke execute on function public.tidy_project_name() from public, anon, authenticated;
create trigger tidy_name before insert or update of name on public.projects
  for each row execute function public.tidy_project_name();
