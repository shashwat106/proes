-- Team members may only give work to people in the project's own team (its members or its manager).
-- Partners and managers are not limited by this rule.

create function public.in_project_team(_team uuid, _u uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = _team and user_id = _u)
      or exists (select 1 from public.teams where id = _team and manager_id = _u)
$$;

create function public.check_member_pick(_team uuid, _u uuid) returns void
  language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_role() = 'member' and not public.in_project_team(_team, _u) then
    raise exception 'Pick someone from this project''s team.';
  end if;
end $$;

revoke execute on function public.in_project_team(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.check_member_pick(uuid, uuid) from public, anon, authenticated;

-- Who can be picked as doer or reviewer, per team. Only for teams the caller can see.
create function public.team_people(_teams uuid[]) returns table (team_id uuid, id uuid, full_name text)
  language sql stable security definer set search_path = '' as $$
  select t.id, pr.id, pr.full_name
  from public.teams t
  join public.profiles pr
    on pr.id = t.manager_id or pr.id in (select m.user_id from public.team_members m where m.team_id = t.id)
  where t.id = any(_teams)
    and pr.active and pr.role in ('partner', 'manager', 'member')
    and (public.is_firmwide() or public.manages_team(t.id) or public.in_team(t.id))
  order by pr.full_name
$$;
revoke execute on function public.team_people(uuid[]) from public, anon;
grant execute on function public.team_people(uuid[]) to authenticated;

create or replace function public.reassign_subproject(_sub uuid, _doer uuid, _reviewer uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  s public.subprojects;
  p public.projects;
  d uuid; v uuid;
begin
  select * into s from public.subprojects where id = _sub for update;
  if s.id is null then raise exception 'Subproject not found.'; end if;
  select * into p from public.projects where id = s.project_id;
  if not (r = 'partner' or public.manages_team(p.team_id) or auth.uid() in (s.doer_id, s.reviewer_id)) then
    raise exception 'You cannot change who works on this.';
  end if;
  if s.status in ('closed', 'not_applicable') then raise exception 'Closed work cannot be reassigned.'; end if;
  d := coalesce(_doer, s.doer_id); v := coalesce(_reviewer, s.reviewer_id);
  if d = v then raise exception 'The doer and reviewer must be different people.'; end if;
  if d = s.doer_id and v = s.reviewer_id then return; end if;
  perform public.check_assignable(d);
  perform public.check_assignable(v);
  if d <> s.doer_id then perform public.check_member_pick(p.team_id, d); end if;
  if v <> s.reviewer_id then perform public.check_member_pick(p.team_id, v); end if;
  update public.subprojects set doer_id = d, reviewer_id = v, updated_at = now() where id = _sub;
  perform public.log_event('subproject.reassign',
    'Changed ' || s.code || ' ' || s.name || ': '
      || concat_ws(', ',
           case when d <> s.doer_id then 'doer ' || public.person_name(s.doer_id) || ' → ' || public.person_name(d) end,
           case when v <> s.reviewer_id then 'reviewer ' || public.person_name(s.reviewer_id) || ' → ' || public.person_name(v) end),
    p.team_id, p.id, s.id,
    jsonb_build_object('doer', s.doer_id, 'reviewer', s.reviewer_id),
    jsonb_build_object('doer', d, 'reviewer', v));
end $$;

create or replace function public.create_subproject(_project uuid, _name text, _category public.sub_category, _due date,
                                                    _doer uuid, _reviewer uuid) returns public.subprojects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  p public.projects;
  s public.subprojects;
  n int;
  boss boolean;
begin
  select * into p from public.projects where id = _project for update;
  if p.id is null or p.status <> 'active' then raise exception 'Subprojects can only be added to an active project.'; end if;
  boss := r = 'partner' or public.manages_team(p.team_id);
  if not (boss or (r = 'member' and public.in_team(p.team_id))) then
    raise exception 'You cannot add subprojects to this project.';
  end if;
  if _doer = _reviewer then raise exception 'The doer and reviewer must be different people.'; end if;
  perform public.check_assignable(_doer);
  perform public.check_assignable(_reviewer);
  perform public.check_member_pick(p.team_id, _doer);
  perform public.check_member_pick(p.team_id, _reviewer);
  select coalesce(max(seq), 0) + 1 into n from public.subprojects where project_id = p.id;
  if n > 999 then raise exception 'This project has reached 999 subprojects.'; end if;
  insert into public.subprojects (project_id, seq, code, name, category, due, doer_id, reviewer_id, approval, created_by)
  values (p.id, n, p.code || '-' || lpad(n::text, 3, '0'), trim(_name), _category, _due, _doer, _reviewer,
          case when boss then 'approved'::public.approval else 'pending' end, auth.uid())
  returning * into s;
  perform public.log_event('subproject.create',
    (case when boss then 'Added ' else 'Requested ' end) || s.code || ' ' || s.name || ' (doer ' || public.person_name(_doer)
      || ', reviewer ' || public.person_name(_reviewer) || ')',
    p.team_id, p.id, s.id, null, to_jsonb(s));
  return s;
end $$;
