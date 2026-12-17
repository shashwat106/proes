-- Create project with a subprojects file: one transaction (review of 2026-12-17).
-- The project and its subprojects used to be two calls; if the subprojects were refused, the project was left
-- behind without them. Now both go in, or neither does. Same checks as the two calls on their own:
-- create_project decides who may create, import_subprojects who may add subprojects in bulk.
create function public.create_project_with_subprojects(
  _name text, _client_group uuid, _team uuid, _close date, _renewal date,
  _fee_basis text, _fee_status text, _fee numeric, _subs jsonb
) returns public.projects
  language plpgsql security definer set search_path = '' as $$
declare p public.projects;
begin
  p := public.create_project(_name, _client_group, _team, _close, _renewal, _fee_basis, _fee_status, _fee);
  if _subs is not null and jsonb_typeof(_subs) = 'array' and jsonb_array_length(_subs) > 0 then
    perform public.import_subprojects((select jsonb_agg(s || jsonb_build_object('code', p.code)) from jsonb_array_elements(_subs) s));
  end if;
  return p;
end $$;
revoke execute on function public.create_project_with_subprojects(text, uuid, uuid, date, date, text, text, numeric, jsonb) from public, anon;
grant execute on function public.create_project_with_subprojects(text, uuid, uuid, date, date, text, text, numeric, jsonb) to authenticated;
