-- Subprojects page for the admin, and numbering from 101 (vault decision 0021, 2026-12-16).
--
-- 1. The admin can now change any open subproject's name, due date, doer and reviewer, and add subprojects,
--    like a partner. This replaces "the admin stays view only for client work" (2026-12-15).
--    Status actions (submit, review, send back, reopen) stay with the doer, reviewer and bosses.
-- 2. Subprojects within a project are numbered from 101: 20015-101, 20015-102, ... (was 20015-001).
--    Existing subprojects are renumbered; the activity log keeps the codes it was written with.

-- ---------------------------------------------------------------- numbering
update public.subprojects s
set seq = s.seq + 100, code = p.code || '-' || (s.seq + 100)
from public.projects p
where p.id = s.project_id and s.seq < 101;

-- The next number in a project: 101 for the first, then one more than the highest.
create function public.next_sub_seq(_project uuid) returns int
  language plpgsql stable security definer set search_path = '' as $$
declare n int;
begin
  select coalesce(max(seq), 100) + 1 into n from public.subprojects where project_id = _project;
  if n > 999 then raise exception 'This project has reached its last subproject number (999).'; end if;
  return n;
end $$;
revoke execute on function public.next_sub_seq(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- who may edit: now the admin too
create or replace function public.can_edit_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.my_role() in ('admin', 'partner', 'manager', 'member') and (
       public.my_role() in ('admin', 'partner')
    or auth.uid() in (s.doer_id, s.reviewer_id)
    or exists (select 1 from public.projects p where p.id = s.project_id
               and (public.manages_team(p.team_id) or public.in_team(p.team_id))))
$$;
revoke execute on function public.can_edit_subproject(public.subprojects) from public, anon, authenticated;

-- ---------------------------------------------------------------- add one subproject
create or replace function public.create_subproject(_project uuid, _name text, _category public.sub_category, _due date,
                                                    _doer uuid, _reviewer uuid) returns public.subprojects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  s public.subprojects;
  n int;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null or p.status <> 'active' then raise exception 'Subprojects can only be added to an active project.'; end if;
  if not (r in ('admin', 'partner') or public.manages_team(p.team_id) or (r = 'member' and public.in_team(p.team_id))) then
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
end $$;

-- ---------------------------------------------------------------- import from Excel
create or replace function public.import_subprojects(_rows jsonb) returns int
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  row jsonb;
  p public.projects;
  n int;
  added int := 0;
  nm text;
  dd date;
begin
  if r not in ('admin', 'partner') then raise exception 'Only the admin or a partner can import subprojects.'; end if;
  if jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) = 0 then raise exception 'There are no rows to import.'; end if;
  if jsonb_array_length(_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time.'; end if;
  for row in select * from jsonb_array_elements(_rows) loop
    select * into p from public.projects where code = (row->>'code')::int for update;
    if p.id is null then raise exception 'No project with code %.', row->>'code'; end if;
    if p.status <> 'active' then raise exception 'Project % is not active.', p.code; end if;
    nm := trim(coalesce(row->>'name', ''));
    if nm = '' then raise exception 'A row for project % has no subproject name.', p.code; end if;
    dd := (row->>'due')::date;
    if dd is null then raise exception 'Subproject "%" has no due date.', nm; end if;
    n := public.next_sub_seq(p.id);
    insert into public.subprojects (project_id, seq, code, name, category, due, approval, created_by)
    values (p.id, n, p.code || '-' || n, nm, 'statutory', dd, 'approved', auth.uid());
    added := added + 1;
  end loop;
  perform public.log_event('subproject.import', 'Imported ' || added || ' subprojects from Excel', null, null, null, null, null);
  return added;
end $$;

-- Any other path that still numbers from 1 (create_project's "Billing and archive" row) lands in the 101 range too.
create function public.sub_number_from_101() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.seq < 101 then
    new.seq := new.seq + 100;
    new.code := (select code from public.projects where id = new.project_id) || '-' || new.seq;
  end if;
  return new;
end $$;
create trigger sub_number_from_101 before insert on public.subprojects
  for each row execute function public.sub_number_from_101();
