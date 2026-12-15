-- Subprojects have four statuses only: not started, work in progress, sent for review,
-- reviewed and closed. "Send back" returns work to in progress (the reviewer's comment says why);
-- "not applicable" closes it with the date filed recorded as NA.
-- The enum keeps its old values for history, but a check stops them being used.

update public.subprojects set status = 'in_progress' where status = 'sent_back';
update public.subprojects set status = 'closed', date_filed = 'NA' where status = 'not_applicable';
alter table public.subprojects add constraint subprojects_four_statuses
  check (status in ('not_started', 'in_progress', 'submitted', 'closed'));

drop trigger if exists subprojects_na_date on public.subprojects;
drop function if exists public.na_date_filed();

-- _action: comment, start, submit, not_applicable, approve, send_back, reopen
create or replace function public.act_on_subproject(_sub uuid, _action text, _ack text default null,
                                                    _filed text default null, _comment text default null) returns public.subprojects
  language plpgsql security definer set search_path = '' as $$
declare
  r public.user_role := public.require_level();
  s public.subprojects;
  p public.projects;
  me uuid := auth.uid();
  is_doer boolean; is_rev boolean; boss boolean;
  cm text := nullif(trim(coalesce(_comment, '')), '');
  nxt public.sub_status;
  label text;
  filed text;
begin
  select * into s from public.subprojects where id = _sub for update;
  if s.id is null or not public.can_see_subproject(s) then raise exception 'Subproject not found.'; end if;
  select * into p from public.projects where id = s.project_id;
  is_doer := s.doer_id = me; is_rev := s.reviewer_id = me;
  boss := r = 'partner' or public.manages_team(p.team_id);
  nxt := s.status;
  filed := s.date_filed;

  if _action = 'comment' then
    if cm is null then raise exception 'Write a comment first.'; end if;
  elsif _action = 'start' then
    if not is_doer or s.status <> 'not_started' then raise exception 'Only the doer can start this.'; end if;
    nxt := 'in_progress'; label := 'Started';
  elsif _action = 'submit' then
    if not is_doer or s.status not in ('not_started', 'in_progress') then raise exception 'Only the doer can send this for review.'; end if;
    if s.category = 'statutory' and nullif(trim(coalesce(_ack, '')), '') is null then raise exception 'Add the ack. no.'; end if;
    nxt := 'submitted'; label := 'Sent for review';
  elsif _action = 'not_applicable' then
    if not (is_doer or boss) or s.status = 'closed' then raise exception 'You cannot mark this not applicable.'; end if;
    if cm is null then raise exception 'Add a comment saying why.'; end if;
    nxt := 'closed'; filed := 'NA'; label := 'Closed as not applicable';
  elsif _action = 'approve' then
    if not is_rev or s.status <> 'submitted' then raise exception 'Only the reviewer can close this.'; end if;
    nxt := 'closed'; label := 'Reviewed and closed';
  elsif _action = 'send_back' then
    if not is_rev or s.status <> 'submitted' then raise exception 'Only the reviewer can send this back.'; end if;
    if cm is null then raise exception 'Add a comment saying what to change.'; end if;
    nxt := 'in_progress'; label := 'Sent back to work in progress';
  elsif _action = 'reopen' then
    if not (is_rev or boss) or s.status <> 'closed' then raise exception 'You cannot reopen this.'; end if;
    nxt := 'in_progress'; label := 'Reopened';
    if filed = 'NA' then filed := null; end if;
  else
    raise exception 'Unknown action.';
  end if;

  if _action in ('start', 'submit') and is_doer then
    update public.subprojects
       set ack_no = coalesce(nullif(trim(_ack), ''), ack_no),
           date_filed = coalesce(nullif(trim(_filed), ''), date_filed)
     where id = _sub;
  elsif filed is distinct from s.date_filed then
    update public.subprojects set date_filed = filed where id = _sub;
  end if;
  if nxt <> s.status then
    update public.subprojects set status = nxt, updated_at = now() where id = _sub;
  end if;
  if cm is not null then
    insert into public.comments (subproject_id, author_id, body) values (_sub, me, cm);
  end if;
  perform public.log_event('subproject.' || _action,
    coalesce(label, 'Commented on') || ' ' || s.code || ' ' || s.name || coalesce(': ' || cm, ''),
    p.team_id, p.id, s.id,
    jsonb_build_object('status', s.status, 'ack_no', s.ack_no, 'date_filed', s.date_filed),
    (select jsonb_build_object('status', x.status, 'ack_no', x.ack_no, 'date_filed', x.date_filed)
       from public.subprojects x where x.id = _sub));
  select * into s from public.subprojects where id = _sub;
  return s;
end $$;
