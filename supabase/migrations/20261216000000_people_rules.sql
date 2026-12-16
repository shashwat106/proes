-- People rules, 2026-12-16 (vault decisions 0017 and 0018).
--
-- 1. A new sign-in is a team member at once, in no team ("Unassigned"). Before, a new profile had no level
--    and no access until an admin picked one. With no team, a new member still sees no client work.
-- 2. A team member is in one team only. Managers can be in, and lead, several teams. Partners and admins are
--    in every team: they see all work already, and partners can now be picked as doer or reviewer in any team.
-- 3. People who leave the firm move to "Left": no access, out of their teams, kept for the record.
--    The Access switch stays for a pause; Left is for someone who has gone.

alter table public.profiles add column left_at timestamptz;
alter table public.profiles alter column role set default 'member';
comment on column public.profiles.role is 'Level. New sign-ins are members; null only on profiles made before 2026-12-16 with no level.';
comment on column public.profiles.left_at is 'When the person left the firm. Set: no access, no team, listed under Left.';

-- Bring existing rows in line before the rule is enforced. Pre-production: a member in several teams keeps
-- the team whose name sorts first; partners and admins leave their team rows, since they are in every team.
delete from public.team_members m
using public.profiles p
where p.id = m.user_id and p.role in ('partner', 'admin');

delete from public.team_members m
using public.profiles p
where p.id = m.user_id and p.role = 'member'
  and m.team_id <> (select m2.team_id from public.team_members m2 join public.teams t on t.id = m2.team_id
                    where m2.user_id = m.user_id order by t.name limit 1);

-- Enforced on every write to team_members, whatever function makes it.
create function public.check_team_row() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = new.user_id;
  if p.left_at is not null then raise exception '% has left the firm.', p.full_name; end if;
  if p.role in ('partner', 'admin') then raise exception '% is in every team already.', p.full_name; end if;
  if p.role = 'member' and exists (select 1 from public.team_members where user_id = new.user_id and team_id <> new.team_id) then
    raise exception 'A team member can be in one team only. % is already in another team.', p.full_name;
  end if;
  return new;
end $$;
revoke execute on function public.check_team_row() from public, anon, authenticated;
create trigger team_members_rules before insert or update on public.team_members
  for each row execute function public.check_team_row();

-- Partners are in every team, so they can be picked in any team.
create or replace function public.in_project_team(_team uuid, _u uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.team_members where team_id = _team and user_id = _u)
      or exists (select 1 from public.teams where id = _team and manager_id = _u)
      or exists (select 1 from public.profiles where id = _u and role = 'partner' and active)
$$;

create or replace function public.team_people(_teams uuid[]) returns table (team_id uuid, id uuid, full_name text)
  language sql stable security definer set search_path = '' as $$
  select t.id, pr.id, pr.full_name
  from public.teams t
  join public.profiles pr
    on pr.id = t.manager_id or pr.role = 'partner'
    or pr.id in (select m.user_id from public.team_members m where m.team_id = t.id)
  where t.id = any(_teams)
    and pr.active and pr.role in ('partner', 'manager', 'member')
    and (public.is_firmwide() or public.manages_team(t.id) or public.in_team(t.id))
  order by pr.full_name
$$;

-- Saving a team moves a picked team member out of their old team, and leaves out partners and admins.
create or replace function public.save_team(_team uuid, _name text, _manager uuid, _members uuid[]) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  t uuid := _team;
  keep uuid[];
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages teams.'; end if;
  if not exists (select 1 from public.profiles where id = _manager and role in ('manager', 'partner') and active) then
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

-- Put a team member in one team, or none (null). Managers keep using save_team, one team at a time.
create function public.set_member_team(_user uuid, _team uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare p public.profiles; tn text;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages teams.'; end if;
  select * into p from public.profiles where id = _user for update;
  if p.role is distinct from 'member' then raise exception 'Only a team member is put in a single team.'; end if;
  delete from public.team_members where user_id = _user and team_id is distinct from _team;
  if _team is not null then
    insert into public.team_members (team_id, user_id) values (_team, _user) on conflict do nothing;
    select name into tn from public.teams where id = _team;
  end if;
  perform public.log_event('team.member', 'Put ' || p.full_name || ' in ' || coalesce(tn, 'no team'), _team, null, null);
end $$;

-- Level changes keep the team rules: a member leads no team and is in one at most; partners and admins
-- leave their team rows. Someone who has left must be brought back first.
create or replace function public.set_user_level(_user uuid, _role public.user_role, _active boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare old public.profiles; led text; n int;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _user = auth.uid() and (_role is distinct from 'admin' or not _active) then
    raise exception 'You cannot remove your own admin access.';
  end if;
  select * into old from public.profiles where id = _user for update;
  if old.left_at is not null then raise exception '% has left. Bring them back first.', old.full_name; end if;
  if _role in ('member', 'admin') then
    select string_agg(name, ', ' order by name) into led from public.teams where manager_id = _user;
    if led is not null then raise exception '% manages %. Pick a new manager there first.', old.full_name, led; end if;
  end if;
  if _role = 'member' then
    select count(*) into n from public.team_members where user_id = _user;
    if n > 1 then raise exception '% is in % teams. A team member can be in one; take them out of the others first.', old.full_name, n; end if;
  end if;
  if _role in ('partner', 'admin') then delete from public.team_members where user_id = _user; end if;
  update public.profiles set role = _role, active = _active where id = _user;
  perform public.log_event('user.level', 'Set ' || old.full_name || ' to ' || coalesce(_role::text, 'no access')
    || case when _active then '' else ' (switched off)' end, null, null, null,
    jsonb_build_object('role', old.role, 'active', old.active), jsonb_build_object('role', _role, 'active', _active));
end $$;

-- Move someone to Left, or bring them back. Leaving takes away access and team places; their open work stays
-- assigned to them until someone reassigns it. Coming back restores access with no team.
create function public.set_left(_user uuid, _left boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare p public.profiles; led text;
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin manages people.'; end if;
  if _user = auth.uid() then raise exception 'You cannot move yourself to Left.'; end if;
  select * into p from public.profiles where id = _user for update;
  if p.id is null then raise exception 'Person not found.'; end if;
  if _left then
    if p.left_at is not null then return; end if;
    select string_agg(name, ', ' order by name) into led from public.teams where manager_id = _user;
    if led is not null then raise exception '% manages %. Pick a new manager there first.', p.full_name, led; end if;
    delete from public.team_members where user_id = _user;
    update public.profiles set left_at = now(), active = false where id = _user;
    perform public.log_event('user.left', 'Moved ' || p.full_name || ' to Left', null, null, null,
      jsonb_build_object('active', p.active), jsonb_build_object('active', false, 'left', true));
  else
    if p.left_at is null then return; end if;
    update public.profiles set left_at = null, active = true where id = _user;
    perform public.log_event('user.back', 'Brought ' || p.full_name || ' back from Left', null, null, null,
      jsonb_build_object('left', true), jsonb_build_object('left', false, 'active', true));
  end if;
end $$;

revoke execute on function public.set_member_team(uuid, uuid), public.set_left(uuid, boolean) from public, anon;
grant execute on function public.set_member_team(uuid, uuid), public.set_left(uuid, boolean) to authenticated;
