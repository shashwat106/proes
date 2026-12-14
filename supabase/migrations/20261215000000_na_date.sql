-- Marking a subproject not applicable records the date filed as "NA".
-- Reopening it clears that NA so the doer can fill in a real date.
create function public.na_date_filed() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.status = 'not_applicable' and old.status is distinct from 'not_applicable' then
    new.date_filed := 'NA';
  elsif old.status = 'not_applicable' and new.status <> 'not_applicable' and new.date_filed = 'NA' then
    new.date_filed := null;
  end if;
  return new;
end $$;
revoke all on function public.na_date_filed() from public, anon, authenticated;

create trigger subprojects_na_date before update of status on public.subprojects
  for each row execute function public.na_date_filed();

update public.subprojects set date_filed = 'NA' where status = 'not_applicable';
