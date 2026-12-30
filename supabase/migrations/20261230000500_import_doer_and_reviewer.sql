-- 2026-12-30, asked for by the user: the subproject file may name the doer and the reviewer.
-- Each row may carry "doer" and "reviewer" (people's ids, found by name in the browser). The same rules as adding one
-- subproject by hand apply (check_pick: in the project's team, the right level, never the same person). A blank one is
-- still picked at random. Rows without them work as before. The people named are logged, as random picks are.
create or replace function public.import_subprojects(_rows jsonb)
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare
  r public.user_role := public.require_level();
  row jsonb;
  p public.projects;
  n int;
  added int := 0;
  nm text;
  dd date;
  d uuid;
  v uuid;
  sid uuid;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can import subprojects.'; end if;
  if jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) = 0 then raise exception 'There are no rows to import.'; end if;
  if jsonb_array_length(_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time.'; end if;
  for row in select * from jsonb_array_elements(_rows) loop
    select * into p from public.projects where code = (row->>'code')::int and code_suffix = '' for update;
    if p.id is null or (r = 'partner' and not public.in_team(p.team_id)) then raise exception 'No project with code %.', row->>'code'; end if;
    if p.status <> 'active' then raise exception 'Project % is not active.', p.code; end if;
    nm := trim(coalesce(row->>'name', ''));
    if nm = '' then raise exception 'A row for project % has no subproject name.', p.code; end if;
    dd := (row->>'due')::date;
    if dd is null then raise exception 'Subproject "%" has no due date.', nm; end if;
    d := nullif(row->>'doer', '')::uuid;
    v := nullif(row->>'reviewer', '')::uuid;
    if d = v then raise exception 'Subproject "%": the doer and reviewer must be different people.', nm; end if;
    if d is not null then perform public.check_pick(p.team_id, d, 'doer'); end if;
    if v is not null then perform public.check_pick(p.team_id, v, 'reviewer'); end if;
    n := public.next_sub_seq(p.id);
    insert into public.subprojects (project_id, seq, code, name, category, due, doer_id, reviewer_id, approval, created_by)
    values (p.id, n, p.code || '-' || n, nm, 'statutory', dd, d, v, 'approved', auth.uid())
    returning id into sid;
    if d is not null or v is not null then
      perform public.log_event('subproject.import_people',
        'From the file for ' || p.code || '-' || n || ' ' || nm || ': '
          || concat_ws(', ', case when d is not null then 'doer ' || public.person_name(d) end,
                             case when v is not null then 'reviewer ' || public.person_name(v) end),
        p.team_id, p.id, sid, null, jsonb_strip_nulls(jsonb_build_object('doer', d, 'reviewer', v)));
    end if;
    added := added + 1;
  end loop;
  perform public.log_event('subproject.import', 'Imported ' || added || ' subprojects from Excel', null, null, null, null, null);
  return added;
end $function$;
