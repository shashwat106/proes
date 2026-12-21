-- Every job has a doer and a reviewer (the firm's rule, 2026-12-21; review P1-05). Where none is given, the
-- database picks at random from the project's team, by the same rules as a hand pick (20261221000100):
-- the doer a Team member or Senior, the reviewer a Senior or Partner, with access on, not leaving or left,
-- never the same person. (The review suggested the longest-serving people; the firm does not record that.)
-- This covers every way work is made: Billing and archive on a new project, Excel imports, the Add row left
-- blank, and work reopened that had nobody. Each random pick is logged. Closed work keeps what it had.

-- 1. A random pick for whatever is blank. Fills new.doer_id / new.reviewer_id, or refuses with a clear reason.
create or replace function public.fill_blank_people() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  t uuid;
  tn text;
  d uuid;
  v uuid;
  what text;
  blank text;
begin
  if new.status = 'closed' or (new.doer_id is not null and new.reviewer_id is not null) then return new; end if;
  select p.team_id, tm.name into t, tn from public.projects p join public.teams tm on tm.id = p.team_id where p.id = new.project_id;
  -- One random pair that fits. A side already given is kept as it is (work given before the rules keeps its
  -- people); only the blank side is picked, from the project's team.
  with dc as (
    select new.doer_id as id where new.doer_id is not null
    union all
    select p.id from public.team_members m join public.profiles p on p.id = m.user_id
    where new.doer_id is null and m.team_id = t and p.active and p.left_at is null and p.role in ('member', 'senior')),
  rc as (
    select new.reviewer_id as id where new.reviewer_id is not null
    union all
    select p.id from public.team_members m join public.profiles p on p.id = m.user_id
    where new.reviewer_id is null and m.team_id = t and p.active and p.left_at is null and p.role in ('senior', 'partner'))
  select dc.id, rc.id into d, v from dc, rc where dc.id <> rc.id order by random() limit 1;
  if d is null then
    blank := case when new.doer_id is null and not exists (
                     select 1 from public.team_members m join public.profiles p on p.id = m.user_id
                     where m.team_id = t and p.id is distinct from new.reviewer_id
                       and p.active and p.left_at is null and p.role in ('member', 'senior'))
                  then 'doer' else 'reviewer' end;
    raise exception 'Nobody in % can be the % of "%". Put a % in the team first.', coalesce(tn, 'this team'), blank, new.name,
      case when blank = 'doer' then 'team member or senior' else 'senior or partner' end;
  end if;
  what := concat_ws(', ', case when new.doer_id is null then 'doer ' || public.person_name(d) end,
                          case when new.reviewer_id is null then 'reviewer ' || public.person_name(v) end);
  new.doer_id := d;
  new.reviewer_id := v;
  -- Logged once the row is saved (the log points at it), by log_random_pick below.
  perform set_config('acupro.pick_' || replace(new.id::text, '-', ''), what, true);
  return new;
end $$;

create or replace function public.log_random_pick() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  k text := 'acupro.pick_' || replace(new.id::text, '-', '');
  what text := nullif(current_setting(k, true), '');
  t uuid;
begin
  if what is null then return null; end if;
  perform set_config(k, '', true);
  select team_id into t from public.projects where id = new.project_id;
  perform public.log_event('subproject.random_pick', 'Picked at random for ' || new.code || ' ' || new.name || ': ' || what,
    t, new.project_id, new.id, null, jsonb_build_object('doer', new.doer_id, 'reviewer', new.reviewer_id));
  return null;
end $$;

revoke all on function public.fill_blank_people(), public.log_random_pick() from public, anon, authenticated;

create trigger a_fill_blank_people before insert or update of doer_id, reviewer_id, status on public.subprojects
  for each row execute function public.fill_blank_people();
create trigger log_random_pick after insert or update on public.subprojects
  for each row execute function public.log_random_pick();

-- 2. Fill today's open work that has nobody, then make it a rule: open work always has both.
update public.subprojects set status = status
where status <> 'closed' and (doer_id is null or reviewer_id is null);
alter table public.subprojects add constraint open_work_has_people
  check (status = 'closed' or (doer_id is not null and reviewer_id is not null));

-- 3. The Add row may be left blank: blank means "pick at random".
create or replace function public.create_subproject(_project uuid, _name text, _category public.sub_category, _due date, _doer uuid, _reviewer uuid)
  returns public.subprojects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  s public.subprojects;
  n int;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null or p.status <> 'active' then raise exception 'Subprojects can only be added to an active project.'; end if;
  if p.close_requested_at is not null then raise exception 'This project is waiting for the admin to close it. Send it back first to add work.'; end if;
  if not (r = 'admin' or public.in_team(p.team_id)) then
    raise exception 'You cannot add subprojects to this project.';
  end if;
  if _doer = _reviewer then raise exception 'The doer and reviewer must be different people.'; end if;
  if _doer is not null then perform public.check_pick(p.team_id, _doer, 'doer'); end if;
  if _reviewer is not null then perform public.check_pick(p.team_id, _reviewer, 'reviewer'); end if;
  n := public.next_sub_seq(p.id);
  insert into public.subprojects (project_id, seq, code, name, category, due, doer_id, reviewer_id, approval, created_by)
  values (p.id, n, p.code || '-' || n, trim(_name), _category, _due, _doer, _reviewer, 'approved', auth.uid())
  returning * into s;
  perform public.log_event('subproject.create',
    'Added ' || s.code || ' ' || s.name || ' (doer ' || public.person_name(s.doer_id) || ', reviewer ' || public.person_name(s.reviewer_id) || ')',
    p.team_id, p.id, s.id, null, to_jsonb(s));
  return s;
end $$;

notify pgrst, 'reload schema';
