-- 2026-12-31: opening or attaching a proof file took about a second on live. The storage rules compared the file's folder
-- with every subproject's id as text, so the id index could not help, and the database could run the full access check on
-- every subproject the firm has to find one file. It got slower as work was added.
-- Now the folder is read as an id first, and only that one subproject is looked up. Who may see or upload what is
-- unchanged: only how the subproject is found.
-- Keep the inner (select ...): without it the database may still choose to check every subproject and remember the answers.

-- The subproject a proof file belongs to (its first folder), or null when the folder is not an id. Lower case only and
-- never an error, exactly as the text comparison behaved. It says nothing about access; the rules below decide that.
create function public.proof_subproject_id(_path text) returns uuid
  language sql immutable parallel safe set search_path = '' as $$
  select case when (storage.foldername(_path))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (storage.foldername(_path))[1]::uuid end
$$;
revoke execute on function public.proof_subproject_id(text) from public, anon;
grant execute on function public.proof_subproject_id(text) to authenticated;

alter policy "proof: read if you can see the subproject" on storage.objects
  using (bucket_id = 'proof' and exists (
    select 1 from public.subprojects s
    where s.id = (select public.proof_subproject_id(objects.name)) and public.can_see_subproject(s)));

alter policy "proof: upload if you work on it" on storage.objects
  with check (bucket_id = 'proof' and exists (
    select 1 from public.subprojects s join public.projects p on p.id = s.project_id
    where s.id = (select public.proof_subproject_id(objects.name))
      and (auth.uid() = s.doer_id or auth.uid() = s.reviewer_id or public.manages_team(p.team_id))));
