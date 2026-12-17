-- How far along each project is (live subprojects, and how many are closed), counted by the database.
-- Lists and the export used to read every subproject of every project (80,000 rows at firm scale) just to show
-- "12/15". security_invoker: each person's own row-level security still decides which subprojects count.
create or replace view public.project_progress with (security_invoker = true) as
select s.project_id,
  (count(*) filter (where s.approval <> 'rejected'))::int as live,
  (count(*) filter (where s.approval <> 'rejected' and s.status = 'closed'))::int as closed
from public.subprojects s
group by s.project_id;

revoke all on public.project_progress from public, anon;
grant select on public.project_progress to authenticated;
