-- Each project's highest subproject number, so Import subprojects can say before importing how many more fit
-- (numbers run 101 to 999). New column at the end: existing readers of the view are unaffected.
create or replace view public.project_progress with (security_invoker = true) as
select s.project_id,
  (count(*) filter (where s.approval <> 'rejected'))::int as live,
  (count(*) filter (where s.approval <> 'rejected' and s.status = 'closed'))::int as closed,
  max(s.seq)::int as last_seq
from public.subprojects s
group by s.project_id;
