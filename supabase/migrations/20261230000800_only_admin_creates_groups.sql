-- 2026-12-30, the user: "admin only has right to make new group no one else". Until now a partner could also create a
-- group or import groups from Excel. Partners still edit, deactivate and reactivate the groups that exist.
-- Only the level check changes in both functions.
create or replace function public.create_group(_name text, _category text) returns public.client_groups
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  g public.client_groups;
begin
  if r <> 'admin' then raise exception 'Only the admin can create a client group.'; end if;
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

create or replace function public.import_groups(_rows jsonb) returns int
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
  if r <> 'admin' then raise exception 'Only the admin can import client groups.'; end if;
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
