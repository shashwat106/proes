-- Permission checks always answer yes or no (review of 2026-12-17).
-- In SQL, "me = the doer" is unknown (null), not false, when nobody is the doer. A check built from that could come
-- out unknown, and "if not <unknown> then refuse" does not refuse. Result: a member outside the team could rename,
-- re-date or take over unassigned work. Both checks now treat unknown as no.

create or replace function public.can_edit_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(
    public.my_role() in ('admin', 'partner', 'manager', 'member') and (
         public.my_role() in ('admin', 'partner')
      or s.doer_id = auth.uid() or s.reviewer_id = auth.uid()
      or exists (select 1 from public.projects p where p.id = s.project_id
                 and (public.manages_team(p.team_id) or public.in_team(p.team_id)))),
    false)
$$;
revoke execute on function public.can_edit_subproject(public.subprojects) from public, anon, authenticated;

create or replace function public.can_see_subproject(s public.subprojects) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(
    public.is_firmwide()
      or s.project_id in (select public.my_team_project_ids())
      or ((s.doer_id = auth.uid() or s.reviewer_id = auth.uid()) and s.project_id in (select public.my_work_project_ids())),
    false)
$$;
