-- 1. Edit project can move a project to another team (review question 48, 2026-12-22).
-- 2. Projects made in the app are numbered from 4000, not 20000 (2026-12-22). Imported projects keep the
--    firm's own code (3470, 3655, ...), so a number already taken is skipped.

-- ---------------------------------------------------------------- 2. numbers from 4000
-- The next free number from the counter. A number taken by an imported project is skipped, so the two never clash.
create or replace function public.next_project_code() returns int
  language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  loop
    n := nextval('public.project_code');
    exit when not exists (select 1 from public.projects where code = n);
  end loop;
  return n;
end $$;
revoke all on function public.next_project_code() from public, anon, authenticated;

alter sequence public.project_code minvalue 1 restart with 4000;
alter table public.projects alter column code set default public.next_project_code();

-- ---------------------------------------------------------------- 1. Edit project: the team too
-- Who: the admin (any team), or a senior or partner in both the old and the new team.
-- Open work keeps its doer and reviewer where they fit the new team (in it, with access, the right level);
-- otherwise that side is left blank and fill_blank_people (20261221000200) picks someone at random from the
-- new team, and logs it. If the new team has nobody who fits, the whole edit is refused and says why.
-- Closed work keeps its people.
drop function if exists public.edit_project(uuid, text, uuid, date, date, text, numeric);

create or replace function public.edit_project(_project uuid, _name text, _client_group uuid, _team uuid, _close date,
                                               _renewal date, _fee_status text, _fee numeric)
  returns public.projects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  o public.projects;
  p public.projects;
  moved int := 0;
  repicked int := 0;
  what text;
begin
  select * into o from public.projects where id = _project for update;
  if o.id is null or not (r = 'admin' or public.manages_team(o.team_id)) then
    raise exception 'Only the admin, or a senior or partner in the project''s team, can edit it.';
  end if;
  if o.status <> 'active' then raise exception 'A closed project cannot be changed.'; end if;
  if o.close_requested_at is not null then raise exception 'This project is waiting for the admin to close it. Send it back first to edit it.'; end if;
  if length(trim(coalesce(_name, ''))) = 0 then raise exception 'Add a project name.'; end if;
  if _team is null or not exists (select 1 from public.teams where id = _team) then raise exception 'Pick a team.'; end if;
  if _team <> o.team_id and not (r = 'admin' or public.manages_team(_team)) then
    raise exception 'You can only move a project to a team you are in.';
  end if;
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

  update public.projects set name = trim(_name), client_group_id = _client_group, team_id = _team, close_date = _close,
    renewal_date = _renewal, fee_status = nullif(trim(_fee_status), ''), fee = _fee
  where id = o.id returning * into p;

  if p.team_id <> o.team_id then
    -- Blank whoever does not fit the new team; the trigger then picks at random from it. A side that fits is
    -- kept only if the other side can still be filled by someone else (if the kept doer is the new team's only
    -- possible reviewer, both are picked again).
    with fit as (
      select pr.id, pr.role in ('member', 'senior') as can_do, pr.role in ('senior', 'partner') as can_review
      from public.team_members m join public.profiles pr on pr.id = m.user_id
      where m.team_id = p.team_id and pr.active and pr.left_at is null),
    need as (
      select s.id,
        exists (select 1 from fit where fit.id = s.doer_id and fit.can_do) as doer_ok,
        exists (select 1 from fit where fit.id = s.reviewer_id and fit.can_review) as rev_ok,
        s.doer_id, s.reviewer_id
      from public.subprojects s where s.project_id = p.id and s.status <> 'closed'),
    keep as (
      select id,
        doer_ok and (rev_ok or exists (select 1 from fit where fit.can_review and fit.id <> need.doer_id)) as keep_doer,
        rev_ok and (doer_ok or exists (select 1 from fit where fit.can_do and fit.id <> need.reviewer_id)) as keep_rev
      from need where not (doer_ok and rev_ok))
    update public.subprojects s set
      doer_id = case when keep.keep_doer then s.doer_id end,
      reviewer_id = case when keep.keep_rev then s.reviewer_id end,
      updated_at = now()
    from keep where s.id = keep.id;
    get diagnostics repicked = row_count;
  end if;

  if p.close_date is distinct from o.close_date then
    update public.subprojects set due = p.close_date, updated_at = now()
    where project_id = p.id and is_billing and status not in ('closed', 'not_applicable') and due is not distinct from o.close_date;
    get diagnostics moved = row_count;
  end if;

  what := nullif(concat_ws(', ',
    case when p.name <> o.name then 'name "' || o.name || '" → "' || p.name || '"' end,
    case when p.team_id <> o.team_id then 'team ' || (select name from public.teams where id = o.team_id)
                                       || ' → ' || (select name from public.teams where id = p.team_id)
                                       || case when repicked > 0 then ' (' || repicked || ' open subproject'
                                               || case when repicked = 1 then '' else 's' end || ' given people from the new team)' else '' end end,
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
      jsonb_build_object('name', o.name, 'team', o.team_id, 'client_group', o.client_group_id, 'close_date', o.close_date, 'renewal_date', o.renewal_date, 'fee', o.fee, 'fee_status', o.fee_status),
      jsonb_build_object('name', p.name, 'team', p.team_id, 'client_group', p.client_group_id, 'close_date', p.close_date, 'renewal_date', p.renewal_date, 'fee', p.fee, 'fee_status', p.fee_status));
    -- The old team keeps a line too, so its log says where the project went.
    if p.team_id <> o.team_id then
      perform public.log_event('project.move', 'Moved project ' || p.code || ' ' || p.name || ' to ' || (select name from public.teams where id = p.team_id),
        o.team_id, p.id, null, jsonb_build_object('team', o.team_id), jsonb_build_object('team', p.team_id));
    end if;
  end if;
  return p;
end $$;

revoke execute on function public.edit_project(uuid, text, uuid, uuid, date, date, text, numeric) from public, anon;
grant execute on function public.edit_project(uuid, text, uuid, uuid, date, date, text, numeric) to authenticated;
