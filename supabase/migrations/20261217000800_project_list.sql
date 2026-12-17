-- The Projects page asks the database for one tab, one search and one page of 100 (review of 2026-12-17).
-- It used to download every project the person may see, then filter, count and cut to 100 in the server.
-- tab: active | waiting | closed | archive, by the same rule as isArchived() (closed more than a year ago, firm time).
-- search: name, code and client, lower case. security_invoker: each person's own row-level security applies.
create or replace view public.project_list with (security_invoker = true) as
select p.id, p.code, p.name, p.status, p.close_date, p.renewal_date, p.fee, p.close_requested_at, p.closed_at,
  p.client_group_id, p.team_id,
  case
    when p.status = 'closed'
     and coalesce(p.closed_at, p.close_date::timestamp at time zone 'Asia/Kolkata') < now() - interval '1 year' then 'archive'
    when p.status = 'closed' then 'closed'
    when p.close_requested_at is not null then 'waiting'
    else 'active'
  end as tab,
  lower(p.name || ' ' || p.code || ' ' || coalesce(g.name, '')) as search
from public.projects p
left join public.client_groups g on g.id = p.client_group_id
where p.status in ('active', 'closed');

revoke all on public.project_list from public, anon;
grant select on public.project_list to authenticated;
