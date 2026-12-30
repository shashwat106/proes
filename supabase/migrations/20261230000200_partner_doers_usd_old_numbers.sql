-- 2026-12-30, asked for by the user:
--  * a partner can be the doer (Tycoons, Agiles, Transformers and Infinity have mostly partners). A blank doer is
--    still picked from the team members and seniors; a partner only when the team has nobody else;
--  * a fee is in rupees or in US dollars;
--  * an old project number may keep the letters after it (2592R, "2694 old"). New numbers are digits only.

alter table public.projects add column fee_currency text not null default 'INR'
  constraint projects_fee_currency_check check (fee_currency in ('INR', 'USD'));
alter table public.projects add column code_suffix text not null default ''
  constraint projects_code_suffix_check check (code_suffix ~ '^( ?[A-Za-z]{1,10})?$');
alter table public.projects drop constraint projects_code_key;
alter table public.projects add constraint projects_code_key unique (code, code_suffix);

create or replace view public.project_list with (security_invoker = true) as
 SELECT p.id,
    p.code,
    p.name,
    p.status,
    p.close_date,
    p.renewal_date,
    p.fee,
    p.close_requested_at,
    p.closed_at,
    p.client_group_id,
    p.team_id,
        CASE
            WHEN ((p.status = 'closed'::project_status) AND (COALESCE(p.closed_at, ((p.close_date)::timestamp without time zone AT TIME ZONE 'Asia/Kolkata'::text)) < (now() - '1 year'::interval))) THEN 'archive'::text
            WHEN (p.status = 'closed'::project_status) THEN 'closed'::text
            WHEN (p.close_requested_at IS NOT NULL) THEN 'waiting'::text
            ELSE 'active'::text
        END AS tab,
    lower(((((p.name || ' '::text) || p.code) || p.code_suffix || ' '::text) || COALESCE(g.name, ''::text))) AS search,
    p.code_suffix,
    p.fee_currency
   FROM (projects p
     LEFT JOIN client_groups g ON ((g.id = p.client_group_id)))
  WHERE (p.status = ANY (ARRAY['active'::project_status, 'closed'::project_status]));

drop function public.create_project(text, uuid, uuid, date, date, text, text, numeric, int);
CREATE OR REPLACE FUNCTION public.create_project(_name text, _client_group uuid, _team uuid, _close date, _renewal date, _fee_basis text, _fee_status text, _fee numeric, _code integer DEFAULT NULL::integer, _currency text DEFAULT 'INR'::text)
 RETURNS projects
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if coalesce(_currency, '') not in ('INR', 'USD') then raise exception 'A fee is in INR or USD.'; end if;
  if not exists (select 1 from public.teams where id = _team) then raise exception 'Pick a team.'; end if;
  if not exists (select 1 from public.client_groups where id = _client_group) then raise exception 'Pick a group.'; end if;
  if exists (select 1 from public.client_groups where id = _client_group and not active) then
    raise exception 'The group % is deactivated. Reactivate it first.', (select name from public.client_groups where id = _client_group);
  end if;
  if _code is not null then
    if _code < 1 or _code > 99999 then raise exception '%: the project number must be from 1 to 99999.', trim(_name); end if;
    if exists (select 1 from public.projects where code = _code and code_suffix = '') then
      raise exception '%: project number % is already used.', trim(_name), _code;
    end if;
  end if;
  insert into public.projects (code, name, client_group_id, team_id, created_by, status, decided_by,
                               close_date, renewal_date, fee_basis, fee_status, fee, fee_currency)
  values (coalesce(_code, public.next_project_code()), trim(_name), _client_group, _team, auth.uid(), 'active', auth.uid(),
          _close, _renewal, nullif(trim(_fee_basis), ''), nullif(trim(_fee_status), ''), _fee, _currency)
  returning * into p;
  perform public.log_event('project.create', 'Created project ' || p.code || ' ' || p.name, p.team_id, p.id, null, null, to_jsonb(p));
  -- Every project ends with billing and archiving.
  insert into public.subprojects (project_id, seq, code, name, category, due, approval, created_by, is_billing)
  values (p.id, 1, p.code || '-001', 'Billing and archive', 'non_statutory', _close, 'approved', auth.uid(), true);
  return p;
end $function$;
revoke all on function public.create_project(text, uuid, uuid, date, date, text, text, numeric, int, text) from public, anon;
grant execute on function public.create_project(text, uuid, uuid, date, date, text, text, numeric, int, text) to authenticated, service_role;

drop function public.create_project_with_subprojects(text, uuid, uuid, date, date, text, text, numeric, jsonb);
CREATE OR REPLACE FUNCTION public.create_project_with_subprojects(_name text, _client_group uuid, _team uuid, _close date, _renewal date, _fee_basis text, _fee_status text, _fee numeric, _subs jsonb, _currency text DEFAULT 'INR'::text)
 RETURNS projects
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.projects;
begin
  p := public.create_project(_name, _client_group, _team, _close, _renewal, _fee_basis, _fee_status, _fee, null, _currency);
  if _subs is not null and jsonb_typeof(_subs) = 'array' and jsonb_array_length(_subs) > 0 then
    perform public.import_subprojects((select jsonb_agg(s || jsonb_build_object('code', p.code)) from jsonb_array_elements(_subs) s));
  end if;
  return p;
end $function$;
revoke all on function public.create_project_with_subprojects(text, uuid, uuid, date, date, text, text, numeric, jsonb, text) from public, anon;
grant execute on function public.create_project_with_subprojects(text, uuid, uuid, date, date, text, text, numeric, jsonb, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.import_projects(_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      row->>'fee_basis', row->>'fee_status', nullif(row->>'fee', '')::numeric, nullif(trim(row->>'code'), '')::int,
      coalesce(nullif(trim(row->>'currency'), ''), 'INR'));
    added := added + 1;
  end loop;
  perform public.log_event('project.import', 'Imported ' || added || ' projects from Excel', null, null, null, null, null);
  return added;
end $function$;

drop function public.edit_project(uuid, text, uuid, uuid, date, date, text, numeric);
CREATE OR REPLACE FUNCTION public.edit_project(_project uuid, _name text, _client_group uuid, _team uuid, _close date, _renewal date, _fee_status text, _fee numeric, _currency text DEFAULT NULL::text)
 RETURNS projects
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if _currency is not null and _currency not in ('INR', 'USD') then raise exception 'A fee is in INR or USD.'; end if;
  if nullif(trim(_fee_status), '') is not null and trim(_fee_status) not in ('Final', 'Not yet decided', 'Likely to change') then
    raise exception 'Fee status "%" is not one of the choices.', _fee_status;
  end if;
  if not exists (select 1 from public.client_groups where id = _client_group) then raise exception 'Pick a group.'; end if;
  if _client_group <> o.client_group_id and exists (select 1 from public.client_groups where id = _client_group and not active) then
    raise exception 'The group % is deactivated. Reactivate it first.', (select name from public.client_groups where id = _client_group);
  end if;

  update public.projects set name = trim(_name), client_group_id = _client_group, team_id = _team, close_date = _close,
    renewal_date = _renewal, fee_status = nullif(trim(_fee_status), ''), fee = _fee, fee_currency = coalesce(_currency, fee_currency)
  where id = o.id returning * into p;

  if p.team_id <> o.team_id then
    -- Blank whoever does not fit the new team; the trigger then picks at random from it. A side that fits is
    -- kept only if the other side can still be filled by someone else (if the kept doer is the new team's only
    -- possible reviewer, both are picked again).
    with fit as (
      select pr.id, pr.role in ('member', 'senior', 'partner') as can_do, pr.role in ('senior', 'partner') as can_review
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
    case when p.fee is distinct from o.fee or p.fee_currency <> o.fee_currency then
      'fee ' || case when o.fee_currency = 'USD' then 'USD ' else '' end || coalesce(trim_scale(o.fee)::text, 'none')
      || ' → ' || case when p.fee_currency = 'USD' then 'USD ' when o.fee_currency = 'USD' then 'INR ' else '' end || trim_scale(p.fee)::text end,
    case when p.fee_status is distinct from o.fee_status then 'fee status ' || coalesce(o.fee_status, 'none') || ' → ' || coalesce(p.fee_status, 'none') end), '');
  if what is not null then
    perform public.log_event('project.edit', 'Edited project ' || p.code || ' ' || p.name || ': ' || what, p.team_id, p.id, null,
      jsonb_build_object('name', o.name, 'team', o.team_id, 'client_group', o.client_group_id, 'close_date', o.close_date, 'renewal_date', o.renewal_date, 'fee', o.fee, 'fee_currency', o.fee_currency, 'fee_status', o.fee_status),
      jsonb_build_object('name', p.name, 'team', p.team_id, 'client_group', p.client_group_id, 'close_date', p.close_date, 'renewal_date', p.renewal_date, 'fee', p.fee, 'fee_currency', p.fee_currency, 'fee_status', p.fee_status));
    -- The old team keeps a line too, so its log says where the project went.
    if p.team_id <> o.team_id then
      perform public.log_event('project.move', 'Moved project ' || p.code || ' ' || p.name || ' to ' || (select name from public.teams where id = p.team_id),
        o.team_id, p.id, null, jsonb_build_object('team', o.team_id), jsonb_build_object('team', p.team_id));
    end if;
  end if;
  return p;
end $function$;
revoke all on function public.edit_project(uuid, text, uuid, uuid, date, date, text, numeric, text) from public, anon;
grant execute on function public.edit_project(uuid, text, uuid, uuid, date, date, text, numeric, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_pick(_team uuid, _u uuid, _as text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.profiles;
begin
  select * into p from public.profiles where id = _u;
  if p.id is null or not p.active or p.left_at is not null or p.role is null or p.role = 'admin' then
    raise exception '% cannot be given work.', coalesce(p.full_name, 'That person');
  end if;
  if _as = 'doer' and p.role not in ('member', 'senior', 'partner') then
    raise exception '% cannot be the doer. The doer must be a team member, a senior or a partner.', p.full_name;
  end if;
  if _as = 'reviewer' and p.role not in ('senior', 'partner') then
    raise exception '% cannot be the reviewer. The reviewer must be a senior or a partner.', p.full_name;
  end if;
  if not exists (select 1 from public.team_members where team_id = _team and user_id = _u) then
    raise exception '% is not in this project''s team.', p.full_name;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fill_blank_people()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- people); only the blank side is picked, from the project's team. A partner does the work only when no team
  -- member or senior can.
  with dc as (
    select new.doer_id as id, false as last_choice where new.doer_id is not null
    union all
    select p.id, p.role = 'partner' from public.team_members m join public.profiles p on p.id = m.user_id
    where new.doer_id is null and m.team_id = t and p.active and p.left_at is null and p.role in ('member', 'senior', 'partner')),
  rc as (
    select new.reviewer_id as id where new.reviewer_id is not null
    union all
    select p.id from public.team_members m join public.profiles p on p.id = m.user_id
    where new.reviewer_id is null and m.team_id = t and p.active and p.left_at is null and p.role in ('senior', 'partner'))
  select dc.id, rc.id into d, v from dc, rc where dc.id <> rc.id order by dc.last_choice, random() limit 1;
  if d is null then
    blank := case when new.doer_id is null and not exists (
                     select 1 from public.team_members m join public.profiles p on p.id = m.user_id
                     where m.team_id = t and p.id is distinct from new.reviewer_id
                       and p.active and p.left_at is null and p.role in ('member', 'senior', 'partner'))
                  then 'doer' else 'reviewer' end;
    raise exception 'Nobody in % can be the % of "%". Put a % in the team first.', coalesce(tn, 'this team'), blank, new.name,
      case when blank = 'doer' then 'team member, senior or partner' else 'senior or partner' end;
  end if;
  what := concat_ws(', ', case when new.doer_id is null then 'doer ' || public.person_name(d) end,
                          case when new.reviewer_id is null then 'reviewer ' || public.person_name(v) end);
  new.doer_id := d;
  new.reviewer_id := v;
  -- Logged once the row is saved (the log points at it), by log_random_pick below.
  perform set_config('acupro.pick_' || replace(new.id::text, '-', ''), what, true);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.set_user_level(_user uuid, _role user_role, _active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old public.profiles; n int;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _user = auth.uid() and (_role is distinct from 'admin' or not _active) then
    raise exception 'You cannot remove your own admin access.';
  end if;
  select * into old from public.profiles where id = _user for update;
  if old.left_at is not null then raise exception '% has left. Bring them back first.', old.full_name; end if;
  if (not _active or _role = 'admin' or _role is null) and old.active and old.role is distinct from 'admin' then
    select count(*) into n from public.subprojects s join public.projects pj on pj.id = s.project_id
     where pj.status = 'active' and s.status <> 'closed' and _user in (s.doer_id, s.reviewer_id);
    if n > 0 then
      raise exception '% still has % open subproject%. Give them to someone else first, or use Move to Left.',
        old.full_name, n, case when n = 1 then '' else 's' end;
    end if;
  end if;
  -- The new level must still fit the work they hold: any level can be the doer, a team member cannot be the reviewer.
  if _role is distinct from old.role and _role = 'member' then
    select count(*) into n from public.subprojects s join public.projects pj on pj.id = s.project_id
     where pj.status = 'active' and s.status <> 'closed'
       and s.reviewer_id = _user;
    if n > 0 then
      raise exception '% reviews % open subproject%. A team member cannot be the reviewer; give them to someone else first.',
        old.full_name, n, case when n = 1 then '' else 's' end;
    end if;
  end if;
  if _role = 'admin' then delete from public.team_members where user_id = _user; end if;
  update public.profiles set role = _role, active = _active where id = _user;
  perform public.log_event('user.level', 'Set ' || old.full_name || ' to ' || coalesce(_role::text, 'no access')
    || case when _active then '' else ' (switched off)' end, null, null, null,
    jsonb_build_object('role', old.role, 'active', old.active), jsonb_build_object('role', _role, 'active', _active));
end $function$;

-- Subprojects are imported by project number: digits alone mean the project without letters.
CREATE OR REPLACE FUNCTION public.import_subprojects(_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    select * into p from public.projects where code = (row->>'code')::int and code_suffix = '' for update;
    if p.id is null or (r = 'partner' and not public.in_team(p.team_id)) then raise exception 'No project with code %.', row->>'code'; end if;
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
end $function$;
