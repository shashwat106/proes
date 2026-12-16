-- Excel import of projects: many projects for one group (or several) in one go.
-- Rows: {group, name, team, close, renewal, fee_basis, fee_status, fee} with group and team as ids.
-- Each row goes through create_project, so it gets the same checks, its own code, its activity-log
-- entry and its "Billing and archive" subproject. One transaction: every row is added or none is.
create function public.import_projects(_rows jsonb) returns int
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
    perform public.create_project(row->>'name', (row->>'group')::uuid, (row->>'team')::uuid,
      (row->>'close')::date, nullif(row->>'renewal', '')::date,
      row->>'fee_basis', row->>'fee_status', nullif(row->>'fee', '')::numeric);
    added := added + 1;
  end loop;
  perform public.log_event('project.import', 'Imported ' || added || ' projects from Excel', null, null, null, null, null);
  return added;
end $$;

revoke execute on function public.import_projects(jsonb) from public, anon;
grant execute on function public.import_projects(jsonb) to authenticated;
