-- Indexes for firm scale (about 300 people, tens of thousands of subprojects).
-- Each one serves a list the app reads or a row-level security check that runs for every row.

-- Projects: the Teams page and lists filter by team and status; group pages by client group.
create index if not exists projects_team_id_status_idx on public.projects (team_id, status);
create index if not exists projects_client_group_id_idx on public.projects (client_group_id);
create index if not exists projects_status_code_idx on public.projects (status, code);

-- Subprojects: lists are ordered by due date; Overview and boards filter by status.
create index if not exists subprojects_due_id_idx on public.subprojects (due, id);
create index if not exists subprojects_status_due_idx on public.subprojects (status, due);

-- The work window's comments and files, and the log by subproject.
create index if not exists comments_subproject_id_idx on public.comments (subproject_id, created_at);
create index if not exists attachments_subproject_id_idx on public.attachments (subproject_id);
create index if not exists activity_log_subproject_id_idx on public.activity_log (subproject_id);
create index if not exists activity_log_at_idx on public.activity_log (at desc);

-- "Which teams am I in" (row-level security and the team picker) and "which teams do I manage".
create index if not exists team_members_user_id_idx on public.team_members (user_id, team_id);
create index if not exists teams_manager_id_idx on public.teams (manager_id);
