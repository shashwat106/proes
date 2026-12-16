-- Handover when someone leaves, 2026-12-16 (vault decision 0020; brief: Employee Exit Handover).
--
-- Moving someone to Left is now one step that also hands over their open work:
-- - the admin records the last working day; access ends when that day is over (India time);
-- - every open subproject where they are doer or reviewer goes to a named person, row by row;
-- - every team they manage gets a new manager;
-- - they leave their teams at once, and can no longer be given work.
-- Completed work keeps their name. All of it happens in one transaction, or none of it.

alter table public.profiles add column last_day date;
comment on column public.profiles.last_day is 'Last working day of someone who has left or is leaving. Access ends at left_at, the end of this day.';
update public.profiles set last_day = (left_at at time zone 'Asia/Kolkata')::date where left_at is not null;

-- A level counts only while the person is active and has not passed their last day.
create or replace function public.my_role() returns public.user_role
  language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.active and (p.left_at is null or p.left_at > now())
$$;

-- Someone who is leaving or has left cannot be given new work.
create or replace function public.check_assignable(u uuid) returns void
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = u and active and left_at is null and role in ('partner', 'manager', 'member')) then
    raise exception 'That person cannot be given work.';
  end if;
end $$;

-- Pickers list only people who can be given work.
create or replace function public.team_people(_teams uuid[]) returns table (team_id uuid, id uuid, full_name text)
  language sql stable security definer set search_path = '' as $$
  select t.id, pr.id, pr.full_name
  from public.teams t
  join public.profiles pr
    on pr.id = t.manager_id or pr.role = 'partner'
    or pr.id in (select m.user_id from public.team_members m where m.team_id = t.id)
  where t.id = any(_teams)
    and pr.active and pr.left_at is null and pr.role in ('partner', 'manager', 'member')
    and (public.is_firmwide() or public.manages_team(t.id) or public.in_team(t.id))
  order by pr.full_name
$$;

-- _items: [{"sub": uuid, "to": uuid}], one per open subproject where the leaver is doer or reviewer; "to" takes
--         the leaver's place in it. _teams: [{"team": uuid, "manager": uuid}], one per team the leaver manages.
create function public.hand_over_and_leave(_user uuid, _last_day date, _items jsonb, _teams jsonb) returns int
  language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  s public.subprojects;
  t public.teams;
  dest uuid;
  newmgr uuid;
  ends timestamptz := ((_last_day + 1)::timestamp at time zone 'Asia/Kolkata');
  moved int := 0;
  who text;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _user = auth.uid() then raise exception 'You cannot move yourself to Left.'; end if;
  select * into p from public.profiles where id = _user for update;
  if p.id is null then raise exception 'Person not found.'; end if;
  if p.left_at is not null then raise exception '% has already left.', p.full_name; end if;
  if _last_day is null then raise exception 'Pick the last working day.'; end if;
  if _last_day < (now() at time zone 'Asia/Kolkata')::date - 31 then raise exception 'The last working day is more than a month ago.'; end if;

  -- Every open subproject of theirs must be handed to someone.
  for s in select * from public.subprojects
           where status <> 'closed' and _user in (doer_id, reviewer_id) for update loop
    select (i ->> 'to')::uuid into dest from jsonb_array_elements(coalesce(_items, '[]')) i where (i ->> 'sub')::uuid = s.id;
    if dest is null then raise exception 'Pick who takes % %.', s.code, s.name; end if;
    if dest = _user then raise exception '% % must go to someone else.', s.code, s.name; end if;
    perform public.check_assignable(dest);
    if (s.doer_id = _user and dest = s.reviewer_id) or (s.reviewer_id = _user and dest = s.doer_id) then
      select full_name into who from public.profiles where id = dest;
      raise exception '% would be both doer and reviewer of % %. Pick someone else.', who, s.code, s.name;
    end if;
    select full_name into who from public.profiles where id = dest;
    if s.doer_id = _user then
      update public.subprojects set doer_id = dest, updated_at = now() where id = s.id;
    else
      update public.subprojects set reviewer_id = dest, updated_at = now() where id = s.id;
    end if;
    perform public.log_event('subproject.handover',
      'Handed over ' || s.code || ' ' || s.name || ' (' || case when s.doer_id = _user then 'doer' else 'reviewer' end || ') from ' || p.full_name || ' to ' || who,
      (select team_id from public.projects where id = s.project_id), s.project_id, s.id,
      jsonb_build_object(case when s.doer_id = _user then 'doer' else 'reviewer' end, _user),
      jsonb_build_object(case when s.doer_id = _user then 'doer' else 'reviewer' end, dest));
    moved := moved + 1;
  end loop;

  -- Every team they manage gets a new manager.
  for t in select * from public.teams where manager_id = _user for update loop
    select (i ->> 'manager')::uuid into newmgr from jsonb_array_elements(coalesce(_teams, '[]')) i where (i ->> 'team')::uuid = t.id;
    if newmgr is null then raise exception 'Pick a new manager for %.', t.name; end if;
    if newmgr = _user or not exists (select 1 from public.profiles where id = newmgr and role in ('manager', 'partner') and active and left_at is null) then
      raise exception 'The new manager of % must be a manager or partner who is staying.', t.name;
    end if;
    update public.teams set manager_id = newmgr where id = t.id;
    delete from public.team_members where team_id = t.id and user_id = newmgr;
    select full_name into who from public.profiles where id = newmgr;
    perform public.log_event('team.manager', t.name || ': ' || who || ' takes over as manager from ' || p.full_name, t.id, null, null);
  end loop;

  delete from public.team_members where user_id = _user;
  update public.profiles set left_at = ends, last_day = _last_day, active = (ends > now()) where id = _user;
  perform public.log_event('user.left', 'Moved ' || p.full_name || ' to Left, last working day ' || to_char(_last_day, 'DD Mon YYYY')
    || ' (' || moved || ' subprojects handed over)', null, null, null,
    jsonb_build_object('active', p.active), jsonb_build_object('left', true, 'last_day', _last_day));
  return moved;
end $$;
revoke execute on function public.hand_over_and_leave(uuid, date, jsonb, jsonb) from public, anon;
grant execute on function public.hand_over_and_leave(uuid, date, jsonb, jsonb) to authenticated;

-- Leaving now goes through the handover. set_left keeps only "bring back", which also clears the last day.
create or replace function public.set_left(_user uuid, _left boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _left then raise exception 'Use the handover to move someone to Left.'; end if;
  select * into p from public.profiles where id = _user for update;
  if p.id is null then raise exception 'Person not found.'; end if;
  if p.left_at is null then return; end if;
  update public.profiles set left_at = null, last_day = null, active = true where id = _user;
  perform public.log_event('user.back', 'Brought ' || p.full_name || ' back from Left', null, null, null,
    jsonb_build_object('left', true), jsonb_build_object('left', false, 'active', true));
end $$;
