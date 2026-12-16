-- Archive: a project closed more than a year ago is archived. Nothing has to run for this to happen;
-- the database works it out from the closing date every time, so it is never late or missed.
-- Archived projects are seen only by the admin and partners (Projects -> Archive). Managers and team members
-- lose sight of the project and everything under it (subprojects, comments, files).

-- A closed project with no recorded closing time (closed before closed_at existed) uses its close date.
create or replace function public.is_archived(p public.projects) returns boolean
  language sql stable set search_path = '' as $$
  select p.status = 'closed' and coalesce(p.closed_at, p.close_date::timestamptz) < now() - interval '1 year'
$$;
revoke execute on function public.is_archived(public.projects) from public, anon;
grant execute on function public.is_archived(public.projects) to authenticated;

drop policy "projects: firm-wide, team manager, my teams, or has my work" on public.projects;
create policy "projects: firm-wide, team manager, my teams, or has my work" on public.projects for select
  using (public.is_firmwide() or (not public.is_archived(projects) and (
    public.manages_team(team_id) or public.in_team(team_id)
    or exists (select 1 from public.subprojects s where s.project_id = projects.id
               and (s.doer_id = auth.uid() or s.reviewer_id = auth.uid()) and public.my_role() is not null))));

-- Subprojects, and through them comments, files and proof uploads, follow the same rule.
create or replace function public.can_see_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select public.is_firmwide()
      or exists (select 1 from public.projects p where p.id = s.project_id and not public.is_archived(p)
                 and ((public.my_role() is not null and (s.doer_id = auth.uid() or s.reviewer_id = auth.uid()))
                      or public.manages_team(p.team_id) or public.in_team(p.team_id)))
$$;

-- Nobody but the admin and partners changes anything in an archived project, whichever action they use.
create or replace function public.guard_archived() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if public.is_firmwide() or auth.uid() is null then return coalesce(new, old); end if;
  if tg_table_name = 'subprojects' then pid := coalesce(new.project_id, old.project_id);
  else select s.project_id into pid from public.subprojects s where s.id = coalesce(new.subproject_id, old.subproject_id);
  end if;
  if exists (select 1 from public.projects p where p.id = pid and public.is_archived(p)) then
    raise exception 'This project is archived. Only the admin and partners can see it.';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.guard_archived() from public, anon, authenticated;

create trigger subprojects_archived before insert or update or delete on public.subprojects
  for each row execute function public.guard_archived();
create trigger comments_archived before insert or update or delete on public.comments
  for each row execute function public.guard_archived();
create trigger attachments_archived before insert or update or delete on public.attachments
  for each row execute function public.guard_archived();
