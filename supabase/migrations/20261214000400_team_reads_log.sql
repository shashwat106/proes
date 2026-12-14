-- Team members can read their own team's activity log.
-- Entries with no team (people, levels, settings) stay firm-wide only.
drop policy "log: firm-wide, or my teams as manager" on public.activity_log;
create policy "log: firm-wide, my teams as manager or member" on public.activity_log for select
  using (public.is_firmwide() or (team_id is not null and (public.manages_team(team_id) or public.in_team(team_id))));
