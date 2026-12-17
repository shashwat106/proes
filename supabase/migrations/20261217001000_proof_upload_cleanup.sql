-- Proof uploads that leave nothing behind (review of 2026-12-17).
-- A file is uploaded to storage first, then recorded. If the record was refused, the file stayed in storage with
-- no record and nobody could remove it; a retry uploaded a second copy. Now:
--   * recording the same file twice does nothing the second time (the browser names files by their content);
--   * the uploader may remove their own file while it is unrecorded, so a failed upload cleans up after itself;
--     recorded proof can still never be deleted;
--   * the admin can list any unrecorded files left behind (a browser closed mid-upload).

create or replace function public.record_attachment(_sub uuid, _name text, _path text) returns void
  language plpgsql security definer set search_path = '' as $$
declare s public.subprojects;
begin
  perform public.require_level();
  select * into s from public.subprojects where id = _sub;
  if s.id is null or not public.can_see_subproject(s) then raise exception 'Subproject not found.'; end if;
  if split_part(_path, '/', 1) <> _sub::text then raise exception 'Wrong file location.'; end if;
  if exists (select 1 from public.attachments where storage_path = _path) then return; end if;  -- already recorded
  if not exists (select 1 from storage.objects where bucket_id = 'proof' and name = _path) then
    raise exception 'Upload the file first.';
  end if;
  insert into public.attachments (subproject_id, name, storage_path, uploaded_by) values (_sub, _name, _path, auth.uid());
  perform public.log_event('subproject.attach', 'Attached ' || _name || ' to ' || s.code,
    (select team_id from public.projects where id = s.project_id), s.project_id, s.id);
end $$;

-- Is this proof file recorded against a subproject? (Asked without the caller's own row rules.)
create function public.proof_recorded(_path text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.attachments where storage_path = _path)
$$;
revoke execute on function public.proof_recorded(text) from public, anon;
grant execute on function public.proof_recorded(text) to authenticated;

create policy "proof: remove your own unrecorded upload" on storage.objects for delete to authenticated
  using (bucket_id = 'proof' and owner_id = (select auth.uid())::text and not public.proof_recorded(name));

-- For the admin: proof files with no record, older than an hour (newer ones may still be mid-upload).
create function public.unrecorded_proof_files() returns table (path text, uploaded_at timestamptz, uploaded_by text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if public.require_level() <> 'admin' then raise exception 'Only an admin can see this.'; end if;
  return query
    select o.name, o.created_at, coalesce(p.full_name, o.owner_id)
    from storage.objects o left join public.profiles p on p.id::text = o.owner_id
    where o.bucket_id = 'proof' and o.created_at < now() - interval '1 hour'
      and not exists (select 1 from public.attachments a where a.storage_path = o.name)
    order by o.created_at;
end $$;
revoke execute on function public.unrecorded_proof_files() from public, anon;
grant execute on function public.unrecorded_proof_files() to authenticated;
