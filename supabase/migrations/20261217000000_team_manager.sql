-- Team manager: the list and this rule now agree (bug: a manager whose access is off vanished from the list,
-- the select showed someone else, and saving the team was refused even when only its name changed).
-- A new manager: any manager or partner who has not left or been given a last day, access on or off.
-- The team's current manager is always kept as they are, whatever their access, so a team can be renamed
-- or its members changed without being forced to change the manager.
create or replace function public.save_team(_team uuid, _name text, _manager uuid, _members uuid[]) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  t uuid := _team;
  cur uuid;
  keep uuid[];
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages teams.'; end if;
  if trim(coalesce(_name, '')) = '' then raise exception 'Give the team a name.'; end if;
  if t is not null then
    select manager_id into cur from public.teams where id = t for update;
    if not found then raise exception 'This team no longer exists.'; end if;
  end if;
  if _manager is distinct from cur and not exists (
       select 1 from public.profiles where id = _manager and role in ('manager', 'partner') and left_at is null) then
    raise exception 'The team manager must be a manager or partner who has not left.';
  end if;
  if not exists (select 1 from public.profiles where id = _manager and role in ('manager', 'partner')) then
    raise exception 'The team manager must be a manager or partner.';
  end if;
  if t is null then
    insert into public.teams (name, manager_id) values (trim(_name), _manager) returning id into t;
  else
    update public.teams set name = trim(_name), manager_id = _manager where id = t;
  end if;
  select coalesce(array_agg(id), '{}') into keep from public.profiles
  where id = any (_members) and id <> _manager and role in ('manager', 'member') and left_at is null;
  delete from public.team_members where team_id = t and not (user_id = any (keep));
  delete from public.team_members m using public.profiles p
  where p.id = m.user_id and p.role = 'member' and m.user_id = any (keep) and m.team_id <> t;
  insert into public.team_members (team_id, user_id) select t, unnest(keep) on conflict do nothing;
  perform public.log_event('team.save', 'Saved team ' || trim(_name) || ' (' || coalesce(array_length(keep, 1), 0) || ' members)', t, null, null);
  return t;
end $$;
revoke execute on function public.save_team(uuid, text, uuid, uuid[]) from public, anon;
grant execute on function public.save_team(uuid, text, uuid, uuid[]) to authenticated;
