-- Access tests: act as each person and check what the database lets them see and do.
-- Run: npm run test:access   (everything runs in one transaction and is rolled back)
begin;

-- The tests expect every sample account switched on. Someone may have switched one off while
-- trying the app; turn them on here only (rolled back at the end, so the real data is untouched).
update public.profiles set active = true where email like '%@acupro.in';

create function pg_temp.as_user(email text) returns void language plpgsql as $$
declare uid uuid;
begin
  reset role;
  select id into uid from public.profiles p where p.email = as_user.email;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
  set local role authenticated;
end $$;

create function pg_temp.pid(_email text) returns uuid language sql as $f$ select id from public.profiles where email = _email $f$;

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok then raise notice 'PASS  %', what; else raise exception 'FAIL  %', what; end if;
end $$;

-- Passes only when the database REFUSES: a rule's own message (raise exception, P0001), a permission error
-- (42501), or a data rule (23xxx: check, unique, foreign key, not null). Any other error, such as a typo, a missing
-- function or a wrong type, fails the test instead of passing as a refusal.
create function pg_temp.blocked(stmt text, what text) returns void language plpgsql as $$
declare st text; msg text;
begin
  begin
    execute stmt;
  exception when others then
    get stacked diagnostics st = returned_sqlstate, msg = message_text;
    if st = 'P0001' or st = '42501' or st like '23%' then
      raise notice 'PASS  % (blocked: %)', what, msg;
      return;
    end if;
    raise exception 'FAIL  % (unexpected error %: %)', what, st, msg;
  end;
  raise exception 'FAIL  % (was allowed)', what;
end $$;

-- Looks up a subproject id as the database owner, so forbidden actions are tried with a real id.
create function pg_temp.sid(c text) returns uuid language sql security definer as $$
  select id from public.subprojects where code = c
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- Put the rows these tests rely on back to their seed state (inside this rolled-back transaction),
-- so the tests pass whatever was clicked in the local app.
update public.subprojects s set status = v.st::public.sub_status, approval = 'approved',
       doer_id = (select id from public.profiles where email = v.d), reviewer_id = (select id from public.profiles where email = v.r)
from (values ('20015-102', 'not_started', 'riya@acupro.in', 'arjun@acupro.in'),
             ('20015-103', 'submitted',   'riya@acupro.in', 'arjun@acupro.in'),
             ('20015-105', 'not_started', 'kabir@acupro.in', 'riya@acupro.in'),
             ('20015-106', 'not_started', 'kabir@acupro.in', 'arjun@acupro.in'),
             ('20015-107', 'in_progress', 'riya@acupro.in', 'kabir@acupro.in'),
             ('20019-101', 'in_progress', 'sana@acupro.in', 'meera@acupro.in'),
             ('20019-102', 'not_started', 'sana@acupro.in', 'meera@acupro.in')) as v(code, st, d, r)
where s.code = v.code;
update public.profiles set active = true, role = 'member' where email = 'tara@acupro.in';
update public.subprojects set approval = 'rejected', name = name || ' (old test)' where name = 'Form 27Q, Q1';

-- ------------------------------------------------------------ member: Riya (Team A)
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(exists (select 1 from public.subprojects where code = '20015-106'),
  'member sees a teammate''s work in her team (team-wide view)');
select pg_temp.expect(not exists (select 1 from public.subprojects s join public.projects p on p.id = s.project_id
  where p.team_id <> '22222222-0000-0000-0000-00000000000a' and s.doer_id is distinct from auth.uid() and s.reviewer_id is distinct from auth.uid()),
  'member sees other teams'' work only where it is hers');
select pg_temp.expect((select count(*) from public.subprojects where code like '20015-%' or code like '20021-%') >= 8, 'member sees her own subprojects');
select pg_temp.expect(not exists (select 1 from public.subprojects where code like '20019-%' or code like '20024-%'),
  'member sees nothing from Team B or Team C');
select pg_temp.expect(exists (select 1 from public.activity_log where team_id = '22222222-0000-0000-0000-00000000000a'), 'member reads her own team''s log');
select pg_temp.expect(not exists (select 1 from public.activity_log where team_id is distinct from '22222222-0000-0000-0000-00000000000a'),
  'member sees no other team''s log and no firm-wide entries');
select pg_temp.expect(not exists (select 1 from public.projects where code = 20019), 'member cannot see another team''s project');
select pg_temp.blocked($$update public.subprojects set status = 'closed'$$, 'member cannot edit rows directly');
select pg_temp.blocked($$delete from public.subprojects$$, 'member cannot delete');
select pg_temp.blocked($$insert into public.activity_log (action, summary) values ('x', 'fake')$$, 'member cannot write the log');
select pg_temp.blocked($$select public.act_on_subproject((select id from public.subprojects where code = '20015-103'), 'approve')$$,
  'member cannot approve her own submission');
select pg_temp.blocked($$select public.set_user_level(auth.uid(), 'partner', true)$$, 'member cannot promote herself');
select pg_temp.blocked($$select public.create_project('Test project', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, null)$$,
  'member cannot create projects');
-- allowed
select public.act_on_subproject((select id from public.subprojects where code = '20015-107'), 'submit', 'AA1', '14-06-2027', 'Filed late, interest paid');
select pg_temp.expect((select status from public.subprojects where code = '20015-107') = 'submitted', 'member submits her own filing');
select public.reassign_subproject((select id from public.subprojects where code = '20015-102'), null,
  (select id from public.profiles where email = 'kabir@acupro.in'));
select pg_temp.expect((select reviewer_id from public.subprojects where code = '20015-102') = (select id from public.profiles where email = 'kabir@acupro.in'),
  'member changes the reviewer on her own subproject');
select pg_temp.blocked($$select public.reassign_subproject((select id from public.subprojects where code = '20019-101'), auth.uid(), null)$$,
  'member cannot change who works on another team''s work');
select public.change_due(pg_temp.sid('20015-102'), current_date + 30);
select pg_temp.expect((select due from public.subprojects where code = '20015-102') = current_date + 30, 'member changes the due date of her own subproject');
select pg_temp.expect(exists (select 1 from public.activity_log where action = 'subproject.due' and summary like 'Changed 20015-102%'), 'due date change is logged');
select public.change_due(pg_temp.sid('20015-106'), current_date + 5);
select pg_temp.expect((select due from public.subprojects where code = '20015-106') = current_date + 5, 'member changes the due date of a teammate''s work');
select pg_temp.blocked($$select public.change_due((select id from public.subprojects where code = '20019-101'), current_date + 5)$$, 'member cannot change another team''s due dates');
select public.change_due_many(array[pg_temp.sid('20015-102'), pg_temp.sid('20015-106')], current_date + 40);
select pg_temp.expect((select count(*) from public.subprojects where code in ('20015-102', '20015-106') and due = current_date + 40) = 2, 'member bulk-changes due dates in her team');
select public.rename_subproject(pg_temp.sid('20015-106'), 'GSTR-1, renamed');
select pg_temp.expect((select name from public.subprojects where code = '20015-106') = 'GSTR-1, renamed', 'member renames a teammate''s subproject');
select pg_temp.expect(exists (select 1 from public.activity_log where action = 'subproject.rename' and summary like 'Renamed 20015-106%'), 'rename is logged');
select pg_temp.blocked($$select public.rename_subproject(pg_temp.sid('20015-106'), '  ')$$, 'a subproject cannot be renamed to nothing');
select pg_temp.blocked($$select public.rename_subproject(pg_temp.sid('20015-101'), 'New name')$$, 'closed work keeps its name');
select pg_temp.blocked($$select public.change_due(pg_temp.sid('20015-101'), current_date + 5)$$, 'closed work keeps its due date');
select public.reassign_many(array[pg_temp.sid('20015-102'), pg_temp.sid('20015-107')], null,
  (select id from public.profiles where email = 'kabir@acupro.in'));
select pg_temp.expect((select count(*) from public.subprojects where code in ('20015-102', '20015-107')
  and reviewer_id = (select id from public.profiles where email = 'kabir@acupro.in')) = 2, 'member can bulk-change the reviewer on her own work');
select public.reassign_many(array[pg_temp.sid('20015-102'), pg_temp.sid('20015-106')], null,
  (select id from public.profiles where email = 'arjun@acupro.in'));
select pg_temp.expect((select count(*) from public.subprojects where code in ('20015-102', '20015-106')
  and reviewer_id = (select id from public.profiles where email = 'arjun@acupro.in')) = 2, 'member bulk change can include a teammate''s work');
select pg_temp.blocked($$select public.reassign_subproject(pg_temp.sid('20015-102'), null,
  (select id from public.profiles where email = 'sana@acupro.in'))$$, 'member cannot give her work to someone in another team');
select pg_temp.blocked($$select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Test item', 'statutory', current_date + 10,
  auth.uid(), (select id from public.profiles where email = 'meera@acupro.in'))$$, 'member cannot request work reviewed by another team''s manager');
select pg_temp.expect((select count(*) from public.team_people(array['22222222-0000-0000-0000-00000000000a'::uuid])) = 4,
  'member sees her own team''s people (Arjun, Kabir, Riya) and the partner, who is in every team');
select pg_temp.expect((select count(*) from public.team_people(array['22222222-0000-0000-0000-00000000000b'::uuid])) = 0,
  'member cannot list another team''s people');
select pg_temp.blocked($$select public.act_on_subproject(pg_temp.sid('20019-101'), 'comment', null, null, 'hello')$$,
  'member cannot comment on another team''s work');
select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Form 27Q, Q1', 'statutory', '2027-07-31', auth.uid(),
  (select id from public.profiles where email = 'arjun@acupro.in'));
select pg_temp.expect((select approval from public.subprojects where name = 'Form 27Q, Q1') = 'approved', 'member''s new subproject is live at once (no approvals)');

-- ------------------------------------------------------------ reviewer: Kabir
select pg_temp.as_user('kabir@acupro.in');
select public.act_on_subproject((select id from public.subprojects where code = '20015-107'), 'approve');
select pg_temp.expect((select status from public.subprojects where code = '20015-107') = 'closed', 'reviewer approves and closes');

-- ------------------------------------------------------------ manager: Arjun (Team A)
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.expect(not exists (select 1 from public.subprojects s join public.projects p on p.id = s.project_id
  where p.team_id not in ('22222222-0000-0000-0000-00000000000a', '22222222-0000-0000-0000-00000000000d')), 'manager sees only the teams he leads (A and D)');
select pg_temp.expect(exists (select 1 from public.subprojects where code like '20027-%'), 'manager with two teams sees his second team''s work');
select pg_temp.expect((select count(*) from public.subprojects where code like '20015-%') >= 8, 'manager sees all of his team''s work');
select pg_temp.expect(not exists (select 1 from public.activity_log where team_id not in ('22222222-0000-0000-0000-00000000000a', '22222222-0000-0000-0000-00000000000d')),
  'manager sees only his team''s log');
select pg_temp.expect(exists (select 1 from public.activity_log where summary like 'Sent for review 20015-107%'), 'manager sees the member''s submission in the log');
select pg_temp.blocked($$select public.reassign_subproject(pg_temp.sid('20019-101'), auth.uid(), null)$$,
  'manager cannot reassign another team''s work');
select pg_temp.blocked($$select public.act_on_subproject(pg_temp.sid('20019-101'), 'not_applicable', null, null, 'x')$$,
  'manager cannot close another team''s work');
select public.create_project('Test project', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, null);
select pg_temp.expect((select status from public.projects where name = 'Test project') = 'active', 'manager''s new project is active at once (no approvals)');
select public.reassign_subproject(pg_temp.sid('20015-106'), null, (select id from public.profiles where email = 'sana@acupro.in'));
select pg_temp.expect((select reviewer_id from public.subprojects where code = '20015-106') = (select id from public.profiles where email = 'sana@acupro.in'),
  'the own-team limit applies to members only (manager can still borrow from another team)');
-- bulk change is all-or-nothing: 20015-105 has Riya as reviewer, so making her doer fails and 20015-106 must not change
select pg_temp.blocked($$select public.reassign_many(array[pg_temp.sid('20015-106'), pg_temp.sid('20015-105')],
  (select id from public.profiles where email = 'riya@acupro.in'), null)$$, 'bulk change with one bad row is refused');
select pg_temp.expect((select doer_id from public.subprojects where code = '20015-106') = (select id from public.profiles where email = 'kabir@acupro.in'),
  'nothing changed after the refused bulk change');
select public.act_on_subproject(pg_temp.sid('20015-106'), 'not_applicable', null, null, 'Not needed this quarter');
select pg_temp.expect((select date_filed from public.subprojects where code = '20015-106') = 'NA', 'not applicable sets date filed to NA');
select pg_temp.expect((select status from public.subprojects where code = '20015-106') = 'closed', 'not applicable closes the work (four statuses only)');
select public.act_on_subproject(pg_temp.sid('20015-106'), 'reopen');
select pg_temp.expect((select date_filed from public.subprojects where code = '20015-106') is null, 'reopening clears the NA date');
select public.act_on_subproject(pg_temp.sid('20015-103'), 'send_back', null, null, 'Fix the ITC figure');
select pg_temp.expect((select status from public.subprojects where code = '20015-103') = 'in_progress', 'sending back returns the work to work in progress');
select pg_temp.expect(not exists (select 1 from public.subprojects where status not in ('not_started', 'in_progress', 'submitted', 'closed')),
  'only the four statuses are in use');

-- ------------------------------------------------------------ partner: Vikram
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect((select count(distinct p.team_id) from public.subprojects s join public.projects p on p.id = s.project_id) = (select count(*) from public.teams),
  'partner sees every team');
select pg_temp.expect(not exists (select 1 from pg_proc where proname in ('decide_project', 'decide_subproject')), 'no approval functions exist');

-- ------------------------------------------------------------ admin: Neha
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select count(*) from public.activity_log) > 0, 'admin reads the whole log');
select pg_temp.blocked($$select public.act_on_subproject((select id from public.subprojects where code = '20019-102'), 'start')$$,
  'admin does no client work');
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('tara@acupro.in'), 'member', false)$$,
  'access cannot be switched off while the person still has open work');
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('arjun@acupro.in'), 'manager', false)$$,
  'a team manager cannot be switched off');
-- Hand Tara's open work to Kabir and Riya (as setup), then switching off works.
reset role;
update public.subprojects s set doer_id = case when s.doer_id = pg_temp.pid('tara@acupro.in') then
    case when s.reviewer_id = pg_temp.pid('kabir@acupro.in') then pg_temp.pid('riya@acupro.in') else pg_temp.pid('kabir@acupro.in') end else s.doer_id end,
  reviewer_id = case when s.reviewer_id = pg_temp.pid('tara@acupro.in') then
    case when s.doer_id = pg_temp.pid('kabir@acupro.in') then pg_temp.pid('riya@acupro.in') else pg_temp.pid('kabir@acupro.in') end else s.reviewer_id end
 where s.status <> 'closed' and pg_temp.pid('tara@acupro.in') in (s.doer_id, s.reviewer_id);
select pg_temp.as_user('neha@acupro.in');
select public.set_user_level(pg_temp.pid('tara@acupro.in'), 'member', false);
select pg_temp.blocked($$update public.activity_log set summary = 'edited'$$, 'nobody can edit the log');

-- ------------------------------------------------------------ admin: groups, projects, import, closing
select pg_temp.as_user('neha@acupro.in');
select public.create_group('Test Group One', 'LLP');
select pg_temp.expect(exists (select 1 from public.client_groups where name = 'Test Group One' and category = 'LLP' and code > 0),
  'admin creates a client group with a number and a category');
select pg_temp.blocked($$select public.create_group('test group one', 'LLP')$$, 'group names are unique');
select public.create_project('Close test', (select id from public.client_groups where name = 'Test Group One'),
  '22222222-0000-0000-0000-00000000000a', '2027-03-31', '2027-04-01', 'Fixed', 'Final', 100000);
select pg_temp.expect(exists (select 1 from public.subprojects s join public.projects p on p.id = s.project_id
  where p.name = 'Close test' and s.is_billing and s.name = 'Billing and archive' and s.due = '2027-03-31' and s.doer_id is null),
  'a new project starts with Billing and archive, due on the close date');
select pg_temp.blocked($$select public.create_project('Bad dates', (select id from public.client_groups limit 1),
  '22222222-0000-0000-0000-00000000000a', '2027-03-31', '2027-01-01', null, null, null)$$, 'renewal date cannot be before the close date');
select public.import_subprojects(jsonb_build_array(jsonb_build_object(
  'code', (select code from public.projects where name = 'Close test'), 'name', 'Imported one', 'due', '2027-01-10')));
select pg_temp.expect(exists (select 1 from public.subprojects where name = 'Imported one' and doer_id is null and reviewer_id is null),
  'admin imports subprojects; they start with no doer or reviewer');
select pg_temp.expect((select string_agg(s.code, ',' order by s.seq) from public.subprojects s join public.projects p on p.id = s.project_id where p.name = 'Close test')
  = (select code from public.projects where name = 'Close test') || '-101,' || (select code from public.projects where name = 'Close test') || '-102',
  'subprojects are numbered from 101 (0021)');
select public.rename_subproject((select id from public.subprojects where code = '20019-102'), 'Management letter, final');
select pg_temp.expect((select name from public.subprojects where code = '20019-102') = 'Management letter, final', 'admin renames an open subproject (0021)');
select public.change_due((select id from public.subprojects where code = '20019-102'), current_date + 40);
select pg_temp.expect((select due from public.subprojects where code = '20019-102') = current_date + 40, 'admin changes a due date (0021)');
select (public.create_subproject((select id from public.projects where code = 20019), 'Admin added', 'statutory', current_date + 9,
  (select id from public.profiles where email = 'sana@acupro.in'), (select id from public.profiles where email = 'meera@acupro.in'))).code;
select pg_temp.expect(exists (select 1 from public.subprojects where name = 'Admin added' and code = '20019-103'),
  'admin adds a subproject; it takes the next number (0021)');
select pg_temp.blocked($$select public.rename_subproject((select id from public.subprojects where code = '20015-101'), 'x')$$,
  'closed work still cannot be renamed, even by the admin');
-- numbering (0021): older numbers stay; new ones start at 101, then continue from the highest, imported or added
reset role;
alter table public.subprojects disable trigger sub_number_from_101;
insert into public.subprojects (project_id, seq, code, name, category, due, approval, created_by)
select id, 3, code || '-003', 'An older subproject', 'statutory', current_date + 5, 'approved', '11111111-0000-0000-0000-000000000003'
from public.projects where code = 20030;
alter table public.subprojects enable trigger sub_number_from_101;
select pg_temp.as_user('neha@acupro.in');
select public.import_subprojects('[{"code": 20030, "name": "Imported after an old one", "due": "2027-02-01"}]');
select pg_temp.expect((select code from public.subprojects where name = 'Imported after an old one') = '20030-101'
  and exists (select 1 from public.subprojects where code = '20030-003'), 'an older number stays; the next one is 101 (0021)');
select public.create_subproject((select id from public.projects where code = 20030), 'Added after the import', 'statutory', current_date + 9,
  (select id from public.profiles where email = 'riya@acupro.in'), (select id from public.profiles where email = 'arjun@acupro.in'));
select pg_temp.expect((select code from public.subprojects where name = 'Added after the import') = '20030-102',
  'numbering continues from the highest, after an import (0021)');
select pg_temp.blocked($$select public.import_subprojects('[{"code": 99999, "name": "x", "due": "2027-01-01"}]')$$,
  'import with an unknown project code is refused');

select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(exists (select 1 from public.subprojects where name = 'Imported one'), 'team member sees her team''s unassigned work');
select public.reassign_subproject((select id from public.subprojects where name = 'Imported one'),
  auth.uid(), (select id from public.profiles where email = 'arjun@acupro.in'));
select pg_temp.expect((select doer_id from public.subprojects where name = 'Imported one') = auth.uid(),
  'team member sets doer and reviewer on unassigned work');
select pg_temp.blocked($$select public.import_subprojects('[]')$$, 'member cannot import');
select pg_temp.blocked($$select public.create_group('Member group', 'LLP')$$, 'member cannot create a group');
select pg_temp.blocked($$select public.request_close((select id from public.projects where name = 'Close test'))$$,
  'a team member cannot send the project to close while its work is open');

select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.request_close((select id from public.projects where name = 'Close test'))$$,
  'project cannot go for closure while a subproject is open');
reset role;
update public.subprojects set status = 'closed' where project_id = (select id from public.projects where name = 'Close test');
-- Every subproject is closed. Someone outside the team, and the admin, still cannot send it; a team member can.
select pg_temp.as_user('sana@acupro.in');
select pg_temp.blocked($$select public.request_close((select id from public.projects where name = 'Close test'))$$,
  'a member of another team cannot send the project to close');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.request_close((select id from public.projects where name = 'Close test'))$$,
  'the admin does not send projects to herself');
select pg_temp.as_user('riya@acupro.in');
select public.request_close((select id from public.projects where name = 'Close test'));
select pg_temp.expect((select close_requested_at is not null and close_requested_by = auth.uid() from public.projects where name = 'Close test'),
  'a team member sends the project to the admin once every subproject is reviewed and closed');
select pg_temp.blocked($$select public.request_close((select id from public.projects where name = 'Close test'))$$,
  'it cannot be sent twice');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.decide_close((select id from public.projects where name = 'Close test'), true, null)$$,
  'manager cannot close a project');

select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.decide_close((select id from public.projects where name = 'Close test'), false, '')$$,
  'sending back needs a note');
select public.decide_close((select id from public.projects where name = 'Close test'), false, 'Invoice copy missing');
select pg_temp.expect((select close_requested_at is null and close_note = 'Invoice copy missing' from public.projects where name = 'Close test')
  and (select s.status from public.subprojects s join public.projects p on p.id = s.project_id where p.name = 'Close test' and s.is_billing) = 'in_progress',
  'admin sends back: project active again, Billing and archive back to work in progress');
reset role;
update public.subprojects set status = 'closed' where project_id = (select id from public.projects where name = 'Close test');
select pg_temp.as_user('arjun@acupro.in');
select public.request_close((select id from public.projects where name = 'Close test'));
select pg_temp.as_user('neha@acupro.in');
select public.decide_close((select id from public.projects where name = 'Close test'), true, null);
select pg_temp.expect((select status from public.projects where name = 'Close test') = 'closed', 'admin closes the project');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.blocked($$select public.act_on_subproject((select s.id from public.subprojects s join public.projects p on p.id = s.project_id
  where p.name = 'Close test' and s.is_billing), 'reopen')$$, 'nothing can be reopened in a closed project');
select pg_temp.blocked($$select public.act_on_subproject((select s.id from public.subprojects s join public.projects p on p.id = s.project_id
  where p.name = 'Close test' and s.is_billing), 'comment', null, null, 'late note')$$, 'a closed project takes no comments');
-- Work with no doer or reviewer yet: nobody in the team can act on it as if it were theirs.
select pg_temp.as_user('neha@acupro.in');
select public.create_project('Unassigned test', (select id from public.client_groups where name = 'Test Group One'),
  '22222222-0000-0000-0000-00000000000a', '2027-03-31', '2027-04-01', 'Fixed', 'Final', 100);
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.act_on_subproject((select s.id from public.subprojects s join public.projects p on p.id = s.project_id
  where p.name = 'Unassigned test' and s.is_billing), 'submit')$$, 'unassigned work cannot be sent for review by a team member');
select pg_temp.blocked($$select public.act_on_subproject((select s.id from public.subprojects s join public.projects p on p.id = s.project_id
  where p.name = 'Unassigned test' and s.is_billing), 'not_applicable', null, null, 'why')$$, 'unassigned work cannot be marked not applicable by a team member');

-- ------------------------------------------------------------ switched-off account
select pg_temp.as_user('tara@acupro.in');
select pg_temp.expect((select count(*) from public.subprojects) = 0, 'switched-off account sees nothing');

-- ------------------------------------------------------------ people rules (0017, 0018, 0020)
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.set_left((select id from public.profiles where email = 'kabir@acupro.in'), true)$$, 'member cannot move people to Left');
select pg_temp.blocked($$select public.set_member_team(auth.uid(), '22222222-0000-0000-0000-00000000000b')$$, 'member cannot change her own team');
select pg_temp.as_user('neha@acupro.in');
reset role; -- as the owner, so the trigger itself is tested, not table permissions
select pg_temp.blocked($$insert into public.team_members values ('22222222-0000-0000-0000-00000000000b', (select id from public.profiles where email = 'kabir@acupro.in'))$$,
  'a team member cannot be put in a second team');
select pg_temp.blocked($$insert into public.team_members values ('22222222-0000-0000-0000-00000000000b', (select id from public.profiles where email = 'vikram@acupro.in'))$$,
  'a partner is not added to a team: they are in every team');
select pg_temp.as_user('neha@acupro.in');
select public.set_member_team((select id from public.profiles where email = 'kabir@acupro.in'), '22222222-0000-0000-0000-00000000000b');
select pg_temp.expect((select array_agg(team_id) from public.team_members where user_id = (select id from public.profiles where email = 'kabir@acupro.in'))
  = array['22222222-0000-0000-0000-00000000000b'::uuid], 'set_member_team moves a team member to the new team');
select public.save_team('22222222-0000-0000-0000-00000000000a', 'Team A', (select id from public.profiles where email = 'arjun@acupro.in'),
  array[(select id from public.profiles where email = 'riya@acupro.in'), (select id from public.profiles where email = 'kabir@acupro.in')]);
select pg_temp.expect((select count(*) from public.team_members where user_id = (select id from public.profiles where email = 'kabir@acupro.in')) = 1,
  'saving a team moves a picked team member out of the old team');
select public.save_team('22222222-0000-0000-0000-00000000000b', 'Team B', (select id from public.profiles where email = 'meera@acupro.in'),
  array[(select id from public.profiles where email = 'sana@acupro.in'), (select id from public.profiles where email = 'arjun@acupro.in')]);
select pg_temp.expect((select count(*) from public.team_members where user_id = (select id from public.profiles where email = 'arjun@acupro.in')) >= 1,
  'a manager can be in several teams');
select pg_temp.blocked($$select public.set_user_level((select id from public.profiles where email = 'arjun@acupro.in'), 'member', true)$$,
  'a manager who leads a team cannot become a team member');
-- handover on leaving (0020): every open subproject and managed team goes to a named person, in one step
reset role;
-- Hands each open subproject of _who to _to, or to _alt where _to already holds the other role on it
-- (nobody may be both doer and reviewer), so the tests do not depend on exactly which local data exists.
create function pg_temp.items(_who text, _to text, _alt text default null) returns jsonb language sql as $f$
  select coalesce(jsonb_agg(jsonb_build_object('sub', id, 'to',
    case when _alt is not null and pg_temp.pid(_to) in (doer_id, reviewer_id) then pg_temp.pid(_alt) else pg_temp.pid(_to) end)), '[]')
  from public.subprojects
  where status <> 'closed' and pg_temp.pid(_who) in (doer_id, reviewer_id) $f$;
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.set_left(pg_temp.pid('sana@acupro.in'), true)$$, 'leaving without a handover is refused');
select pg_temp.blocked($$select public.hand_over_and_leave(auth.uid(), current_date, '[]', '[]')$$, 'admin cannot move herself to Left');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, '[]', '[]')$$,
  'every open subproject must be handed to someone');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, pg_temp.items('sana@acupro.in', 'meera@acupro.in'), '[]')$$,
  'a handover cannot make someone both doer and reviewer');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, pg_temp.items('sana@acupro.in', 'rohan@acupro.in'), '[]')$$,
  'work cannot go to someone who has left');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('meera@acupro.in'), current_date - 1, pg_temp.items('meera@acupro.in', 'arjun@acupro.in'), '[]')$$,
  'a manager cannot leave until each of their teams has a new manager');
select pg_temp.expect((select count(*) from public.subprojects where status <> 'closed' and doer_id = pg_temp.pid('sana@acupro.in')) > 0,
  'a refused handover changes nothing');
select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, pg_temp.items('sana@acupro.in', 'arjun@acupro.in'), '[]');
select pg_temp.expect(not exists (select 1 from public.subprojects where status <> 'closed' and pg_temp.pid('sana@acupro.in') in (doer_id, reviewer_id)),
  'the handover moves all of their open work');
select pg_temp.expect((select left_at <= now() and not active and last_day = current_date - 1 from public.profiles where email = 'sana@acupro.in'),
  'a past last working day switches access off at once');
select pg_temp.expect(not exists (select 1 from public.team_members where user_id = pg_temp.pid('sana@acupro.in')),
  'moving to Left takes the person out of their team');
select pg_temp.expect((select count(*) from public.activity_log where action = 'subproject.handover' and summary like '%from Sana Khan to Arjun Mehta') > 0,
  'each handed-over subproject is logged');
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('sana@acupro.in'), 'member', true)$$,
  'access cannot be switched back on for someone who has left');
select pg_temp.as_user('sana@acupro.in');
select pg_temp.expect((select count(*) from public.subprojects) = 0, 'someone who has left sees nothing');
select pg_temp.as_user('neha@acupro.in');
-- a manager leaving: their team gets the new manager picked in the same step
select public.hand_over_and_leave(pg_temp.pid('dev@acupro.in'), current_date - 1, pg_temp.items('dev@acupro.in', 'arjun@acupro.in', 'meera@acupro.in'),
  jsonb_build_array(jsonb_build_object('team', '22222222-0000-0000-0000-00000000000c', 'manager', pg_temp.pid('meera@acupro.in'))));
select pg_temp.expect((select manager_id from public.teams where id = '22222222-0000-0000-0000-00000000000c') = pg_temp.pid('meera@acupro.in'),
  'the new manager takes over the leaver''s team');
-- a future last day: access stays until that day is over, but no new work can be given
select public.hand_over_and_leave(pg_temp.pid('ishaan@acupro.in'), current_date + 7, pg_temp.items('ishaan@acupro.in', 'pooja@acupro.in'), '[]');
reset role;
select pg_temp.blocked($$select public.check_assignable(pg_temp.pid('ishaan@acupro.in'))$$, 'someone who is leaving cannot be given new work');
select pg_temp.as_user('ishaan@acupro.in');
select pg_temp.expect(public.my_role() = 'member', 'someone leaving keeps access until their last working day is over');
select pg_temp.as_user('neha@acupro.in');
select public.set_left(pg_temp.pid('sana@acupro.in'), false);
select pg_temp.expect((select active and left_at is null and last_day is null from public.profiles where email = 'sana@acupro.in'), 'bringing someone back restores access');

-- ------------------------------------------------------------ outsider sign-up
reset role;
insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'test.one@acuproconsulting.com', 'authenticated', 'authenticated'),
  (gen_random_uuid(), 'Test.Two@BB.Associates', 'authenticated', 'authenticated');
select pg_temp.expect((select count(*) from public.profiles where email in ('test.one@acuproconsulting.com', 'test.two@bb.associates') and role = 'member') = 2,
  'acuproconsulting.com and bb.associates accounts can sign up, as team members');
select pg_temp.expect(not exists (select 1 from public.team_members m join public.profiles p on p.id = m.user_id
  where p.email in ('test.one@acuproconsulting.com', 'test.two@bb.associates')), 'a new sign-in is in no team (Unassigned)');
select pg_temp.blocked($$insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'someone@acupro.in', 'authenticated', 'authenticated')$$,
  'the old sample domain acupro.in cannot sign up');
select pg_temp.blocked($$insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'someone@gmail.com', 'authenticated', 'authenticated')$$,
  'non-firm Google account cannot sign up');
-- One named outside address can be let in; its domain stays closed (2026-12-18).
update public.app_settings set allowed_emails = array['Owner.Test@Gmail.com'];
insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'owner.test@gmail.com', 'authenticated', 'authenticated');
select pg_temp.expect((select role from public.profiles where email = 'owner.test@gmail.com') = 'member',
  'an individually allowed Gmail can sign up (as a team member, until an admin changes the level)');
select pg_temp.blocked($$insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'someone.else@gmail.com', 'authenticated', 'authenticated')$$,
  'other Gmail accounts still cannot sign up');
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$update public.app_settings set allowed_emails = array['me@gmail.com']$$,
  'nobody can change the allowed list from the app');
select pg_temp.expect(not exists (select 1 from public.app_settings where 'me@gmail.com' = any (allowed_emails)), 'the allowed list is unchanged');
reset role;

-- The developer mark is a label: it gives no access, and nobody sets it from the app (2026-12-19).
update public.profiles set developer = true where email = 'riya@acupro.in';
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(public.my_role() = 'member', 'a developer keeps the access of their level');
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('kabir@acupro.in'), 'partner', true)$$, 'a developer who is a team member cannot manage people');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$update public.profiles set developer = true$$, 'nobody marks developers from the app, not even the admin');
reset role;
update public.profiles set developer = false where email = 'riya@acupro.in';

-- ---------------------------------------------------------------- project import (Excel)
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(jsonb_build_object('group', '33333333-0000-0000-0000-000000000001',
  'name', 'Sneaky project', 'team', '22222222-0000-0000-0000-00000000000a', 'close', '2027-03-31')))$$,
  'member cannot import projects');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect(public.import_projects(jsonb_build_array(
  jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', 'Imported audit FY 2027-28',
    'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31', 'renewal', '2028-04-30',
    'fee_basis', 'Fixed', 'fee_status', 'Final', 'fee', '150000'),
  jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', 'Imported GST FY 2027-28',
    'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31'))) = 2, 'admin imports two projects for a group');
select pg_temp.expect((select count(*) from public.projects p join public.subprojects s on s.project_id = p.id and s.is_billing
  where p.name in ('Imported audit FY 2027-28', 'Imported GST FY 2027-28')) = 2, 'each imported project gets Billing and archive');
select pg_temp.expect((select fee from public.projects where name = 'Imported audit FY 2027-28') = 150000, 'imported fee is kept');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(
  jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', 'Good row', 'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31'),
  jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', 'Bad row', 'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31', 'fee_basis', 'Weekly')))$$,
  'import refuses an unknown fee basis');
select pg_temp.expect(not exists (select 1 from public.projects where name = 'Good row'), 'a refused import adds nothing, not even the good rows');

-- Create project with its subprojects file, the way the form does it: create_project, then import_subprojects by code.
create temp table np on commit drop as
  select * from public.create_project('Form project FY 2027-28', '33333333-0000-0000-0000-000000000001',
    '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, 'Likely to change', null);
select pg_temp.expect((select fee_basis is null and fee_status = 'Likely to change' from np), 'a project can be created with no fee basis');
select pg_temp.expect(public.import_subprojects(jsonb_build_array(
  jsonb_build_object('code', (select code from np), 'name', 'GSTR-1 April', 'due', '2027-05-11'),
  jsonb_build_object('code', (select code from np), 'name', 'GSTR-3B April', 'due', '2027-05-20'))) = 2, 'the new project takes its subprojects file');
select pg_temp.expect((select count(*) from public.subprojects where project_id = (select id from np)) = 3, 'new project has the 2 subprojects plus Billing and archive');

-- Archive: closed more than a year ago -> only the admin and partners see it, and nobody else can change it.
reset role;
update public.projects set status = 'closed', closed_at = now() - interval '13 months' where code = 20015;
update public.projects set status = 'closed', closed_at = now() - interval '1 month' where code = 20021;
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(not exists (select 1 from public.projects where code = 20015), 'a team member cannot see a project archived for over a year');
select pg_temp.expect(not exists (select 1 from public.subprojects where code like '20015-%'), 'nor its subprojects');
select pg_temp.expect(not exists (select 1 from public.comments c join public.subprojects s on s.id = c.subproject_id where s.code like '20015-%'), 'nor its comments');
select pg_temp.expect(exists (select 1 from public.projects where code = 20021), 'a team member still sees a project closed last month');
select pg_temp.expect(exists (select 1 from public.subprojects where code like '20021-%'), 'and its subprojects');
reset role;
create temp table arch_sub on commit drop as
  select s.id from public.subprojects s join public.projects p on p.id = s.project_id where p.code = 20015 and s.status <> 'closed' limit 1;
grant select on arch_sub to authenticated;
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.rename_subproject((select id from arch_sub), 'Renamed')$$, 'a team member cannot change work in an archived project');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.expect(not exists (select 1 from public.projects where code = 20015), 'the team''s manager cannot see an archived project either');
select pg_temp.blocked($$select public.change_due((select id from arch_sub), current_date + 3)$$, 'the manager cannot change work in an archived project');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select public.is_archived(p) from public.projects p where code = 20015), 'the admin sees the archived project, marked archived');
select pg_temp.expect((select count(*) from public.subprojects where code like '20015-%') > 0, 'and its subprojects');
select pg_temp.expect(not (select public.is_archived(p) from public.projects p where code = 20021), 'a project closed last month is not archived yet');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect(exists (select 1 from public.projects where code = 20015), 'partners see the archive');

-- Team manager: a manager whose access is off stays the manager when the team is saved (bug fix 2026-12-17).
reset role;
update public.profiles set active = false where email = 'arjun@acupro.in';
create temp table team_a_members on commit drop as
  select coalesce(array_agg(user_id), '{}') as ids from public.team_members where team_id = '22222222-0000-0000-0000-00000000000a';
grant select on team_a_members to authenticated;
select pg_temp.as_user('neha@acupro.in');
select public.save_team('22222222-0000-0000-0000-00000000000a', 'Team A renamed', pg_temp.pid('arjun@acupro.in'), (select ids from team_a_members));
select pg_temp.expect((select name = 'Team A renamed' and manager_id = pg_temp.pid('arjun@acupro.in') from public.teams where id = '22222222-0000-0000-0000-00000000000a'),
  'a team can be saved while its manager''s access is off, and keeps that manager');
select pg_temp.expect((select count(*) from public.team_members where team_id = '22222222-0000-0000-0000-00000000000a') = (select coalesce(array_length(ids, 1), 0) from team_a_members),
  'saving the team keeps its members');
select pg_temp.blocked($$select public.save_team('22222222-0000-0000-0000-00000000000a', 'Team A', pg_temp.pid('riya@acupro.in'), '{}')$$,
  'a team member cannot be made a team manager');
select pg_temp.blocked($$select public.save_team('22222222-0000-0000-0000-00000000000a', '  ', pg_temp.pid('arjun@acupro.in'), '{}')$$,
  'a team needs a name');
select pg_temp.expect(public.save_team(null, 'Team Z', pg_temp.pid('arjun@acupro.in'), '{}') is not null,
  'a manager whose access is off can be picked for a new team (the list shows "access off")');

-- Firm-scale access rules and database counts (2026-12-17). The counts must follow each person's access:
-- a count over rows they can't see would leak how much work other teams have.
reset role;
create temp table truth on commit drop as
  select s.project_id, count(*) filter (where s.approval <> 'rejected') as live,
         count(*) filter (where s.approval <> 'rejected' and s.status = 'closed') as closed
  from public.subprojects s group by s.project_id;
grant select on truth to authenticated;
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect(not exists (select 1 from public.project_progress v full join truth t using (project_id)
    where v.live is distinct from t.live or v.closed is distinct from t.closed),
  'a partner''s project progress counts match every subproject');
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(not exists (select 1 from public.project_progress v where v.project_id not in (select id from public.projects)),
  'a member gets progress only for projects she can see');
select pg_temp.expect((select coalesce(sum(live), 0) from public.project_progress)
    = (select count(*) from public.subprojects where approval <> 'rejected'),
  'a member''s progress counts only the subprojects she can see');
select pg_temp.expect((select count(*) from public.open_work_by_person) <= (select count(*) from public.profiles),
  'open work by person is one row per person at most');
select pg_temp.expect(coalesce((select open from public.open_work_by_person where person_id = pg_temp.pid('riya@acupro.in')), 0)
    = (select count(*) from public.subprojects where status <> 'closed' and (doer_id = pg_temp.pid('riya@acupro.in') or reviewer_id = pg_temp.pid('riya@acupro.in'))),
  'a member''s own open work count matches her open subprojects');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select sum(open) from public.open_work_by_person)
    = (select count(*) from (select id, doer_id from public.subprojects where status <> 'closed' and doer_id is not null
                              union select id, reviewer_id from public.subprojects where status <> 'closed' and reviewer_id is not null) x),
  'the admin''s open work counts add up to every open assignment');
reset role;
select pg_temp.expect(not has_table_privilege('anon', 'public.project_progress', 'select')
    and not has_table_privilege('anon', 'public.open_work_by_person', 'select'),
  'signed-out visitors cannot read the counts');
select pg_temp.expect(not has_function_privilege('anon', 'public.my_team_project_ids()', 'execute'),
  'signed-out visitors cannot call the access helpers');

-- Unassigned work (no doer) must never let someone outside the team in. "Nobody is the doer" once made the
-- edit check come out as unknown instead of no, and an unknown check let the change through (review 2026-12-17).
reset role;
create temp table outside on commit drop as
  select p.id as project_id,
         (select s.id from public.subprojects s where s.project_id = p.id and s.status = 'not_started' order by s.seq limit 1) as open_sub,
         (select s.id from public.subprojects s where s.project_id = p.id and s.status = 'not_started' order by s.seq desc limit 1) as mine_sub
  from public.projects p
  where p.status = 'active' and p.close_requested_at is null
    and p.team_id not in (select team_id from public.team_members where user_id = pg_temp.pid('riya@acupro.in'))
    and p.team_id not in (select id from public.teams where manager_id = pg_temp.pid('riya@acupro.in'))
    and (select count(*) from public.subprojects s where s.project_id = p.id and s.status = 'not_started') >= 2
  order by p.code limit 1;
grant select on outside to authenticated;
select pg_temp.expect((select open_sub is not null and mine_sub is not null and open_sub <> mine_sub from outside),
  'test setup: a project outside Riya''s team with two open subprojects');
-- One subproject there is Riya's own (so she can see that one); the other has no doer and someone else reviews it.
update public.subprojects set doer_id = pg_temp.pid('riya@acupro.in'),
  reviewer_id = case when reviewer_id = pg_temp.pid('riya@acupro.in') then pg_temp.pid('vikram@acupro.in') else reviewer_id end
  where id = (select mine_sub from outside);
update public.subprojects set doer_id = null,
  reviewer_id = case when reviewer_id = pg_temp.pid('riya@acupro.in') or reviewer_id is null then pg_temp.pid('vikram@acupro.in') else reviewer_id end
  where id = (select open_sub from outside);
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(exists (select 1 from public.subprojects where id = (select mine_sub from outside))
    and not exists (select 1 from public.subprojects where id = (select open_sub from outside)),
  'a member sees her own subproject in another team''s project, not the unassigned one next to it');
select pg_temp.blocked($$select public.change_due((select open_sub from outside), date '2031-01-01')$$,
  'a member outside the team cannot move the due date of unassigned work');
select pg_temp.blocked($$select public.rename_subproject((select open_sub from outside), 'Renamed by an outsider')$$,
  'a member outside the team cannot rename unassigned work');
select pg_temp.blocked($$select public.reassign_subproject((select open_sub from outside), pg_temp.pid('riya@acupro.in'), null)$$,
  'a member outside the team cannot make herself the doer of unassigned work');
select pg_temp.blocked($$select public.act_on_subproject((select open_sub from outside), 'comment', null, null, 'outsider comment')$$,
  'a member cannot comment on unassigned work she cannot see, even with her own work in that project');
reset role;
select pg_temp.expect((select due <> date '2031-01-01' and name <> 'Renamed by an outsider' and doer_id is null
    from public.subprojects where id = (select open_sub from outside)),
  'the unassigned work is unchanged');
select pg_temp.expect(not exists (select 1 from public.comments where subproject_id = (select open_sub from outside) and body = 'outsider comment'),
  'no outsider comment was saved');

-- ---------------------------------------------------------------- proof uploads leave nothing behind (2026-12-17)
reset role;
create temp table up on commit drop as
  select s.id as sub, s.id::text || '/aaaa-unrecorded.pdf' as loose, s.id::text || '/bbbb-recorded.pdf' as kept
  from public.subprojects s join public.projects p on p.id = s.project_id
  where p.status = 'active' and s.status in ('not_started', 'in_progress')
    and p.team_id in (select team_id from public.team_members where user_id = pg_temp.pid('riya@acupro.in'))
  order by s.code limit 1;
grant select on up to authenticated;
select pg_temp.expect((select count(*) from up) = 1, 'test setup: an open subproject in Riya''s team');
update public.subprojects set doer_id = pg_temp.pid('riya@acupro.in'),
  reviewer_id = case when reviewer_id = pg_temp.pid('riya@acupro.in') then pg_temp.pid('vikram@acupro.in') else reviewer_id end
  where id = (select sub from up);
insert into storage.objects (bucket_id, name, owner_id) select 'proof', loose, pg_temp.pid('riya@acupro.in')::text from up;
insert into storage.objects (bucket_id, name, owner_id) select 'proof', kept, pg_temp.pid('riya@acupro.in')::text from up;
select pg_temp.as_user('riya@acupro.in');
select public.record_attachment((select sub from up), 'proof.pdf', (select kept from up));
select public.record_attachment((select sub from up), 'proof.pdf', (select kept from up));
select pg_temp.expect((select count(*) from public.attachments where storage_path = (select kept from up)) = 1,
  'recording the same proof file twice keeps one record');
select pg_temp.expect((select count(*) from public.activity_log where subproject_id = (select sub from up) and action = 'subproject.attach'
    and at > now() - interval '1 minute') = 1,
  'and logs it once');
-- Someone else cannot remove Riya's file, recorded or not (the storage API sets this flag before a delete).
select pg_temp.as_user('kabir@acupro.in');
select set_config('storage.allow_delete_query', 'true', true);
with gone as (delete from storage.objects where bucket_id = 'proof' and name in ((select loose from up), (select kept from up)) returning 1)
select pg_temp.expect((select count(*) from gone) = 0, 'nobody else can remove someone''s proof upload');
select pg_temp.as_user('riya@acupro.in');
select set_config('storage.allow_delete_query', 'true', true);
with gone as (delete from storage.objects where bucket_id = 'proof' and name = (select kept from up) returning 1)
select pg_temp.expect((select count(*) from gone) = 0, 'recorded proof cannot be removed, even by the person who uploaded it');
with gone as (delete from storage.objects where bucket_id = 'proof' and name = (select loose from up) returning 1)
select pg_temp.expect((select count(*) from gone) = 1, 'the uploader can remove her own unrecorded file (a failed upload cleans up)');
select set_config('storage.allow_delete_query', 'false', true);
-- Left-behind files: the admin can list them, nobody else.
reset role;
insert into storage.objects (bucket_id, name, owner_id, created_at)
  select 'proof', sub::text || '/cccc-left-behind.pdf', pg_temp.pid('riya@acupro.in')::text, now() - interval '2 hours' from up;
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select * from public.unrecorded_proof_files()$$, 'only the admin can list unrecorded proof files');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect(exists (select 1 from public.unrecorded_proof_files() where path like '%/cccc-left-behind.pdf'),
  'the admin sees an unrecorded file left behind');
select pg_temp.expect(not exists (select 1 from public.unrecorded_proof_files() where path like '%/bbbb-recorded.pdf'),
  'recorded files are not listed as left behind');

-- ---------------------------------------------------------------- Projects page list (project_list view, 2026-12-17)
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(
  (select array_agg(id order by id) from public.project_list) is not distinct from
  (select array_agg(id order by id) from public.projects where status in ('active', 'closed')),
  'the Projects list shows a member exactly the projects she may see');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect(
  (select array_agg(id order by id) from public.project_list) is not distinct from
  (select array_agg(id order by id) from public.projects where status in ('active', 'closed')),
  'and a partner every active and closed project');
reset role;
select pg_temp.expect(not exists (
    select 1 from public.project_list l join public.projects p on p.id = l.id
    where (l.tab = 'archive') <> public.is_archived(p)
       or l.tab <> case when public.is_archived(p) then 'archive' when p.status = 'closed' then 'closed'
                        when p.close_requested_at is not null then 'waiting' else 'active' end),
  'each project sits in the right tab (archive by the same rule as everywhere else)');
set local role anon;
select pg_temp.blocked($$select 1 from public.project_list limit 1$$, 'signed-out visitors cannot read the project list');
reset role;

-- ---------------------------------------------------------------- create project with subprojects: all or nothing
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.blocked($$select public.create_project_with_subprojects('All or nothing test', (select id from public.client_groups order by code limit 1),
    (select id from public.teams order by name limit 1), date '2027-03-31', null, null, null, null,
    '[{"name": "GSTR-1 April", "due": "2027-05-11"}, {"name": "No due date", "due": null}]'::jsonb)$$,
  'a project whose subprojects file has a bad row is refused');
select pg_temp.expect(not exists (select 1 from public.projects where name = 'All or nothing test'),
  'and no project is left behind without its subprojects');
select set_config('test.made', (public.create_project_with_subprojects('All or nothing test', (select id from public.client_groups order by code limit 1),
    (select id from public.teams order by name limit 1), date '2027-03-31', null, null, null, null,
    '[{"name": "GSTR-1 April", "due": "2027-05-11"}, {"name": "GSTR-3B April", "due": "2027-05-20"}]'::jsonb)).id::text, true);
select pg_temp.expect((select array_agg(seq order by seq) from public.subprojects where project_id = current_setting('test.made')::uuid) = array[101, 102, 103],
  'a good file creates the project with Billing and archive (101) plus its subprojects (102, 103)');
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.create_project_with_subprojects('Member made', (select id from public.client_groups order by code limit 1),
    (select id from public.teams order by name limit 1), date '2027-03-31', null, null, null, null, '[]'::jsonb)$$,
  'a member cannot create a project this way either');
reset role;

-- ---------------------------------------------------------------- no limit on subprojects per project (2026-12-17)
reset role;
create temp table big on commit drop as
  select id, code from public.projects where status = 'active' and close_requested_at is null order by code limit 1;
grant select on big to authenticated;
insert into public.subprojects (project_id, seq, code, name, due, category, created_by)
  select id, 999, code || '-999', 'Number 999', date '2027-06-30', 'non_statutory', pg_temp.pid('vikram@acupro.in') from big;
select pg_temp.as_user('vikram@acupro.in');
select public.import_subprojects((select jsonb_build_array(jsonb_build_object('code', code, 'name', 'After 999', 'due', '2027-07-31'),
                                                           jsonb_build_object('code', code, 'name', 'And again', 'due', '2027-08-31')) from big));
reset role;
select pg_temp.expect((select array_agg(code order by seq) from public.subprojects where project_id = (select id from big) and seq >= 999)
    = array[(select code from big) || '-999', (select code from big) || '-1000', (select code from big) || '-1001'],
  'a project keeps numbering past 999 (1000, 1001)');

rollback;
