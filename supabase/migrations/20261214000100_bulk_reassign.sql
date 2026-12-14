-- Bulk doer/reviewer change in one transaction: either every subproject changes or none does.
create function public.reassign_many(_subs uuid[], _doer uuid, _reviewer uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  foreach s in array _subs loop
    perform public.reassign_subproject(s, _doer, _reviewer);
  end loop;
end $$;
revoke execute on function public.reassign_many(uuid[], uuid, uuid) from public, anon;
grant execute on function public.reassign_many(uuid[], uuid, uuid) to authenticated;
