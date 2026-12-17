-- No limit on how many subprojects a project has (the firm's decision, 2026-12-17).
-- Numbers still start at 101 (Billing and archive) and go up by one; after 999 come 1000, 1001 and so on,
-- so codes read 20015-998, 20015-999, 20015-1000.
create or replace function public.next_sub_seq(_project uuid) returns int
  language plpgsql stable security definer set search_path = '' as $$
begin
  return (select greatest(coalesce(max(seq), 0), 100) + 1 from public.subprojects where project_id = _project);
end $$;
revoke execute on function public.next_sub_seq(uuid) from public, anon, authenticated;
