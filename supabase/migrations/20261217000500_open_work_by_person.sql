-- How many unfinished subprojects each person is doer or reviewer of (People & teams warns before someone is
-- moved to Left). Counted by the database: the page used to read every open subproject (31,000 at firm scale).
-- A subproject where someone is both doer and reviewer counts once for them, as before.
create or replace view public.open_work_by_person with (security_invoker = true) as
select x.person_id, count(*)::int as open
from (
  select s.id, s.doer_id as person_id from public.subprojects s where s.status <> 'closed' and s.doer_id is not null
  union
  select s.id, s.reviewer_id from public.subprojects s where s.status <> 'closed' and s.reviewer_id is not null
) x
group by x.person_id;

revoke all on public.open_work_by_person from public, anon;
grant select on public.open_work_by_person to authenticated;
