-- Fast row-level security at firm scale. Same rules as before, worked out once per query instead of once per row.
--
-- Before: every policy called is_firmwide(), in_team() or can_see_subproject() for each row. On 80,000 subprojects a
-- member's search ran those checks 80,000 times (45 s) and a partner's log 150,000 times (16 s), past the 8 s limit,
-- and the slow queries held every database connection so the whole app stalled.
-- Now: (select fn()) is evaluated once per query, and "the projects I can see" is one list Postgres hashes once.

-- Teams I manage or belong to (nothing for someone without a level).
create or replace function public.my_team_ids() returns setof uuid
language sql stable security definer set search_path = '' rows 3 as $$
  select t.id from public.teams t where t.manager_id = auth.uid() and public.my_role() is not null
  union
  select m.team_id from public.team_members m where m.user_id = auth.uid() and public.my_role() is not null
$$;

-- Live (not archived) projects of my teams: I see all their subprojects.
-- (The archive test is public.is_archived written out, so Postgres narrows to my teams by index first.)
create or replace function public.my_team_project_ids() returns setof uuid
language sql stable security definer set search_path = '' rows 300 as $$
  select p.id from public.projects p
  where p.team_id = any (array(select public.my_team_ids()))
    and not (p.status = 'closed' and coalesce(p.closed_at, (p.close_date::timestamp at time zone 'Asia/Kolkata')) < now() - interval '1 year')
$$;

-- Live projects where I am the doer or reviewer of some subproject: I see those subprojects.
create or replace function public.my_work_project_ids() returns setof uuid
language sql stable security definer set search_path = '' rows 100 as $$
  select distinct p.id from public.subprojects s join public.projects p on p.id = s.project_id
  where (s.doer_id = auth.uid() or s.reviewer_id = auth.uid()) and public.my_role() is not null
    and not (p.status = 'closed' and coalesce(p.closed_at, (p.close_date::timestamp at time zone 'Asia/Kolkata')) < now() - interval '1 year')
$$;

-- Archived projects (closed over a year ago), whose log rows only firm-wide people see.
create or replace function public.archived_project_ids() returns setof uuid
language sql stable security definer set search_path = '' rows 1000 as $$
  select p.id from public.projects p
  where p.status = 'closed' and coalesce(p.closed_at, (p.close_date::timestamp at time zone 'Asia/Kolkata')) < now() - interval '1 year'
$$;

revoke all on function public.my_team_ids(), public.my_team_project_ids(), public.my_work_project_ids(), public.archived_project_ids() from public, anon;
grant execute on function public.my_team_ids(), public.my_team_project_ids(), public.my_work_project_ids(), public.archived_project_ids() to authenticated;

-- Projects: firm-wide, or a live project of my teams, or a live project with my work.
drop policy if exists "projects: firm-wide, team manager, my teams, or has my work" on public.projects;
create policy "projects: firm-wide, team manager, my teams, or has my work" on public.projects for select to authenticated
using ((select public.is_firmwide())
  or id in (select public.my_team_project_ids())
  or id in (select public.my_work_project_ids()));

-- Subprojects: firm-wide, or any in a live project of my teams, or my own in a live project.
drop policy if exists "subprojects: firm-wide, team manager, or my own" on public.subprojects;
create policy "subprojects: firm-wide, team manager, or my own" on public.subprojects for select to authenticated
using ((select public.is_firmwide())
  or project_id in (select public.my_team_project_ids())
  or ((doer_id = (select auth.uid()) or reviewer_id = (select auth.uid())) and project_id in (select public.my_work_project_ids())));

-- can_see_subproject (used by the proof-file storage rules) gives the same answer, the same fast way.
create or replace function public.can_see_subproject(s public.subprojects) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_firmwide()
    or s.project_id in (select public.my_team_project_ids())
    or ((s.doer_id = auth.uid() or s.reviewer_id = auth.uid()) and s.project_id in (select public.my_work_project_ids()))
$$;

-- Comments and files: whoever can see the subproject (the subprojects rule above decides).
drop policy if exists "comments: whoever can see the subproject" on public.comments;
create policy "comments: whoever can see the subproject" on public.comments for select to authenticated
using ((select public.is_firmwide()) or exists (select 1 from public.subprojects s where s.id = comments.subproject_id));

drop policy if exists "attachments: whoever can see the subproject" on public.attachments;
create policy "attachments: whoever can see the subproject" on public.attachments for select to authenticated
using ((select public.is_firmwide()) or exists (select 1 from public.subprojects s where s.id = attachments.subproject_id));

-- Log: firm-wide, or my teams' rows that are not about an archived project.
drop policy if exists "log: firm-wide, my teams as manager or member" on public.activity_log;
create policy "log: firm-wide, my teams as manager or member" on public.activity_log for select to authenticated
using ((select public.is_firmwide())
  or (team_id in (select public.my_team_ids())
      and (project_id is null or project_id not in (select public.archived_project_ids()))));

-- The small tables: the same rules, with the per-person checks worked out once.
drop policy if exists "teams: firm-wide, their manager, their members" on public.teams;
create policy "teams: firm-wide, their manager, their members" on public.teams for select to authenticated
using ((select public.is_firmwide()) or manager_id = (select auth.uid()) or id in (select public.my_team_ids()));

drop policy if exists "team members: firm-wide, the team's manager, yourself" on public.team_members;
create policy "team members: firm-wide, the team's manager, yourself" on public.team_members for select to authenticated
using ((select public.is_firmwide()) or public.manages_team(team_id) or user_id = (select auth.uid()));

drop policy if exists "profiles: anyone with a level, and yourself" on public.profiles;
create policy "profiles: anyone with a level, and yourself" on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.my_role()) is not null);

drop policy if exists "client groups: anyone with a level" on public.client_groups;
create policy "client groups: anyone with a level" on public.client_groups for select to authenticated
using ((select public.my_role()) is not null);

drop policy if exists "settings: anyone with a level" on public.app_settings;
create policy "settings: anyone with a level" on public.app_settings for select to authenticated
using ((select public.my_role()) is not null);
