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

-- Reads the whole log whoever is signed in (group changes are firm-wide entries only the admin reads in the app).
create function pg_temp.log_rows(_action text) returns setof public.activity_log language sql security definer as $f$
  select * from public.activity_log where action = _action $f$;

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
-- The message a refused statement gives; 'NOT REFUSED' if it went through.
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'NOT REFUSED';
exception when raise_exception then return sqlerrm;
end $$;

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
             ('20015-105', 'not_started', 'kabir@acupro.in', 'vikram@acupro.in'),
             ('20015-106', 'not_started', 'kabir@acupro.in', 'arjun@acupro.in'),
             ('20015-107', 'in_progress', 'riya@acupro.in', 'vikram@acupro.in'),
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
select pg_temp.blocked($$select public.create_project('Test project', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 50000)$$,
  'member cannot create projects');
-- allowed
select public.act_on_subproject((select id from public.subprojects where code = '20015-107'), 'submit', 'AA1', '14-06-2027', 'Filed late, interest paid');
select pg_temp.expect((select status from public.subprojects where code = '20015-107') = 'submitted', 'member submits her own filing');
select public.reassign_subproject((select id from public.subprojects where code = '20015-102'), null,
  (select id from public.profiles where email = 'vikram@acupro.in'));
select pg_temp.expect((select reviewer_id from public.subprojects where code = '20015-102') = (select id from public.profiles where email = 'vikram@acupro.in'),
  'member changes the reviewer on her own subproject (to the partner in her team)');
select pg_temp.blocked($$select public.reassign_subproject(pg_temp.sid('20015-102'), null, pg_temp.pid('kabir@acupro.in'))$$,
  'a team member cannot be the reviewer (2026-12-21)');
savepoint partner_doer;
select public.reassign_subproject(pg_temp.sid('20015-106'), pg_temp.pid('vikram@acupro.in'), pg_temp.pid('arjun@acupro.in'));
select pg_temp.expect((select doer_id = pg_temp.pid('vikram@acupro.in') from public.subprojects where code = '20015-106'), 'a partner can be the doer (2026-12-30)');
select pg_temp.blocked($$select public.reassign_subproject(pg_temp.sid('20015-106'), null, pg_temp.pid('vikram@acupro.in'))$$, 'but never the doer and reviewer of the same work');
rollback to savepoint partner_doer;
select pg_temp.blocked($$select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Bad reviewer', 'statutory', current_date + 10,
  auth.uid(), pg_temp.pid('kabir@acupro.in'))$$, 'new work cannot have a team member as reviewer');
select pg_temp.blocked($$select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Bad doer', 'statutory', current_date + 10,
  pg_temp.pid('neha@acupro.in'), pg_temp.pid('arjun@acupro.in'))$$, 'new work cannot have an admin as doer');
select pg_temp.blocked($$select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Same person', 'statutory', current_date + 10,
  pg_temp.pid('arjun@acupro.in'), pg_temp.pid('arjun@acupro.in'))$$, 'a senior cannot be both doer and reviewer of one subproject');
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
  (select id from public.profiles where email = 'arjun@acupro.in'));
select pg_temp.expect((select count(*) from public.subprojects where code in ('20015-102', '20015-107')
  and reviewer_id = (select id from public.profiles where email = 'arjun@acupro.in')) = 2, 'member can bulk-change the reviewer on her own work');
select public.reassign_many(array[pg_temp.sid('20015-102'), pg_temp.sid('20015-106')], null,
  (select id from public.profiles where email = 'vikram@acupro.in'));
select pg_temp.expect((select count(*) from public.subprojects where code in ('20015-102', '20015-106')
  and reviewer_id = (select id from public.profiles where email = 'vikram@acupro.in')) = 2, 'member bulk change can include a teammate''s work');
select pg_temp.blocked($$select public.reassign_subproject(pg_temp.sid('20015-102'), null,
  (select id from public.profiles where email = 'sana@acupro.in'))$$, 'member cannot give her work to someone in another team');
select pg_temp.blocked($$select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Test item', 'statutory', current_date + 10,
  auth.uid(), (select id from public.profiles where email = 'meera@acupro.in'))$$, 'member cannot ask a senior from another team to review');
select pg_temp.expect((select count(*) from public.team_people(array['22222222-0000-0000-0000-00000000000a'::uuid])) = 4,
  'member sees her own team''s people (Arjun, Kabir, Riya, and Vikram, the partner in Team A)');
select pg_temp.expect((select string_agg(full_name || ':' || role, ',' order by full_name) from public.team_people(array['22222222-0000-0000-0000-00000000000a'::uuid]))
  = 'Arjun Mehta:senior,Kabir Rao:member,Riya Shah:member,Vikram Nair:partner', 'the team''s people come with their level, for the doer and reviewer lists');
select pg_temp.expect((select count(*) from public.team_people(array['22222222-0000-0000-0000-00000000000b'::uuid])) = 0,
  'member cannot list another team''s people');
select pg_temp.blocked($$select public.act_on_subproject(pg_temp.sid('20019-101'), 'comment', null, null, 'hello')$$,
  'member cannot comment on another team''s work');
select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Form 27Q, Q1', 'statutory', '2027-07-31', auth.uid(),
  (select id from public.profiles where email = 'arjun@acupro.in'));
select pg_temp.expect((select approval from public.subprojects where name = 'Form 27Q, Q1') = 'approved', 'member''s new subproject is live at once (no approvals)');

-- ------------------------------------------------------------ reviewer: Arjun (a senior)
select pg_temp.as_user('arjun@acupro.in');
select public.act_on_subproject((select id from public.subprojects where code = '20015-107'), 'approve');
select pg_temp.expect((select status from public.subprojects where code = '20015-107') = 'closed', 'reviewer approves and closes');

-- ------------------------------------------------------------ senior: Arjun (Teams A and D)
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.expect(public.my_role() = 'senior', 'the manager level is now called senior, and Arjun keeps it');
select pg_temp.expect(not exists (select 1 from public.subprojects s join public.projects p on p.id = s.project_id
  where p.team_id not in ('22222222-0000-0000-0000-00000000000a', '22222222-0000-0000-0000-00000000000d')), 'senior sees only the teams he is in (A and D)');
select pg_temp.expect(exists (select 1 from public.subprojects where code like '20027-%'), 'senior in two teams sees his second team''s work');
select pg_temp.expect((select count(*) from public.subprojects where code like '20015-%') >= 8, 'senior sees all of his team''s work');
select pg_temp.expect(not exists (select 1 from public.activity_log where team_id not in ('22222222-0000-0000-0000-00000000000a', '22222222-0000-0000-0000-00000000000d')),
  'senior sees only his teams'' log');
select pg_temp.expect(exists (select 1 from public.activity_log where summary like 'Sent for review 20015-107%'), 'senior sees the member''s submission in the log');
select pg_temp.blocked($$select public.reassign_subproject(pg_temp.sid('20019-101'), auth.uid(), null)$$,
  'senior cannot reassign another team''s work');
select pg_temp.blocked($$select public.act_on_subproject(pg_temp.sid('20019-101'), 'not_applicable', null, null, 'x')$$,
  'senior cannot close another team''s work');
select pg_temp.blocked($$select public.create_project('Test project', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 50000)$$,
  'a senior cannot create a project, even for his own team (2026-12-30)');
select pg_temp.as_user('neha@acupro.in');
select public.create_project('Test project', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 50000);
select pg_temp.expect((select status from public.projects where name = 'Test project') = 'active', 'the admin''s new project is active at once (no approvals)');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.reassign_subproject(pg_temp.sid('20015-105'), null, pg_temp.pid('meera@acupro.in'))$$,
  'nobody borrows a reviewer from another team any more: work stays in the project''s team');
select pg_temp.blocked($$select public.reassign_subproject(pg_temp.sid('20015-105'), pg_temp.pid('sana@acupro.in'), null)$$,
  'nor a doer from another team');
select public.reassign_subproject(pg_temp.sid('20015-105'), auth.uid(), null);
select pg_temp.expect((select doer_id from public.subprojects where code = '20015-105') = auth.uid(), 'a senior can be the doer');
-- bulk change is all-or-nothing: 20015-103 has Arjun as reviewer, so making him doer fails and 20015-106 must not change
select pg_temp.blocked($$select public.reassign_many(array[pg_temp.sid('20015-106'), pg_temp.sid('20015-103')],
  (select id from public.profiles where email = 'arjun@acupro.in'), null)$$, 'bulk change with one bad row is refused');
select pg_temp.expect((select doer_id from public.subprojects where code = '20015-106') = (select id from public.profiles where email = 'kabir@acupro.in'),
  'nothing changed after the refused bulk change');
select public.act_on_subproject(pg_temp.sid('20015-106'), 'not_applicable', null, null, 'Not needed this quarter');
select pg_temp.expect((select date_filed from public.subprojects where code = '20015-106') = 'NA', 'not applicable sets date filed to NA');
select pg_temp.expect((select status from public.subprojects where code = '20015-106') = 'closed', 'not applicable closes the work (four statuses only)');
select public.act_on_subproject(pg_temp.sid('20015-106'), 'reopen');
select pg_temp.expect((select date_filed from public.subprojects where code = '20015-106') is null, 'reopening clears the NA date');
select pg_temp.blocked($$select public.act_on_subproject(pg_temp.sid('20015-103'), 'send_back', null, null, 'AVG')$$, 'a send-back reason like "AVG" is refused (P1-14)');
select pg_temp.blocked($$select public.act_on_subproject(pg_temp.sid('20015-103'), 'send_back', null, null, 'Fix the ITC 12')$$, 'a send-back reason of 14 characters is refused');
select pg_temp.blocked($$select public.act_on_subproject(pg_temp.sid('20015-103'), 'send_back', null, null, '      AVG          ')$$, 'spaces round a short reason do not count');
select pg_temp.blocked($$select public.act_on_subproject(pg_temp.sid('20015-103'), 'send_back', null, null, null)$$, 'a send-back needs a reason');
select pg_temp.expect((select status from public.subprojects where code = '20015-103') = 'submitted', 'refused send-backs leave the work with the reviewer');
select public.act_on_subproject(pg_temp.sid('20015-103'), 'send_back', null, null, 'Fix the ITC 123');
select pg_temp.expect((select body from public.comments where subproject_id = pg_temp.sid('20015-103') order by created_at desc, id desc limit 1) = 'Fix the ITC 123',
  'a reason of exactly 15 characters is accepted and kept as the comment the window shows');
select pg_temp.expect((select status from public.subprojects where code = '20015-103') = 'in_progress', 'sending back returns the work to work in progress');
select pg_temp.expect(not exists (select 1 from public.subprojects where status not in ('not_started', 'in_progress', 'submitted', 'closed')),
  'only the four statuses are in use');

-- ------------------------------------------------------------ partner: Vikram (Teams A and B only, 2026-12-21)
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect((select array_agg(distinct p.team_id order by p.team_id) from public.subprojects s join public.projects p on p.id = s.project_id)
  = array['22222222-0000-0000-0000-00000000000a', '22222222-0000-0000-0000-00000000000b']::uuid[], 'partner sees only the teams he is in (A and B)');
select pg_temp.expect((select array_agg(id order by id) from public.teams) = array['22222222-0000-0000-0000-00000000000a', '22222222-0000-0000-0000-00000000000b']::uuid[], 'partner lists only his own teams');
select pg_temp.expect(not exists (select 1 from public.projects where code in (20024, 20027)), 'partner sees no project of Teams C and D');
select pg_temp.expect(not exists (select 1 from public.activity_log where team_id in ('22222222-0000-0000-0000-00000000000c', '22222222-0000-0000-0000-00000000000d')), 'nor their log');
select pg_temp.expect((select count(*) from public.team_people(array['22222222-0000-0000-0000-00000000000c'::uuid])) = 0, 'nor their people');
select pg_temp.blocked($$select public.create_project('Partner, own team', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 50000)$$,
  'a partner cannot create a project, even for his own team (2026-12-30)');
select pg_temp.blocked($$select public.import_subprojects('[{"code": 20024, "name": "x", "due": "2027-01-01"}]')$$,
  'partner cannot import subprojects into another team''s project');
select pg_temp.blocked($$select public.change_due(pg_temp.sid('20024-102'), current_date + 3)$$, 'partner cannot change another team''s work');
select public.reassign_subproject(pg_temp.sid('20019-101'), null, auth.uid());
select pg_temp.expect((select reviewer_id from public.subprojects where code = '20019-101') = auth.uid(), 'a partner in the team can be the reviewer');
select public.reassign_subproject(pg_temp.sid('20019-101'), null, pg_temp.pid('meera@acupro.in'));
savepoint pd2;
select public.reassign_subproject(pg_temp.sid('20019-101'), auth.uid(), null);
select pg_temp.expect((select doer_id = auth.uid() from public.subprojects where code = '20019-101'), 'or the doer (2026-12-30)');
rollback to savepoint pd2;
select pg_temp.expect(not exists (select 1 from pg_proc where proname in ('decide_project', 'decide_subproject')), 'no approval functions exist');

-- ------------------------------------------------------------ admin: Neha
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select count(*) from public.activity_log) > 0, 'admin reads the whole log');
select pg_temp.blocked($$select public.act_on_subproject((select id from public.subprojects where code = '20019-102'), 'start')$$,
  'admin does no client work');
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('tara@acupro.in'), 'member', false)$$,
  'access cannot be switched off while the person still has open work');
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('arjun@acupro.in'), 'senior', false)$$,
  'a senior with open work cannot be switched off');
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
select public.create_group('Test Group One', 'Domestic Company');
select pg_temp.expect(exists (select 1 from public.client_groups where name = 'Test Group One' and category = 'Domestic Company' and code > 0),
  'admin creates a client group with a number and a category');
select pg_temp.blocked($$select public.create_group('test group one', 'Domestic Company')$$, 'group names are unique');
select public.create_project('Close test', (select id from public.client_groups where name = 'Test Group One'),
  '22222222-0000-0000-0000-00000000000a', '2027-03-31', '2027-04-01', 'Fixed', 'Final', 100000);
select pg_temp.expect(exists (select 1 from public.subprojects s join public.projects p on p.id = s.project_id
  where p.name = 'Close test' and s.is_billing and s.name = 'Billing and archive' and s.due = '2027-03-31'),
  'a new project starts with Billing and archive, due on the close date');
-- Every job has a doer and a reviewer (2026-12-21): none given means a random pick from the project's team.
select pg_temp.expect((select d.role in ('member', 'senior') and r.role in ('senior', 'partner') and d.id <> r.id
    and exists (select 1 from public.team_members where team_id = '22222222-0000-0000-0000-00000000000a' and user_id = d.id)
    and exists (select 1 from public.team_members where team_id = '22222222-0000-0000-0000-00000000000a' and user_id = r.id)
  from public.subprojects s join public.projects p on p.id = s.project_id
  join public.profiles d on d.id = s.doer_id join public.profiles r on r.id = s.reviewer_id
  where p.name = 'Close test' and s.is_billing), 'Billing and archive gets a doer and a reviewer at random, from the team, by the rules');
select pg_temp.expect(exists (select 1 from public.activity_log l join public.projects p on p.id = l.project_id
  where p.name = 'Close test' and l.action = 'subproject.random_pick' and l.summary like 'Picked at random for %-101 Billing and archive: doer %, reviewer %'
    and l.actor_id = auth.uid()), 'the random pick is logged, under the person whose action caused it');
select pg_temp.blocked($$select public.create_project('Bad dates', (select id from public.client_groups limit 1),
  '22222222-0000-0000-0000-00000000000a', '2027-03-31', '2027-01-01', null, null, null)$$, 'renewal date cannot be before the close date');
select public.import_subprojects(jsonb_build_array(jsonb_build_object(
  'code', (select code from public.projects where name = 'Close test'), 'name', 'Imported one', 'due', '2027-01-10')));
select pg_temp.expect(exists (select 1 from public.subprojects where name = 'Imported one' and doer_id is not null and reviewer_id is not null
    and doer_id <> reviewer_id),
  'admin imports subprojects; each gets a doer and a reviewer at random');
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
select pg_temp.expect(exists (select 1 from public.subprojects where name = 'Imported one'), 'team member sees her team''s imported work');
select public.reassign_subproject((select id from public.subprojects where name = 'Imported one'),
  pg_temp.pid('kabir@acupro.in'), pg_temp.pid('vikram@acupro.in'));
select public.reassign_subproject((select id from public.subprojects where name = 'Imported one'),
  auth.uid(), (select id from public.profiles where email = 'arjun@acupro.in'));
select pg_temp.expect((select doer_id from public.subprojects where name = 'Imported one') = auth.uid(),
  'team member changes the randomly picked doer and reviewer');
select pg_temp.blocked($$select public.import_subprojects('[]')$$, 'member cannot import');
select pg_temp.blocked($$select public.create_group('Member group', 'Domestic Company')$$, 'member cannot create a group');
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
-- the fee must be Final and an acknowledgement number given (2026-12-30)
reset role;
update public.projects set fee_status = 'Likely to change' where name = 'Close test';
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(pg_temp.refusal($$select public.request_close((select id from public.projects where name = 'Close test'), 'ITR 55')$$) like 'The fee must be Final%',
  'a project whose fee is not Final cannot be sent to close');
reset role;
update public.projects set fee_status = null where name = 'Close test';
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(pg_temp.refusal($$select public.request_close((select id from public.projects where name = 'Close test'), 'ITR 55')$$) like 'The fee must be Final%',
  'nor one with no fee status');
reset role;
update public.projects set fee_status = 'Final' where name = 'Close test';
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(pg_temp.refusal($$select public.request_close((select id from public.projects where name = 'Close test'))$$) = 'Enter the acknowledgement number.',
  'sending to close needs an acknowledgement number');
select pg_temp.expect(pg_temp.refusal($$select public.request_close((select id from public.projects where name = 'Close test'), '   ')$$) = 'Enter the acknowledgement number.',
  'spaces are not an acknowledgement number');
select pg_temp.blocked($$select public.request_close((select id from public.projects where name = 'Close test'), repeat('x', 101))$$,
  'an acknowledgement number over 100 letters is refused');
select pg_temp.blocked($$update public.projects set close_ack_no = 'x' where name = 'Close test'$$, 'nobody writes the number straight into the table');
select public.request_close((select id from public.projects where name = 'Close test'), '  ITR   55  ');
select pg_temp.expect((select close_ack_no = 'ITR 55' from public.projects where name = 'Close test')
  and exists (select 1 from public.activity_log where action = 'project.close_request' and summary like '%ack. no. ITR 55%'),
  'the acknowledgement number is kept, tidied, and logged');
select pg_temp.expect((select close_requested_at is not null and close_requested_by = auth.uid() from public.projects where name = 'Close test'),
  'a team member sends the project to the admin once every subproject is reviewed and closed');
select pg_temp.blocked($$select public.request_close((select id from public.projects where name = 'Close test'))$$,
  'it cannot be sent twice');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.decide_close((select id from public.projects where name = 'Close test'), true, null)$$,
  'a senior cannot close a project');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.blocked($$select public.decide_close((select id from public.projects where name = 'Close test'), true, null)$$,
  'a partner in the team cannot close a project either (2026-12-30)');
select pg_temp.blocked($$select public.decide_close((select id from public.projects where name = 'Close test'), false, 'Partner note')$$,
  'nor send it back');
select pg_temp.expect((select status = 'active' and close_requested_at is not null from public.projects where name = 'Close test'), 'and it still waits for the admin');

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
select public.request_close((select id from public.projects where name = 'Close test'), 'ACK-2');
select pg_temp.as_user('neha@acupro.in');
select public.decide_close((select id from public.projects where name = 'Close test'), true, null);
select pg_temp.expect((select status from public.projects where name = 'Close test') = 'closed'
  and (select close_ack_no from public.projects where name = 'Close test') = 'ACK-2', 'admin closes the project; it keeps the last acknowledgement number');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.blocked($$select public.act_on_subproject((select s.id from public.subprojects s join public.projects p on p.id = s.project_id
  where p.name = 'Close test' and s.is_billing), 'reopen')$$, 'nothing can be reopened in a closed project');
select pg_temp.blocked($$select public.act_on_subproject((select s.id from public.subprojects s join public.projects p on p.id = s.project_id
  where p.name = 'Close test' and s.is_billing), 'comment', null, null, 'late note')$$, 'a closed project takes no comments');
-- ------------------------------------------------------------ every job has a doer and a reviewer (2026-12-21)
select pg_temp.as_user('riya@acupro.in');
select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Random both', 'statutory', current_date + 9, null, null);
select pg_temp.expect((select doer_id is not null and reviewer_id is not null and doer_id <> reviewer_id from public.subprojects where name = 'Random both'),
  'the Add row left blank gets a doer and a reviewer at random');
select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Random reviewer', 'statutory', current_date + 9, auth.uid(), null);
select pg_temp.expect((select doer_id = auth.uid() and reviewer_id in (pg_temp.pid('arjun@acupro.in'), pg_temp.pid('vikram@acupro.in'))
    from public.subprojects where name = 'Random reviewer'), 'a doer given is kept; only the blank reviewer is picked (a senior or partner)');
select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Random doer', 'statutory', current_date + 9, null, pg_temp.pid('arjun@acupro.in'));
select pg_temp.expect((select reviewer_id = pg_temp.pid('arjun@acupro.in') and doer_id in (pg_temp.pid('riya@acupro.in'), pg_temp.pid('kabir@acupro.in'))
    from public.subprojects where name = 'Random doer'), 'a reviewer given is kept; the doer is never that same person');
select pg_temp.as_user('neha@acupro.in');
select count(*) from (select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Spread ' || g, 'statutory', current_date + 9, null, null)
  from generate_series(1, 40) g) x;
select pg_temp.expect((select count(distinct doer_id) >= 2 and count(distinct reviewer_id) = 2 from public.subprojects where name like 'Spread %'),
  'the pick is random: 40 jobs go to different people, not always the same one');
select pg_temp.expect(not exists (select 1 from public.subprojects s join public.profiles d on d.id = s.doer_id join public.profiles r on r.id = s.reviewer_id
    where s.name like 'Spread %' and (d.role not in ('member', 'senior') or r.role not in ('senior', 'partner') or d.id = r.id
      or d.id = pg_temp.pid('neha@acupro.in'))), 'random picks follow the doer and reviewer rules, and never pick the admin');
-- Someone with access off or leaving is never picked.
reset role;
update public.profiles set active = false where email = 'kabir@acupro.in';
select pg_temp.as_user('neha@acupro.in');
select count(*) from (select public.create_subproject('44444444-0000-0000-0000-000000020015', 'Off ' || g, 'statutory', current_date + 9, null, null)
  from generate_series(1, 15) g) x;
select pg_temp.expect(not exists (select 1 from public.subprojects where name like 'Off %' and pg_temp.pid('kabir@acupro.in') in (doer_id, reviewer_id)),
  'someone whose access is off is never picked');
reset role;
update public.profiles set active = true where email = 'kabir@acupro.in';
-- A team with nobody who can review: the work is refused with a clear reason, and nothing is half made.
select pg_temp.as_user('neha@acupro.in');
select set_config('test.lone', public.save_team(null, 'Lone team', array[pg_temp.pid('kabir@acupro.in')])::text, true);
select pg_temp.blocked($$select public.create_project('Nobody reviews', '33333333-0000-0000-0000-000000000001', current_setting('test.lone')::uuid,
  '2027-03-31', null, null, null, 50000)$$, 'a project whose team has no senior or partner is refused (nobody can review its Billing and archive)');
select pg_temp.expect(not exists (select 1 from public.projects where name = 'Nobody reviews'), 'and no project is left behind');
select public.set_in_team(pg_temp.pid('kabir@acupro.in'), current_setting('test.lone')::uuid, false);
-- Clearing a doer is not possible: the database picks again; with the pick switched off, the rule itself refuses.
reset role;
update public.subprojects set doer_id = null where name = 'Random both';
select pg_temp.expect((select doer_id is not null from public.subprojects where name = 'Random both'), 'clearing a doer gets a new one picked at random');
alter table public.subprojects disable trigger a_fill_blank_people;
select pg_temp.blocked($$update public.subprojects set reviewer_id = null where name = 'Random both'$$,
  'open work can never be left without a reviewer, even by the owner');
alter table public.subprojects enable trigger a_fill_blank_people;
select pg_temp.expect(not exists (select 1 from public.subprojects where status <> 'closed' and (doer_id is null or reviewer_id is null)),
  'no open job anywhere is without a doer and a reviewer');
select pg_temp.expect(not has_function_privilege('authenticated', 'public.fill_blank_people()', 'execute')
  and not has_function_privilege('anon', 'public.log_random_pick()', 'execute'), 'nobody can run the pick or its log by hand');

-- ------------------------------------------------------------ fee required, Edit project (2026-12-21)
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.create_project('No fee', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, null)$$,
  'a project cannot be created without a fee');
select pg_temp.blocked($$select public.create_project('Minus fee', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, -5)$$, 'a fee cannot be negative');
select set_config('test.ep', (public.create_project('Edit test', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, 'Likely to change', 50000)).id::text, true);
select pg_temp.as_user('arjun@acupro.in');
select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, renamed', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-04-30', '2028-04-30', 'Final', 75000);
select pg_temp.expect((select name = 'Edit test, renamed' and client_group_id = '33333333-0000-0000-0000-000000000002' and close_date = '2027-04-30' and renewal_date = '2028-04-30'
    and fee_status = 'Final' and fee = 75000 from public.projects where id = current_setting('test.ep')::uuid),
  'a senior in the team edits the project: name, group, dates, fee and fee status');
select pg_temp.expect((select due = '2027-04-30' from public.subprojects where project_id = current_setting('test.ep')::uuid and is_billing),
  'Billing and archive moves with the close date');
select pg_temp.expect((select count(*) = 1 and bool_and(summary like 'Edited project % Edit test, renamed: name "Edit test" → "Edit test, renamed", group %, close date 31-03-2027 → 30-04-2027 (Billing and archive moved too), renewal none → 30-04-2028, fee 50000 → 75000, fee status Likely to change → Final'
    and actor_id = auth.uid() and old_value->>'fee' = '50000.00') from public.activity_log where action = 'project.edit' and project_id = current_setting('test.ep')::uuid),
  'the edit is logged with what changed, old and new, under the person who made it');
select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, renamed', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-04-30', '2028-04-30', 'Final', 75000);
select pg_temp.expect((select count(*) = 1 from public.activity_log where action = 'project.edit' and project_id = current_setting('test.ep')::uuid),
  'saving with no change adds nothing to the log');
select public.change_due((select id from public.subprojects where project_id = current_setting('test.ep')::uuid and is_billing), '2027-05-05');
select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, renamed', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 75000);
select pg_temp.expect((select due = '2027-05-05' from public.subprojects where project_id = current_setting('test.ep')::uuid and is_billing),
  'a Billing and archive date set by hand is left alone when the close date changes');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', null)$$, 'an edit cannot remove the fee');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', -1)$$, 'an edit cannot make the fee negative');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, ' ', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 1)$$, 'an edit cannot blank the name');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', null, null, 'Final', 1)$$, 'an edit cannot remove the close date');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', '2027-01-01', 'Final', 1)$$, 'an edit cannot put renewal before close');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Maybe', 1)$$, 'an edit refuses an unknown fee status');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', gen_random_uuid(), '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 1)$$, 'an edit refuses an unknown group');
select pg_temp.blocked($$select public.edit_project('44444444-0000-0000-0000-000000020024', 'x', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000c', '2027-05-31', null, 'Final', 1)$$,
  'a senior cannot edit another team''s project');
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'Member edit', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 1)$$,
  'a team member cannot edit a project');
select pg_temp.as_user('vikram@acupro.in');
select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, partner', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 80000);
select pg_temp.expect((select name = 'Edit test, partner' and fee = 80000 from public.projects where id = current_setting('test.ep')::uuid),
  'a partner in the team edits the project');
select pg_temp.blocked($$select public.edit_project('44444444-0000-0000-0000-000000020024', 'x', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000c', '2027-05-31', null, 'Final', 1)$$,
  'a partner cannot edit a project of a team he is not in');
select pg_temp.as_user('neha@acupro.in');
select public.edit_project('44444444-0000-0000-0000-000000020024', 'Controllership FY 2027-28', '33333333-0000-0000-0000-000000000004', '22222222-0000-0000-0000-00000000000c', '2028-03-31', null, 'Final', 310000);
select pg_temp.expect((select fee = 310000 from public.projects where code = 20024), 'the admin edits any team''s project');
select pg_temp.blocked($$select public.edit_project((select id from public.projects where name = 'Close test'), 'x', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 1)$$,
  'a closed project cannot be edited');
reset role;
update public.projects set close_requested_at = now() where id = current_setting('test.ep')::uuid;
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 1)$$,
  'a project waiting to close cannot be edited');
reset role;
update public.projects set close_requested_at = null where id = current_setting('test.ep')::uuid;
select pg_temp.blocked($$insert into public.projects (name, client_group_id, team_id, status, created_by) values ('Raw insert', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', 'active', pg_temp.pid('neha@acupro.in'))$$,
  'the database itself refuses a project with no fee');
select pg_temp.expect(not exists (select 1 from public.projects where fee is null), 'every project has a fee');
select pg_temp.expect(not has_function_privilege('anon', 'public.edit_project(uuid, text, uuid, uuid, date, date, text, numeric, text)', 'execute'),
  'signed-out visitors cannot edit projects');

-- ------------------------------------------------------------ Edit project moves a project to another team (question 48, 2026-12-22)
-- test.ep is in Team A. Kabir (member) and Vikram (partner) are in Team A only; Arjun (senior) is in Teams A and D,
-- whose other people are Ishaan and Pooja (members). So in Team D only Arjun can review.
select pg_temp.as_user('arjun@acupro.in');
select set_config('test.mv1', (public.create_subproject(current_setting('test.ep')::uuid, 'Move: both leave', 'statutory', '2027-04-15',
  pg_temp.pid('kabir@acupro.in'), pg_temp.pid('vikram@acupro.in'))).id::text, true);
select set_config('test.mv2', (public.create_subproject(current_setting('test.ep')::uuid, 'Move: reviewer stays', 'statutory', '2027-04-16',
  pg_temp.pid('kabir@acupro.in'), pg_temp.pid('arjun@acupro.in'))).id::text, true);
select set_config('test.mv4', (public.create_subproject(current_setting('test.ep')::uuid, 'Move: doer is the only reviewer', 'statutory', '2027-04-18',
  pg_temp.pid('arjun@acupro.in'), pg_temp.pid('vikram@acupro.in'))).id::text, true);
select set_config('test.mv3', (public.create_subproject(current_setting('test.ep')::uuid, 'Move: closed', 'statutory', '2027-04-17',
  pg_temp.pid('kabir@acupro.in'), pg_temp.pid('vikram@acupro.in'))).id::text, true);
reset role;
update public.subprojects set status = 'closed' where id = current_setting('test.mv3')::uuid;
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, partner', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000b', '2027-05-31', null, 'Final', 80000)$$,
  'a senior cannot move a project to a team he is not in');
select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, partner', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000d', '2027-05-31', null, 'Final', 80000);
select pg_temp.expect((select team_id = '22222222-0000-0000-0000-00000000000d' from public.projects where id = current_setting('test.ep')::uuid),
  'a senior in both teams moves the project with Edit project');
select pg_temp.expect((select bool_and(exists (select 1 from public.team_members m where m.team_id = '22222222-0000-0000-0000-00000000000d' and m.user_id = s.doer_id)
                               and s.reviewer_id = pg_temp.pid('arjun@acupro.in') and s.doer_id <> s.reviewer_id)
    from public.subprojects s where s.project_id = current_setting('test.ep')::uuid and s.status <> 'closed'),
  'all open work now has a doer and a reviewer from the new team (Arjun, the only one who can review there)');
select pg_temp.expect((select reviewer_id = pg_temp.pid('arjun@acupro.in') and doer_id in (pg_temp.pid('ishaan@acupro.in'), pg_temp.pid('pooja@acupro.in'))
    from public.subprojects where id = current_setting('test.mv2')::uuid), 'a reviewer who is in the new team stays; only the doer is picked again');
select pg_temp.expect((select reviewer_id = pg_temp.pid('arjun@acupro.in') and doer_id in (pg_temp.pid('ishaan@acupro.in'), pg_temp.pid('pooja@acupro.in'))
    from public.subprojects where id = current_setting('test.mv4')::uuid),
  'a doer who is the new team''s only possible reviewer is moved to reviewer, with a new doer, instead of refusing the move');
select pg_temp.expect((select doer_id = pg_temp.pid('kabir@acupro.in') and reviewer_id = pg_temp.pid('vikram@acupro.in')
    from public.subprojects where id = current_setting('test.mv3')::uuid), 'closed work keeps its people when the project moves');
select pg_temp.expect((select count(*) = 1 and bool_and(summary like '%team Team A → Team D (% open subproject% given people from the new team)%'
                                                        and team_id = '22222222-0000-0000-0000-00000000000d')
    from public.activity_log where action = 'project.edit' and project_id = current_setting('test.ep')::uuid and summary like '%team Team A%'),
  'the move is logged under the new team, with how many open subprojects got new people');
select pg_temp.expect((select count(*) = 1 and bool_and(team_id = '22222222-0000-0000-0000-00000000000a' and summary like 'Moved project % to Team D')
    from public.activity_log where action = 'project.move' and project_id = current_setting('test.ep')::uuid),
  'the old team''s log says where the project went');
select pg_temp.expect((select count(*) >= 1 from public.activity_log where action = 'subproject.random_pick' and subproject_id = current_setting('test.mv1')::uuid),
  'each new person picked for moved work is logged');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 80000)$$,
  'a partner who is not in the project''s new team cannot edit or move it back');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, partner', '33333333-0000-0000-0000-000000000002', current_setting('test.lone')::uuid, '2027-05-31', null, 'Final', 80000)$$,
  'a move to a team with nobody who can review is refused');
select pg_temp.expect((select team_id = '22222222-0000-0000-0000-00000000000d' from public.projects where id = current_setting('test.ep')::uuid)
    and (select reviewer_id = pg_temp.pid('arjun@acupro.in') from public.subprojects where id = current_setting('test.mv1')::uuid),
  'a refused move changes nothing');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'x', '33333333-0000-0000-0000-000000000002', gen_random_uuid(), '2027-05-31', null, 'Final', 1)$$,
  'an edit refuses an unknown team');
select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, partner', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 80000);
select pg_temp.expect((select team_id = '22222222-0000-0000-0000-00000000000a' from public.projects where id = current_setting('test.ep')::uuid),
  'the admin moves a project to any team');
select pg_temp.expect(not exists (select 1 from public.subprojects s where s.project_id = current_setting('test.ep')::uuid and s.status <> 'closed'
    and not exists (select 1 from public.team_members m where m.team_id = '22222222-0000-0000-0000-00000000000a' and m.user_id = s.reviewer_id)),
  'moved back, open work still has people from the project''s team');

-- ------------------------------------------------------------ projects made in the app are numbered from 4000 (2026-12-22)
select set_config('test.n1', (public.create_project('Number test', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 1000)).code::text, true);
select pg_temp.expect(current_setting('test.n1')::int between 4000 and 19999, 'a new project gets a number from 4000, not 20000');
-- A number already taken (an imported firm code) is skipped.
reset role;
insert into public.projects (code, name, client_group_id, team_id, status, created_by, fee)
values (current_setting('test.n1')::int + 1, 'Imported with that number', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', 'active', pg_temp.pid('neha@acupro.in'), 1);
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((public.create_project('Number test 2', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 1000)).code
    = current_setting('test.n1')::int + 2, 'a number already used by an imported project is skipped');
select pg_temp.expect(not has_function_privilege('authenticated', 'public.next_project_code()', 'execute'), 'nobody runs the number counter by hand');

-- ------------------------------------------------------------ client groups: edit, deactivate, new categories (P1-05, P1-05A)
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.create_group('Old style group', 'LLP')$$, 'a new group cannot use an old legal-form category');
select pg_temp.blocked($$select public.create_group('No category group', '')$$, 'a new group needs a category');
select public.create_group('Cat ' || c, c) from unnest(array['Multinational Corporation', 'Start-up', 'Domestic Company', 'Individual', 'Internal']) c;
select pg_temp.expect((select count(*) = 5 from public.client_groups where name like 'Cat %'), 'the admin creates groups in each of the five new categories');
select pg_temp.as_user('vikram@acupro.in');
select set_config('test.cg', (select id::text from public.client_groups where name = 'Cat Multinational Corporation'), true);
select set_config('test.cgcode', (select code::text from public.client_groups where name = 'Cat Multinational Corporation'), true);
select public.edit_group(current_setting('test.cg')::uuid, 'Cat Renamed', 'Start-up');
select pg_temp.expect((select name = 'Cat Renamed' and category = 'Start-up' and code::text = current_setting('test.cgcode') from public.client_groups where id = current_setting('test.cg')::uuid),
  'a partner edits a group''s name and category; its number stays');
select pg_temp.expect((select count(*) = 1 and bool_and(summary like 'Edited group % Cat Renamed: name Cat Multinational Corporation → Cat Renamed, category Multinational Corporation → Start-up'
    and actor_id = auth.uid() and old_value->>'category' = 'Multinational Corporation' and new_value->>'category' = 'Start-up')
    from pg_temp.log_rows('group.edit')), 'the edit is logged with old and new values');
select public.edit_group(current_setting('test.cg')::uuid, 'Cat Renamed', 'Start-up');
select pg_temp.expect((select count(*) = 1 from pg_temp.log_rows('group.edit')), 'saving a group with no change adds nothing to the log');
select pg_temp.blocked($$select public.edit_group(current_setting('test.cg')::uuid, 'Cat Renamed', 'Private limited company')$$, 'an edit cannot put back an old category');
select pg_temp.blocked($$select public.edit_group(current_setting('test.cg')::uuid, '  ', 'Start-up')$$, 'an edit cannot blank the name');
select pg_temp.blocked($$select public.edit_group(current_setting('test.cg')::uuid, 'abc group', 'Start-up')$$, 'an edit cannot take another group''s name');
select pg_temp.blocked($$select public.edit_group(gen_random_uuid(), 'x', 'Start-up')$$, 'an edit refuses an unknown group');
select public.edit_group('33333333-0000-0000-0000-000000000004', 'Sunrise Textiles', 'Domestic Company');
select pg_temp.expect((select category = 'Domestic Company' from public.client_groups where code = 5004), 'a group with an old category is moved to a new one by editing it');
select pg_temp.blocked($$select public.set_group_active('33333333-0000-0000-0000-000000000001', false)$$, 'a group with active projects cannot be deactivated');
select pg_temp.expect((select active from public.client_groups where code = 5001), 'and it stays active');
do $$ begin
  perform public.set_group_active('33333333-0000-0000-0000-000000000004', false);
  raise exception 'FAIL  Sunrise was deactivated with active projects';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  if sqlerrm not like 'This group has % active project% (% in teams you are not in). Close % first.' then
    raise exception 'FAIL  the refusal should say some projects are in other teams: %', sqlerrm;
  end if;
  raise notice 'PASS  a partner is told when the active projects are in teams he is not in (%)', sqlerrm;
end $$;
select pg_temp.as_user('vikram@acupro.in');
reset role;
insert into public.projects (name, client_group_id, team_id, status, created_by, fee, closed_at)
values ('Closed for deactivation', current_setting('test.cg')::uuid, '22222222-0000-0000-0000-00000000000a', 'closed', pg_temp.pid('neha@acupro.in'), 1000, now());
select pg_temp.as_user('vikram@acupro.in');
select public.set_group_active(current_setting('test.cg')::uuid, false);
select pg_temp.expect((select not active and deactivated_at is not null from public.client_groups where id = current_setting('test.cg')::uuid),
  'a group whose projects are all closed can be deactivated');
select pg_temp.expect((select count(*) = 1 and bool_and(summary like 'Deactivated group % Cat Renamed' and actor_id = auth.uid()) from pg_temp.log_rows('group.deactivate')),
  'deactivating is logged');
select pg_temp.blocked($$select public.set_group_active(current_setting('test.cg')::uuid, false)$$, 'a deactivated group cannot be deactivated again');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.create_project('Into inactive', current_setting('test.cg')::uuid, '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 1000)$$,
  'no project can be created for a deactivated group');
select pg_temp.blocked($$select public.create_project('Into Old Mills', '33333333-0000-0000-0000-000000000005', '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 1000)$$,
  'Old Mills, deactivated in the sample data, takes no projects');
select pg_temp.blocked($$select public.edit_project(current_setting('test.ep')::uuid, 'Edit test, partner', current_setting('test.cg')::uuid, '22222222-0000-0000-0000-00000000000a', '2027-05-31', null, 'Final', 80000)$$,
  'a project cannot be moved into a deactivated group');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(jsonb_build_object('name', 'Imported inactive', 'group', current_setting('test.cg'), 'team', '22222222-0000-0000-0000-00000000000a', 'close', '2027-03-31', 'fee', '1000')))$$,
  'an import cannot add a project to a deactivated group');
select pg_temp.expect(not exists (select 1 from public.projects where name in ('Into inactive', 'Into Old Mills', 'Imported inactive')), 'none of the refused projects exists');
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.edit_group(current_setting('test.cg')::uuid, 'Member edit', 'Start-up')$$, 'a team member cannot edit a group');
select pg_temp.blocked($$select public.set_group_active(current_setting('test.cg')::uuid, true)$$, 'a team member cannot reactivate a group');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.edit_group(current_setting('test.cg')::uuid, 'Senior edit', 'Start-up')$$, 'a senior cannot edit a group');
select pg_temp.blocked($$select public.set_group_active('33333333-0000-0000-0000-000000000005', true)$$, 'a senior cannot reactivate a group');
select pg_temp.as_user('neha@acupro.in');
select public.set_group_active(current_setting('test.cg')::uuid, true);
select pg_temp.expect((select active and deactivated_at is null from public.client_groups where id = current_setting('test.cg')::uuid), 'the admin reactivates the group');
select pg_temp.expect(exists (select 1 from pg_temp.log_rows('group.reactivate') where actor_id = auth.uid()), 'reactivating is logged');
select pg_temp.expect((public.create_project('Back in use', current_setting('test.cg')::uuid, '22222222-0000-0000-0000-00000000000a', '2027-03-31', null, null, null, 0)).id is not null,
  'a reactivated group takes projects again (an internal project may have a zero fee)');
select pg_temp.expect(not has_function_privilege('anon', 'public.edit_group(uuid, text, text)', 'execute')
    and not has_function_privilege('anon', 'public.set_group_active(uuid, boolean)', 'execute'), 'signed-out visitors cannot edit or deactivate groups');
reset role;
select pg_temp.expect(exists (select 1 from pg_indexes where indexname = 'activity_log_subproject_at'), 'a subproject''s own log has an index (P1-19)');

-- ------------------------------------------------------------ switched-off account
select pg_temp.as_user('tara@acupro.in');
select pg_temp.expect((select count(*) from public.subprojects) = 0, 'switched-off account sees nothing');

-- ------------------------------------------------------------ people rules (0017, 0018, 0020; teams 2026-12-21)
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.set_left((select id from public.profiles where email = 'kabir@acupro.in'), true)$$, 'member cannot move people to Left');
select pg_temp.blocked($$select public.set_in_team(auth.uid(), '22222222-0000-0000-0000-00000000000b', true)$$, 'member cannot put herself in a team');
select pg_temp.blocked($$select public.save_team('22222222-0000-0000-0000-00000000000a', 'Team A', '{}')$$, 'member cannot change a team');
reset role; -- as the owner, so the trigger itself is tested, not table permissions
select pg_temp.blocked($$insert into public.team_members values ('22222222-0000-0000-0000-00000000000b', pg_temp.pid('neha@acupro.in'))$$,
  'an admin is not put in a team: admins are in every team');
select pg_temp.blocked($$insert into public.team_members values ('22222222-0000-0000-0000-00000000000b', pg_temp.pid('rohan@acupro.in'))$$,
  'someone who has left is not put in a team');
select pg_temp.as_user('neha@acupro.in');
select public.set_in_team(pg_temp.pid('kabir@acupro.in'), '22222222-0000-0000-0000-00000000000b', true);
select pg_temp.expect((select array_agg(team_id order by team_id) from public.team_members where user_id = pg_temp.pid('kabir@acupro.in'))
  = array['22222222-0000-0000-0000-00000000000a', '22222222-0000-0000-0000-00000000000b']::uuid[], 'a team member can be in several teams (Kabir in A and B)');
select public.set_in_team(pg_temp.pid('kabir@acupro.in'), '22222222-0000-0000-0000-00000000000b', true);
select pg_temp.expect((select count(*) from public.team_members where user_id = pg_temp.pid('kabir@acupro.in')) = 2, 'adding someone twice keeps one membership');
select pg_temp.expect(exists (select 1 from public.activity_log where action like 'team.%' and summary like '%Kabir Rao%'), 'team changes are logged');
select pg_temp.blocked($$select public.set_in_team(pg_temp.pid('neha@acupro.in'), '22222222-0000-0000-0000-00000000000b', true)$$, 'the admin cannot put an admin in a team');
select public.set_in_team(pg_temp.pid('vikram@acupro.in'), '22222222-0000-0000-0000-00000000000c', true);
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect(exists (select 1 from public.projects where team_id = '22222222-0000-0000-0000-00000000000c'), 'a partner put in a team sees that team''s work at once');
select pg_temp.as_user('neha@acupro.in');
select public.set_in_team(pg_temp.pid('vikram@acupro.in'), '22222222-0000-0000-0000-00000000000c', false);
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect(not exists (select 1 from public.projects where team_id = '22222222-0000-0000-0000-00000000000c'), 'and stops seeing it once taken out');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('arjun@acupro.in'), 'member', true)$$,
  'a senior who reviews open work cannot become a team member (they could no longer review it)');
savepoint riya_partner;
select public.set_user_level(pg_temp.pid('riya@acupro.in'), 'partner', true);
select pg_temp.expect((select role from public.profiles where email = 'riya@acupro.in') = 'partner', 'a team member who does open work can become a partner and keeps it (2026-12-30)');
rollback to savepoint riya_partner;
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('vikram@acupro.in'), 'member', true)$$,
  'a partner who reviews open work cannot become a team member');
select public.set_user_level(pg_temp.pid('pooja@acupro.in'), 'senior', true);
select pg_temp.expect((select role from public.profiles where email = 'pooja@acupro.in') = 'senior'
  and exists (select 1 from public.team_members where user_id = pg_temp.pid('pooja@acupro.in')), 'a team member becomes a senior and stays in her team');
select public.set_user_level(pg_temp.pid('pooja@acupro.in'), 'member', true);
-- handover on leaving (0020): every open subproject goes to a named person in the project's team, in one step
reset role;
-- Hands each open subproject of _who to the first of _to who may hold that row (in the project's team, the right
-- level, not already holding the other position), or to the first of _to when none may: the refused-handover tests
-- name one person on purpose. So the tests do not depend on exactly which local data exists.
create function pg_temp.items(_who text, variadic _to text[]) returns jsonb language sql as $f$
  select coalesce(jsonb_agg(jsonb_build_object('sub', s.id, 'to', coalesce((
    select p.id from unnest(_to) with ordinality c(email, n) join public.profiles p on p.email = c.email
    where exists (select 1 from public.team_members m where m.team_id = pr.team_id and m.user_id = p.id)
      and p.id is distinct from (case when s.doer_id = pg_temp.pid(_who) then s.reviewer_id else s.doer_id end)
      and (case when s.doer_id = pg_temp.pid(_who) then p.role in ('member', 'senior', 'partner') else p.role in ('senior', 'partner') end)
    order by c.n limit 1), pg_temp.pid(_to[1])))), '[]')
  from public.subprojects s join public.projects pr on pr.id = s.project_id
  where s.status <> 'closed' and pg_temp.pid(_who) in (s.doer_id, s.reviewer_id) $f$;
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.set_left(pg_temp.pid('sana@acupro.in'), true)$$, 'leaving without a handover is refused');
select pg_temp.blocked($$select public.hand_over_and_leave(auth.uid(), current_date, '[]')$$, 'admin cannot move herself to Left');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, '[]')$$,
  'every open subproject must be handed to someone');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, pg_temp.items('sana@acupro.in', 'meera@acupro.in'))$$,
  'a handover cannot make someone both doer and reviewer');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, pg_temp.items('sana@acupro.in', 'rohan@acupro.in'))$$,
  'work cannot go to someone who has left');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, pg_temp.items('sana@acupro.in', 'neha@acupro.in'))$$,
  'work cannot go to an admin');
select pg_temp.blocked($$select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, pg_temp.items('sana@acupro.in', 'riya@acupro.in'))$$,
  'work cannot go to someone outside the project''s team');
select pg_temp.expect((select count(*) from public.subprojects where status <> 'closed' and doer_id = pg_temp.pid('sana@acupro.in')) > 0,
  'a refused handover changes nothing');
select public.hand_over_and_leave(pg_temp.pid('sana@acupro.in'), current_date - 1, pg_temp.items('sana@acupro.in', 'kabir@acupro.in'));
select pg_temp.expect(not exists (select 1 from public.subprojects where status <> 'closed' and pg_temp.pid('sana@acupro.in') in (doer_id, reviewer_id)),
  'the handover moves all of their open work (to Kabir, who is in Team B too)');
select pg_temp.expect((select left_at <= now() and not active and last_day = current_date - 1 from public.profiles where email = 'sana@acupro.in'),
  'a past last working day switches access off at once');
select pg_temp.expect(not exists (select 1 from public.team_members where user_id = pg_temp.pid('sana@acupro.in')),
  'moving to Left takes the person out of every team');
select pg_temp.expect((select count(*) from public.activity_log where action = 'subproject.handover' and summary like '%from Sana Khan to Kabir Rao') > 0,
  'each handed-over subproject is logged');
select pg_temp.blocked($$select public.set_user_level(pg_temp.pid('sana@acupro.in'), 'member', true)$$,
  'access cannot be switched back on for someone who has left');
select pg_temp.as_user('sana@acupro.in');
select pg_temp.expect((select count(*) from public.subprojects) = 0, 'someone who has left sees nothing');
select pg_temp.as_user('neha@acupro.in');
-- a senior leaving: each row goes to a partner or senior in that project's team (Arjun is put in Team C for this)
select public.set_in_team(pg_temp.pid('arjun@acupro.in'), '22222222-0000-0000-0000-00000000000c', true);
select public.hand_over_and_leave(pg_temp.pid('dev@acupro.in'), current_date - 1, pg_temp.items('dev@acupro.in', 'vikram@acupro.in', 'arjun@acupro.in', 'pooja@acupro.in'));
select pg_temp.expect(not exists (select 1 from public.subprojects where status <> 'closed' and pg_temp.pid('dev@acupro.in') in (doer_id, reviewer_id)),
  'a senior''s work is handed over in one step');
select pg_temp.expect(not exists (select 1 from public.subprojects where doer_id = reviewer_id), 'nobody is both doer and reviewer anywhere');
-- a future last day: access stays until that day is over, but no new work can be given
select public.hand_over_and_leave(pg_temp.pid('ishaan@acupro.in'), current_date + 7, pg_temp.items('ishaan@acupro.in', 'pooja@acupro.in'));
reset role;
select pg_temp.blocked($$select public.check_pick('22222222-0000-0000-0000-00000000000d', pg_temp.pid('ishaan@acupro.in'), 'doer')$$, 'someone who is leaving cannot be given new work');
select pg_temp.blocked($$select public.check_pick('22222222-0000-0000-0000-00000000000d', pg_temp.pid('neha@acupro.in'), 'doer')$$, 'the admin cannot be given work');
select pg_temp.as_user('ishaan@acupro.in');
select pg_temp.expect(public.my_role() = 'member', 'someone leaving keeps access until their last working day is over');
select pg_temp.blocked($$select public.check_pick('22222222-0000-0000-0000-00000000000d', pg_temp.pid('pooja@acupro.in'), 'doer')$$, 'nobody can call the role check directly');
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
  'name', 'Sneaky project', 'team', '22222222-0000-0000-0000-00000000000a', 'close', '2027-03-31', 'fee', '1000')))$$,
  'member cannot import projects');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect(public.import_projects(jsonb_build_array(
  jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', 'Imported audit FY 2027-28',
    'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31', 'renewal', '2028-04-30',
    'fee_basis', 'Fixed', 'fee_status', 'Final', 'fee', '150000'),
  jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', 'Imported GST FY 2027-28',
    'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31', 'fee', '60000'))) = 2, 'admin imports two projects for a group');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(jsonb_build_object('group', '33333333-0000-0000-0000-000000000001',
  'name', 'Imported, no fee', 'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31')))$$, 'an imported project without a fee is refused');
select pg_temp.expect((select count(*) from public.projects p join public.subprojects s on s.project_id = p.id and s.is_billing
  where p.name in ('Imported audit FY 2027-28', 'Imported GST FY 2027-28')) = 2, 'each imported project gets Billing and archive');
select pg_temp.expect((select fee from public.projects where name = 'Imported audit FY 2027-28') = 150000, 'imported fee is kept');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(
  jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', 'Good row', 'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31', 'fee', '1000'),
  jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', 'Bad row', 'team', '22222222-0000-0000-0000-00000000000a', 'close', '2028-03-31', 'fee', '1000', 'fee_basis', 'Weekly')))$$,
  'import refuses an unknown fee basis');
select pg_temp.expect(not exists (select 1 from public.projects where name = 'Good row'), 'a refused import adds nothing, not even the good rows');

-- Create project with its subprojects file, the way the form does it: create_project, then import_subprojects by code.
create temp table np on commit drop as
  select * from public.create_project('Form project FY 2027-28', '33333333-0000-0000-0000-000000000001',
    '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, 'Likely to change', 50000);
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
select pg_temp.expect(not exists (select 1 from public.projects where code = 20015), 'a senior in the team cannot see an archived project either');
select pg_temp.blocked($$select public.change_due((select id from arch_sub), current_date + 3)$$, 'the senior cannot change work in an archived project');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select public.is_archived(p) from public.projects p where code = 20015), 'the admin sees the archived project, marked archived');
select pg_temp.expect((select count(*) from public.subprojects where code like '20015-%') > 0, 'and its subprojects');
select pg_temp.expect(not (select public.is_archived(p) from public.projects p where code = 20021), 'a project closed last month is not archived yet');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect(exists (select 1 from public.projects where code = 20015), 'a partner sees his own teams'' archive');
select pg_temp.expect(exists (select 1 from public.activity_log where project_id = (select id from public.projects where code = 20015)), 'and its log');
reset role;
update public.projects set status = 'closed', closed_at = now() - interval '13 months' where code = 20024;
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect(not exists (select 1 from public.projects where code = 20024), 'but not the archive of a team he is not in');

-- Saving a team (no manager since 2026-12-21): someone whose access is off stays in it; an admin cannot be put in.
reset role;
update public.profiles set active = false where email = 'arjun@acupro.in';
create temp table team_a_members on commit drop as
  select coalesce(array_agg(user_id), '{}') as ids from public.team_members where team_id = '22222222-0000-0000-0000-00000000000a';
grant select on team_a_members to authenticated;
select pg_temp.as_user('neha@acupro.in');
select public.save_team('22222222-0000-0000-0000-00000000000a', 'Team A renamed', (select ids from team_a_members));
select pg_temp.expect((select name = 'Team A renamed' from public.teams where id = '22222222-0000-0000-0000-00000000000a')
  and exists (select 1 from public.team_members where team_id = '22222222-0000-0000-0000-00000000000a' and user_id = pg_temp.pid('arjun@acupro.in')),
  'a team can be saved while a senior''s access is off, and keeps him');
select pg_temp.expect((select count(*) from public.team_members where team_id = '22222222-0000-0000-0000-00000000000a') = (select coalesce(array_length(ids, 1), 0) from team_a_members),
  'saving the team keeps its people');
select pg_temp.blocked($$select public.save_team('22222222-0000-0000-0000-00000000000a', 'Team A', array[pg_temp.pid('neha@acupro.in')])$$,
  'an admin cannot be put in a team');
select pg_temp.blocked($$select public.save_team('22222222-0000-0000-0000-00000000000a', '  ', '{}')$$, 'a team needs a name');
select pg_temp.expect(public.save_team(null, 'Team Z', array[pg_temp.pid('arjun@acupro.in'), pg_temp.pid('vikram@acupro.in')]) is not null,
  'a new team takes a senior and a partner, with no manager to pick');
select pg_temp.expect((select count(*) from public.team_members m join public.teams t on t.id = m.team_id where t.name = 'Team Z') = 2, 'and has both of them');
select pg_temp.expect(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'teams' and column_name = 'manager_id'),
  'teams have no manager column any more');
select pg_temp.expect(not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'user_role' and e.enumlabel = 'manager'),
  'the manager level is gone (renamed senior)');
reset role;
select pg_temp.blocked($$update public.subprojects set reviewer_id = doer_id where doer_id is not null$$,
  'the database itself refuses one person as both doer and reviewer, even for the owner');

-- Firm-scale access rules and database counts (2026-12-17). The counts must follow each person's access:
-- a count over rows they can't see would leak how much work other teams have.
reset role;
create temp table truth on commit drop as
  select s.project_id, count(*) filter (where s.approval <> 'rejected') as live,
         count(*) filter (where s.approval <> 'rejected' and s.status = 'closed') as closed
  from public.subprojects s group by s.project_id;
grant select on truth to authenticated;
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect(not exists (select 1 from public.project_progress v
    full join (select * from truth where project_id in (select id from public.projects)) t using (project_id)
    where v.live is distinct from t.live or v.closed is distinct from t.closed),
  'a partner''s project progress counts match every subproject of the projects he can see');
select pg_temp.expect(not exists (select 1 from public.project_progress v join truth t using (project_id)
    where t.project_id not in (select id from public.projects)),
  'and he gets no counts for other teams'' projects');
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

-- Someone else's work must never let someone outside the team in. Work once could have no doer, and "nobody is
-- the doer" made the edit check unknown instead of no (review 2026-12-17). Open work always has a doer now
-- (2026-12-21); clearing it below makes the database pick another from that team.
reset role;
create temp table outside on commit drop as
  select p.id as project_id,
         (select s.id from public.subprojects s where s.project_id = p.id and s.status = 'not_started' order by s.seq limit 1) as open_sub,
         (select s.id from public.subprojects s where s.project_id = p.id and s.status = 'not_started' order by s.seq desc limit 1) as mine_sub
  from public.projects p
  where p.status = 'active' and p.close_requested_at is null
    and p.team_id not in (select team_id from public.team_members where user_id = pg_temp.pid('riya@acupro.in'))
    and (select count(*) from public.subprojects s where s.project_id = p.id and s.status = 'not_started') >= 2
  order by p.code limit 1;
grant select on outside to authenticated;
select pg_temp.expect((select open_sub is not null and mine_sub is not null and open_sub <> mine_sub from outside),
  'test setup: a project outside Riya''s team with two open subprojects');
-- One subproject there is Riya's own (so she can see that one); the other's doer is cleared and picked again.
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
select pg_temp.expect((select due <> date '2031-01-01' and name <> 'Renamed by an outsider' and doer_id is not null
    and doer_id <> pg_temp.pid('riya@acupro.in') from public.subprojects where id = (select open_sub from outside)),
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
-- Who may open and upload proof files (the rules find the file's one subproject by its id, 2026-12-31).
-- Everyone's answer must match whether they may see the subproject itself.
reset role;
create temp table proof_people on commit drop as
  select id, email, role::text as role from public.profiles where email like '%@acupro.in' and role is not null;
grant select on proof_people to authenticated;
create function pg_temp.proof_matches(_path text, _sub uuid) returns text language plpgsql as $f$
declare p record; file_seen boolean; sub_seen boolean; yes int := 0; no int := 0;
begin
  for p in select * from proof_people loop
    perform pg_temp.as_user(p.email);
    file_seen := exists (select 1 from storage.objects where bucket_id = 'proof' and name = _path);
    sub_seen := exists (select 1 from public.subprojects where id = _sub);
    reset role;
    if file_seen <> sub_seen then return p.email || ' sees one but not the other'; end if;
    if file_seen then yes := yes + 1; else no := no + 1; end if;
  end loop;
  return case when yes > 0 and no > 0 then 'ok' else 'the test needs people on both sides: ' || yes || ' and ' || no end;
end $f$;
select pg_temp.expect(pg_temp.proof_matches((select kept from up), (select sub from up)) = 'ok',
  'a proof file opens for exactly the people who can see its subproject');
reset role;
insert into storage.objects (bucket_id, name, owner_id) select 'proof', x, null from up,
  unnest(array[upper(sub::text) || '/upper.pdf', 'not-an-id/x.pdf', 'nofolder.pdf', 'x/' || sub || '/second.pdf', gen_random_uuid() || '/nobody.pdf']) x;
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'proof' and (name like '%/upper.pdf' or name like '%/x.pdf' or name = 'nofolder.pdf'
    or name like '%/second.pdf' or name like '%/nobody.pdf')) = 0,
  'a file whose folder is not a subproject opens for nobody, and the odd name is not an error');
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$insert into storage.objects (bucket_id, name, owner_id) values ('proof', 'not-an-id/y.pdf', auth.uid()::text)$$,
  'a file cannot be uploaded to a folder that is not a subproject');
-- Someone outside the team, not doer or reviewer, can neither see nor upload.
reset role;
create temp table stranger on commit drop as
  select p.email from proof_people p, up join public.subprojects s on s.id = up.sub join public.projects pr on pr.id = s.project_id
  where p.role <> 'admin' and p.id not in (s.doer_id, s.reviewer_id)
    and not exists (select 1 from public.team_members m where m.user_id = p.id and m.team_id = pr.team_id) limit 1;
select pg_temp.expect((select count(*) from stranger) = 1, 'test setup: someone outside the team');
select pg_temp.as_user((select email from stranger));
select pg_temp.blocked($$insert into storage.objects (bucket_id, name, owner_id) select 'proof', sub || '/stranger.pdf', auth.uid()::text from up$$,
  'someone outside the team cannot upload proof to its work');
-- Losing access closes the files at once.
reset role;
update public.profiles set active = false where email = 'riya@acupro.in';
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(not exists (select 1 from storage.objects where bucket_id = 'proof'), 'someone switched off opens no proof files, not even their own work''s');
reset role;
update public.profiles set active = true, left_at = now() - interval '1 minute' where email = 'riya@acupro.in';
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect(not exists (select 1 from storage.objects where bucket_id = 'proof'), 'someone who has left opens no proof files');
reset role;
update public.profiles set left_at = null where email = 'riya@acupro.in';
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
  'and a partner exactly the projects of his own teams');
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
select pg_temp.blocked($$select public.create_project_with_subprojects('Partner made', (select id from public.client_groups order by code limit 1),
    '22222222-0000-0000-0000-00000000000a', date '2027-03-31', null, null, null, 50000, '[]'::jsonb)$$,
  'a partner cannot create a project this way either');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.blocked($$select public.create_project_with_subprojects('All or nothing test', (select id from public.client_groups order by code limit 1),
    '22222222-0000-0000-0000-00000000000a', date '2027-03-31', null, null, null, 50000,
    '[{"name": "GSTR-1 April", "due": "2027-05-11"}, {"name": "No due date", "due": null}]'::jsonb)$$,
  'a project whose subprojects file has a bad row is refused');
select pg_temp.expect(not exists (select 1 from public.projects where name = 'All or nothing test'),
  'and no project is left behind without its subprojects');
select set_config('test.made', (public.create_project_with_subprojects('All or nothing test', (select id from public.client_groups order by code limit 1),
    '22222222-0000-0000-0000-00000000000a', date '2027-03-31', null, null, null, 50000,
    '[{"name": "GSTR-1 April", "due": "2027-05-11"}, {"name": "GSTR-3B April", "due": "2027-05-20"}]'::jsonb)).id::text, true);
select pg_temp.expect((select array_agg(seq order by seq) from public.subprojects where project_id = current_setting('test.made')::uuid) = array[101, 102, 103],
  'a good file creates the project with Billing and archive (101) plus its subprojects (102, 103)');
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.create_project_with_subprojects('Member made', (select id from public.client_groups order by code limit 1),
    '22222222-0000-0000-0000-00000000000a', date '2027-03-31', null, null, null, 50000, '[]'::jsonb)$$,
  'a member cannot create a project this way either');
reset role;

-- ---------------------------------------------------------------- no limit on subprojects per project (2026-12-17)
reset role;
create temp table big on commit drop as
  select id, code from public.projects where status = 'active' and close_requested_at is null and team_id in ('22222222-0000-0000-0000-00000000000a', '22222222-0000-0000-0000-00000000000b') order by code limit 1;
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

-- ---------------------------------------------------------------- IP addresses and sign-ins (2026-12-29)
-- As one person, in one session, with the addresses a request would carry.
create function pg_temp.as_session(email text, session uuid, headers text) returns void language plpgsql as $f$
begin
  perform pg_temp.as_user(email);
  perform set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb || jsonb_build_object('session_id', session))::text, true);
  perform set_config('request.headers', headers, true);
end $f$;
grant execute on function pg_temp.as_session(text, uuid, text) to authenticated;
reset role;
-- Tests above switch people off and move them: put the ones used here back (rolled back at the end).
update public.profiles p set active = true, left_at = null, last_day = null, role = v.r::public.user_role
  from (values ('arjun@acupro.in', 'senior'), ('vikram@acupro.in', 'partner'), ('neha@acupro.in', 'admin'), ('riya@acupro.in', 'member')) v(e, r)
  where p.email = v.e;
insert into public.team_members (team_id, user_id) values ('22222222-0000-0000-0000-00000000000a', pg_temp.pid('arjun@acupro.in')) on conflict do nothing;
select set_config('test.ipsub', (select s.id::text from public.subprojects s join public.projects p on p.id = s.project_id
  where p.team_id = '22222222-0000-0000-0000-00000000000a' and p.status = 'active' and p.close_requested_at is null and s.status <> 'closed'
  order by s.code limit 1), true);

select pg_temp.as_session('arjun@acupro.in', 'aaaaaaaa-0000-0000-0000-000000000001', '{"x-client-ip": "203.0.113.7", "cf-connecting-ip": "198.51.100.2"}');
select public.change_due(current_setting('test.ipsub')::uuid, date '2027-08-17');
reset role;
select pg_temp.expect((select host(ip) = '203.0.113.7' and host(gateway_ip) = '198.51.100.2' from public.activity_log order by id desc limit 1),
  'a change is logged with the person''s address and the one that reached the database');

select pg_temp.as_session('arjun@acupro.in', 'aaaaaaaa-0000-0000-0000-000000000001', '{"x-client-ip": "not an address; drop table x"}');
select public.change_due(current_setting('test.ipsub')::uuid, date '2027-08-18');
reset role;
select pg_temp.expect((select ip is null and gateway_ip is null and action = 'subproject.due' from public.activity_log order by id desc limit 1),
  'a bad address is left blank and does not stop the change');
select set_config('request.headers', 'not json', true);
select pg_temp.expect(public.header_ip('x-client-ip') is null, 'unreadable headers give no address, not an error');

-- Who may read addresses.
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.expect(exists (select id, at, summary from public.activity_log), 'a senior still reads the log');
select pg_temp.blocked($$select ip from public.activity_log limit 1$$, 'a senior cannot read colleagues'' addresses in the log');
select pg_temp.blocked($$select gateway_ip from public.activity_log limit 1$$, 'nor the second address');
select pg_temp.blocked($$select * from public.change_ips(array[1::bigint])$$, 'nor through the admin''s function');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.blocked($$select * from public.change_ips(array[1::bigint])$$, 'a partner cannot read addresses either');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select count(*) = 1 from public.change_ips(array(select id from public.activity_log where actor_id = pg_temp.pid('arjun@acupro.in'))) c
    where c.ip = '203.0.113.7'), 'the admin sees where a change was made from');

-- Signing in and out.
select pg_temp.as_session('riya@acupro.in', 'aaaaaaaa-0000-0000-0000-000000000002', '{"x-client-ip": "2001:db8::7"}');
select public.record_sign_event('sign_in', repeat('x', 1000));
select public.record_sign_event('sign_in', 'again');
select public.record_sign_event('idle_sign_out', '  ');
select pg_temp.blocked($$select public.record_sign_event('hacked', 'x')$$, 'only the known events can be recorded');
select pg_temp.expect((select count(*) = 0 from public.sign_events), 'a member cannot read the sign-in log, not even her own lines');
select pg_temp.blocked($$insert into public.sign_events (user_id, session_id, event) values (pg_temp.pid('kabir@acupro.in'), gen_random_uuid(), 'sign_in')$$,
  'nobody can write a sign-in for someone else');
reset role;
select pg_temp.expect((select count(*) = 1 and max(length(device)) = 400 and max(host(ip)) = '2001:db8::7' from public.sign_events
    where session_id = 'aaaaaaaa-0000-0000-0000-000000000002' and event = 'sign_in' and user_id = pg_temp.pid('riya@acupro.in')),
  'a sign-in is recorded once per session, with its address and a device text cut to length');
select pg_temp.expect((select device is null from public.sign_events where session_id = 'aaaaaaaa-0000-0000-0000-000000000002' and event = 'idle_sign_out'),
  'an idle sign-out is recorded, and a blank device is left empty');

select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.record_sign_event('sign_in', 'x')$$, 'a token without a session records nothing');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.expect((select count(*) = 0 from public.sign_events), 'a senior cannot read the sign-in log');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect((select count(*) = 0 from public.sign_events), 'a partner cannot read the sign-in log');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select count(*) = 2 from public.sign_events where session_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 'the admin reads the sign-in log');
select pg_temp.blocked($$update public.sign_events set ip = null$$, 'the admin cannot change it');
select pg_temp.blocked($$delete from public.sign_events$$, 'or delete from it');
reset role;
select pg_temp.blocked($$update public.sign_events set ip = null where session_id = 'aaaaaaaa-0000-0000-0000-000000000002'$$, 'even the database owner''s edit is refused');
select pg_temp.expect(not has_table_privilege('anon', 'public.sign_events', 'select')
  and not has_function_privilege('anon', 'public.record_sign_event(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.change_ips(bigint[])', 'execute')
  and not has_function_privilege('authenticated', 'public.header_ip(text)', 'execute'), 'signed-out visitors can use none of this');
select pg_temp.expect((select count(*) = 3 from pg_indexes where indexname in ('sign_events_at_idx', 'sign_events_user_id_at_idx', 'activity_log_actor_id_at_idx')),
  'the sign-in log and "what did this person do" have their indexes');
select set_config('request.headers', '', true);

-- ---------------------------------------------------------------- group import, and the firm's own project numbers (2026-12-29)
reset role;
update public.profiles set active = true, left_at = null where email in ('neha@acupro.in', 'vikram@acupro.in', 'arjun@acupro.in', 'riya@acupro.in');
select set_config('test.ig', '[{"name":"Import One","category":"Start-up","code":"98765","active":"true"},{"name":"Import Two","category":"Individual","code":"","active":"false"}]', true);
select pg_temp.as_user('riya@acupro.in');
select pg_temp.blocked($$select public.import_groups(current_setting('test.ig')::jsonb)$$, 'a member cannot import groups');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.import_groups(current_setting('test.ig')::jsonb)$$, 'a senior cannot import groups');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect(public.import_groups(current_setting('test.ig')::jsonb) = 2, 'the admin imports two groups');
select pg_temp.expect((select code = 98765 and active and category = 'Start-up' and created_by = auth.uid() from public.client_groups where name = 'Import One'), 'a group keeps the code from the file');
select pg_temp.expect((select code between 5001 and 8999 and not active and deactivated_at is not null from public.client_groups where name = 'Import Two'), 'a group with no code gets the app''s next number, and can come in inactive');
select pg_temp.expect((select count(*) = 1 from pg_temp.log_rows('group.import') where actor_id = auth.uid())
  and exists (select 1 from pg_temp.log_rows('group.create') where summary = 'Created group 98765 Import One (Start-up)'), 'the import and each group are logged');
select pg_temp.blocked($$select public.import_groups('[{"name":"Fresh","category":"Individual"},{"name":"import one","category":"Individual"}]')$$, 'a name already used is refused, whatever its capitals');
select pg_temp.expect(not exists (select 1 from public.client_groups where name = 'Fresh'), 'and then no row of that file goes in');
select pg_temp.blocked($$select public.import_groups('[{"name":"Same code","category":"Individual","code":"98765"}]')$$, 'a code already used is refused');
select pg_temp.blocked($$select public.import_groups('[{"name":"A1","category":"Individual","code":"98766"},{"name":"A2","category":"Individual","code":"98766"}]')$$, 'one code twice in a file is refused');
select pg_temp.blocked($$select public.import_groups('[{"name":"Low","category":"Individual","code":"5500"}]')$$, 'a code in the app''s own range is refused');
select pg_temp.blocked($$select public.import_groups('[{"name":"Text","category":"Individual","code":"9001; drop"}]')$$, 'a code that is not a number is refused');
select pg_temp.blocked($$select public.import_groups('[{"name":"Old","category":"LLP"}]')$$, 'an old category is refused');
select pg_temp.blocked($$select public.import_groups('[{"name":" ","category":"Individual"}]')$$, 'a group without a name is refused');
select pg_temp.blocked($$select public.import_groups('[{"name":"Maybe","category":"Individual","active":"maybe"}]')$$, 'active must be yes or no');
select pg_temp.blocked($$select public.import_groups('[]')$$, 'an empty file is refused');
select pg_temp.as_user('vikram@acupro.in');
-- Only the admin makes groups (2026-12-30); partners still edit and deactivate them.
select pg_temp.blocked($$select public.import_groups('[{"name":"Partner Import","category":"Internal","code":"98767"}]')$$, 'a partner cannot import groups');
select pg_temp.blocked($$select public.create_group('Partner group', 'Internal')$$, 'a partner cannot create a group');
select public.edit_group((select id from public.client_groups where name = 'Import One'), 'Import One B', 'Start-up');
select pg_temp.expect(exists (select 1 from public.client_groups where name = 'Import One B'), 'a partner still edits a group');
select public.set_group_active((select id from public.client_groups where name = 'Import One B'), false);
select pg_temp.expect((select not active from public.client_groups where name = 'Import One B'), 'a partner still deactivates a group');
select public.set_group_active((select id from public.client_groups where name = 'Import One B'), true);
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.create_group('Senior group', 'Internal')$$, 'a senior cannot create a group');
select pg_temp.expect(not exists (select 1 from public.client_groups where name in ('Partner Import', 'Partner group', 'Senior group')), 'no refused group was left behind');

create function pg_temp.prow(_name text, _code text) returns jsonb language sql as $f$
  select jsonb_build_object('group', '33333333-0000-0000-0000-000000000001', 'name', _name, 'team', '22222222-0000-0000-0000-00000000000a',
    'close', '2028-03-31', 'fee', '1000', 'code', _code) $f$;
grant execute on all functions in schema pg_temp to authenticated;
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect(public.import_projects(jsonb_build_array(pg_temp.prow('Own number', '3796'), pg_temp.prow('App number', ''))) = 2, 'one file can mix the firm''s numbers and blank ones');
select pg_temp.expect((select code = 3796 from public.projects where name = 'Own number') and (select code >= 4000 from public.projects where name = 'App number'),
  'the project takes the number from the file; a blank one gets the app''s');
select pg_temp.expect(exists (select 1 from public.subprojects where code = '3796-101' and is_billing), 'its Billing and archive carries that number');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(pg_temp.prow('Fine', '3797'), pg_temp.prow('Taken', '3796')))$$, 'a project number already used is refused');
select pg_temp.expect(not exists (select 1 from public.projects where name = 'Fine'), 'and then no row of that file goes in');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(pg_temp.prow('Text number', '2592R')))$$, 'a project number that is not a number is refused');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(pg_temp.prow('Zero', '0')))$$, 'project number 0 is refused');
-- The app's own counter steps over a number the firm has used.
reset role;
select set_config('test.next', (select last_value + 1 from public.project_code)::text, true);
select pg_temp.as_user('neha@acupro.in');
select public.import_projects(jsonb_build_array(pg_temp.prow('In the way', current_setting('test.next')), pg_temp.prow('Steps over', '')));
select pg_temp.expect((select code from public.projects where name = 'Steps over') > current_setting('test.next')::int, 'the app''s next number skips one taken from a file');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.create_project('Senior number', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, null, 1000, 3798)$$,
  'a senior cannot choose a project''s number');

-- ---------------------------------------------------------------- only the admin creates projects; tidy names (2026-12-30)
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(pg_temp.prow('Senior import', '')))$$, 'a senior cannot import projects');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.blocked($$select public.import_projects(jsonb_build_array(pg_temp.prow('Partner import', '')))$$, 'a partner cannot import projects');
select pg_temp.blocked($$insert into public.projects (code, name, client_group_id, team_id, status, created_by, fee) values (3799, 'By hand', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', 'active', auth.uid(), 1)$$,
  'nor add one to the table by hand');
select pg_temp.expect(not exists (select 1 from public.projects where name in ('Senior number', 'Senior import', 'Partner import', 'Partner made', 'Partner, own team', 'By hand')), 'none of the refused projects exists');
select pg_temp.as_user('neha@acupro.in');
select set_config('test.tn', (public.create_project('  controllership   services for FY 2025-26 ', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, null, 1000)).id::text, true);
select pg_temp.expect((select name from public.projects where id = current_setting('test.tn')::uuid) = 'Controllership services for FY 2025-26',
  'a new project''s name starts with a capital and has no stray spaces; the rest stays as typed');
select pg_temp.expect(exists (select 1 from pg_temp.log_rows('project.create') where summary like '% Controllership services for FY 2025-26'), 'the log shows the tidy name');
select public.import_projects(jsonb_build_array(pg_temp.prow('gST annual return', '')));
select pg_temp.expect(exists (select 1 from public.projects where name = 'GST annual return'), 'an imported name is tidied too');
select public.edit_project(current_setting('test.tn')::uuid, 'tax audit', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, 1000);
select pg_temp.expect((select name from public.projects where id = current_setting('test.tn')::uuid) = 'Tax audit', 'and an edited one');
select pg_temp.blocked($$select public.create_project('   ', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, null, 1000)$$, 'a name of only spaces is still refused');
reset role;
select pg_temp.expect(not has_function_privilege('anon', 'public.import_groups(jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.create_project(text, uuid, uuid, date, date, text, text, numeric, int, text)', 'execute'), 'signed-out visitors can use neither');

-- ---------------------------------------------------------------- partner doers, fees in dollars, old numbers with letters (2026-12-30)
insert into public.teams (id, name) values ('22222222-0000-0000-0000-0000000000e1', 'Partners only'), ('22222222-0000-0000-0000-0000000000e2', 'One member');
insert into public.team_members (team_id, user_id)
  select t::uuid, id from public.profiles, unnest(array['22222222-0000-0000-0000-0000000000e1', '22222222-0000-0000-0000-0000000000e2']) t
  where role = 'partner' and active and left_at is null and email = 'vikram@acupro.in';
insert into auth.users (id, email) values ('11111111-0000-0000-0000-0000000000e9', 'second.partner@acuproconsulting.com');
update public.profiles set role = 'partner', active = true, full_name = 'Second Partner' where id = '11111111-0000-0000-0000-0000000000e9';
insert into public.team_members (team_id, user_id) values ('22222222-0000-0000-0000-0000000000e1', '11111111-0000-0000-0000-0000000000e9'),
  ('22222222-0000-0000-0000-0000000000e2', '11111111-0000-0000-0000-0000000000e9'), ('22222222-0000-0000-0000-0000000000e2', pg_temp.pid('kabir@acupro.in'));
select pg_temp.as_user('neha@acupro.in');
select public.create_project('Partners do it', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-0000000000e1', '2028-03-31', null, null, null, 1000);
select pg_temp.expect((select s.doer_id is not null and s.reviewer_id is not null and s.doer_id <> s.reviewer_id from public.subprojects s join public.projects p on p.id = s.project_id where p.name = 'Partners do it'),
  'a team with only partners gets one as doer and another as reviewer');
select public.create_project('Member first ' || g, '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-0000000000e2', '2028-03-31', null, null, null, 1000) from generate_series(1, 12) g;
select pg_temp.expect((select count(*) = 12 and bool_and(s.doer_id = pg_temp.pid('kabir@acupro.in')) from public.subprojects s join public.projects p on p.id = s.project_id where p.name like 'Member first %'),
  'a blank doer never goes to a partner while a team member can do it');
select set_config('test.usd', (public.create_project('Dollar fee', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, null, 750, null, 'USD')).id::text, true);
select pg_temp.expect((select fee = 750 and fee_currency = 'USD' from public.projects where id = current_setting('test.usd')::uuid), 'a fee can be in dollars');
select pg_temp.expect((select fee_currency = 'INR' from public.projects where name = 'Partners do it'), 'a fee is in rupees unless told otherwise');
select pg_temp.blocked($$select public.create_project('Euro fee', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, null, 750, null, 'EUR')$$, 'no other currency is taken');
select public.edit_project(current_setting('test.usd')::uuid, 'Dollar fee', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, 800);
select pg_temp.expect((select fee = 800 and fee_currency = 'USD' from public.projects where id = current_setting('test.usd')::uuid), 'an edit that does not name a currency keeps it');
select public.edit_project(current_setting('test.usd')::uuid, 'Dollar fee', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '2028-03-31', null, null, 800, 'INR');
select pg_temp.expect(exists (select 1 from pg_temp.log_rows('project.edit') where summary like '%fee USD 800 → INR 800'), 'changing only the currency is logged');
select public.import_projects(jsonb_build_array(pg_temp.prow('Dollar import', '') || '{"currency": "USD"}'));
select pg_temp.expect((select fee_currency = 'USD' from public.projects where name = 'Dollar import'), 'an import keeps the currency');
reset role;
insert into public.projects (code, code_suffix, name, client_group_id, team_id, status, created_by, fee, closed_at)
  values (3797, 'R', 'Old lettered', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', 'closed', pg_temp.pid('neha@acupro.in'), 1, now());
select pg_temp.blocked($$insert into public.projects (code, code_suffix, name, client_group_id, team_id, status, created_by, fee) values (3797, 'R', 'Twice', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', 'closed', pg_temp.pid('neha@acupro.in'), 1)$$, 'a number with the same letters is used once');
select pg_temp.blocked($$insert into public.projects (code, code_suffix, name, client_group_id, team_id, status, created_by, fee) values (3797, '-1', 'Odd', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', 'closed', pg_temp.pid('neha@acupro.in'), 1)$$, 'only letters may follow the number');
select pg_temp.as_user('neha@acupro.in');
select public.import_projects(jsonb_build_array(pg_temp.prow('Plain number', '3797')));
select public.import_subprojects(jsonb_build_array(jsonb_build_object('code', 3797, 'name', 'Goes to the plain one', 'due', '2028-03-31')));
select pg_temp.expect((select p.name from public.subprojects s join public.projects p on p.id = s.project_id where s.name = 'Goes to the plain one') = 'Plain number', '3797 and 3797R are different projects; digits alone mean the plain one');
select pg_temp.expect((select tab from public.project_list where search like '%3797r%') = 'closed', 'an old number is found by its letters');
reset role;
select pg_temp.expect(not has_function_privilege('anon', 'public.create_project(text, uuid, uuid, date, date, text, text, numeric, int, text)', 'execute')
  and not has_function_privilege('anon', 'public.edit_project(uuid, text, uuid, uuid, date, date, text, numeric, text)', 'execute')
  and not has_function_privilege('anon', 'public.create_project_with_subprojects(text, uuid, uuid, date, date, text, text, numeric, jsonb, text)', 'execute')
  and not has_table_privilege('anon', 'public.project_list', 'select'), 'signed-out visitors can use none of the changed functions');

-- ---------------------------------------------------------------- the subproject file names the doer and reviewer (2026-12-30)
create function pg_temp.srow(_name text, _doer text, _reviewer text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('code', 3797, 'name', _name, 'due', '2028-03-31',
    'doer', coalesce(pg_temp.pid(_doer)::text, ''), 'reviewer', coalesce(pg_temp.pid(_reviewer)::text, ''))) $$;
select pg_temp.as_user('neha@acupro.in');
select public.import_subprojects(pg_temp.srow('Both named', 'riya@acupro.in', 'vikram@acupro.in') || pg_temp.srow('Doer named', 'kabir@acupro.in', null)
  || pg_temp.srow('Reviewer named', null, 'arjun@acupro.in') || pg_temp.srow('Nobody named', null, null));
select pg_temp.expect((select doer_id = pg_temp.pid('riya@acupro.in') and reviewer_id = pg_temp.pid('vikram@acupro.in') from public.subprojects where name = 'Both named'),
  'an imported subproject gets the doer and reviewer in the file');
select pg_temp.expect((select doer_id = pg_temp.pid('kabir@acupro.in') and reviewer_id is not null from public.subprojects where name = 'Doer named')
  and (select reviewer_id = pg_temp.pid('arjun@acupro.in') and doer_id is not null and doer_id <> reviewer_id from public.subprojects where name = 'Reviewer named'),
  'the one left empty is picked, the one named is kept');
select pg_temp.expect((select doer_id is not null and reviewer_id is not null from public.subprojects where name = 'Nobody named'), 'with both empty, both are picked');
select pg_temp.expect((select array_agg(l.summary order by l.id) from public.activity_log l join public.subprojects s on s.id = l.subproject_id
    where l.action = 'subproject.import_people' and s.name in ('Both named', 'Doer named', 'Reviewer named', 'Nobody named'))
  = (select array_agg('From the file for ' || s.code || ' ' || s.name || ': ' || case s.name when 'Both named' then 'doer Riya Shah, reviewer Vikram Nair'
      when 'Doer named' then 'doer Kabir Rao' else 'reviewer Arjun Mehta' end order by s.seq) from public.subprojects s where s.name in ('Both named', 'Doer named', 'Reviewer named')),
  'the people named in the file are logged, and only those');
select pg_temp.blocked($$select public.import_subprojects(pg_temp.srow('Bad 1', 'sana@acupro.in', null))$$, 'a doer from another team is refused');
select pg_temp.blocked($$select public.import_subprojects(pg_temp.srow('Bad 2', null, 'riya@acupro.in'))$$, 'a team member cannot be the imported reviewer');
select pg_temp.blocked($$select public.import_subprojects(pg_temp.srow('Bad 3', 'neha@acupro.in', null))$$, 'an admin cannot be the imported doer');
select pg_temp.blocked($$select public.import_subprojects(pg_temp.srow('Bad 4', 'arjun@acupro.in', 'arjun@acupro.in'))$$, 'one person cannot be both in the file');
select pg_temp.blocked($$select public.import_subprojects(pg_temp.srow('Good row', 'riya@acupro.in', 'arjun@acupro.in') || pg_temp.srow('Bad 5', 'sana@acupro.in', null))$$, 'one bad person refuses the whole import');
select pg_temp.expect(not exists (select 1 from public.subprojects where name like 'Bad _' or name = 'Good row'), 'and nothing from it stays');
select set_config('test.named', (public.create_project_with_subprojects('Made with people', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a',
  date '2028-03-31', null, null, null, 1000, pg_temp.srow('First job', 'riya@acupro.in', 'arjun@acupro.in'))).id::text, true);
select pg_temp.expect((select doer_id = pg_temp.pid('riya@acupro.in') and reviewer_id = pg_temp.pid('arjun@acupro.in') from public.subprojects where name = 'First job' and project_id = current_setting('test.named')::uuid),
  'Create project keeps the people in its file too');
select pg_temp.as_user('vikram@acupro.in');
select public.import_subprojects(pg_temp.srow('By a partner', 'riya@acupro.in', 'arjun@acupro.in'));
select pg_temp.expect((select doer_id = pg_temp.pid('riya@acupro.in') from public.subprojects where name = 'By a partner'), 'a partner can name people in their own team');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.blocked($$select public.import_subprojects(pg_temp.srow('By a senior', 'riya@acupro.in', 'arjun@acupro.in'))$$, 'a senior still cannot import');
reset role;
select pg_temp.expect(not has_function_privilege('anon', 'public.import_subprojects(jsonb)', 'execute'), 'signed-out visitors cannot import subprojects');

-- ---------------------------------------------------------------- the Groups page for partners and seniors (2026-12-30)
create temp table all_active on commit drop as select count(*) as n from public.client_groups where active;
create temp table all_projects on commit drop as select count(*) as n from public.projects;
create function pg_temp.only_mine() returns boolean language sql as $$
  select count(*) > 0 and count(*) < (select n from all_projects) and bool_and(
    p.team_id in (select team_id from public.team_members where user_id = auth.uid())
    or exists (select 1 from public.subprojects s where s.project_id = p.id and auth.uid() in (s.doer_id, s.reviewer_id)))
  from public.client_groups g join public.projects p on p.client_group_id = g.id $$;
grant select on all_active, all_projects to authenticated;
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.expect((select count(*) from public.client_groups where active) = (select n from all_active), 'a senior sees every active group');
select pg_temp.expect(pg_temp.only_mine(),
  'but through the groups only the projects of their own teams, or with their own work');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect((select count(*) from public.client_groups where active) = (select n from all_active)
  and pg_temp.only_mine(),
  'the same for a partner');
reset role;
-- ---------------------------------------------------------------- people's names in the usual formats (2026-12-30)
create temp table name_cases (typed text, shown text);
insert into name_cases values
  ('SHASHWAT BANSAL', 'Shashwat Bansal'),
  ('shashwat bansal', 'Shashwat Bansal'),
  ('sHASHWAT bansal', 'Shashwat Bansal'),
  ('  ASHA   VERMA ', 'Asha Verma'),
  ('S.K.SHARMA', 'S.K. Sharma'),
  ('s. k. sharma', 'S. K. Sharma'),
  ('AK SHARMA', 'AK Sharma'),
  ('AK Sharma', 'AK Sharma'),
  ('SK VERMA', 'SK Verma'),
  ('kvs rao', 'KVS Rao'),
  ('APJ Abdul Kalam', 'APJ Abdul Kalam'),
  ('SA Khan', 'SA Khan'),
  ('asha r', 'Asha R'),
  ('OM PRAKASH', 'Om Prakash'),
  ('OM Prakash', 'Om Prakash'),
  ('RAM Kumar', 'Ram Kumar'),
  ('D''SOUZA MARIA', 'D''Souza Maria'),
  ('maria d’souza', 'Maria D''Souza'),
  ('MARIA DSOUZA', 'Maria DSouza'),
  ('DMITRI', 'Dmitri'),
  ('o''brien', 'O''Brien'),
  ('RONALD MCDONALD', 'Ronald McDonald'),
  ('Ronald McDonald', 'Ronald McDonald'),
  ('ANNE-MARIE ROY', 'Anne-Marie Roy'),
  ('Ludwig van Beethoven', 'Ludwig van Beethoven'),
  ('SUSHIL DE', 'Sushil De'),
  ('dr.asha verma', 'Dr. Asha Verma'),
  ('ca rohit shah', 'CA Rohit Shah'),
  ('ROHIT SHAH, CA', 'Rohit Shah, CA'),
  ('MD IRFAN', 'Md Irfan'),
  ('MD. IRFAN', 'Md. Irfan'),
  ('JOHN SMITH JR.', 'John Smith Jr.'),
  ('john smith iii', 'John Smith III'),
  ('BANSAL, SHASHWAT', 'Shashwat Bansal'),
  ('rohit.kumar', 'Rohit Kumar'),
  ('rohit_kumar', 'Rohit Kumar'),
  ('asha verma (hr)', 'Asha Verma (HR)'),
  ('आशा वर्मा', 'आशा वर्मा'),
  ('ÉLODIE DUPONT', 'Élodie Dupont'),
  ('-', '-');
select pg_temp.expect(public.person_name(typed) = shown, 'the name "' || typed || '" shows as "' || shown || '"' || case when public.person_name(typed) = shown then '' else ', not "' || public.person_name(typed) || '"' end) from name_cases;
select pg_temp.expect((select bool_and(public.person_name(shown) = shown) from name_cases), 'tidying a tidy name changes nothing');
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-0000-0000-0000-0000000000f1', 'caps.name@acuproconsulting.com', '{"full_name": "ASHA VERMA"}'),
  ('11111111-0000-0000-0000-0000000000f2', 'no.name@acuproconsulting.com', '{}');
select pg_temp.expect((select full_name = 'Asha Verma' from public.profiles where id = '11111111-0000-0000-0000-0000000000f1'), 'a name is tidied at first sign-in');
select pg_temp.expect((select full_name = 'No Name' from public.profiles where id = '11111111-0000-0000-0000-0000000000f2'), 'with no name in the account, the email gives a tidy one');
update public.profiles set full_name = 'asha VERMA' where id = '11111111-0000-0000-0000-0000000000f1';
select pg_temp.expect((select full_name = 'Asha Verma' from public.profiles where id = '11111111-0000-0000-0000-0000000000f1'), 'a name changed later is tidied too');

-- ---------------------------------------------------------------- bug reports and suggestions (2026-12-30)
create temp table fb (riya text, dev text);
insert into fb select pg_temp.pid('riya@acupro.in')::text, pg_temp.pid('dev@acupro.in')::text;
grant select on fb to authenticated;
select pg_temp.as_user('riya@acupro.in');
insert into storage.objects (bucket_id, name, owner_id) select 'feedback', riya || '/one.png', riya from fb;
insert into storage.objects (bucket_id, name, owner_id) select 'feedback', riya || '/unsent.png', riya from fb;
select pg_temp.blocked($$insert into storage.objects (bucket_id, name, owner_id) select 'feedback', dev || '/x.png', riya from fb$$, 'a screenshot goes only in your own folder');
select set_config('test.fb', public.send_feedback('problem', '  Due date does not save ', 'stuck', '/teams', '20015', 'Chrome', '1366 x 680', null, array[(select riya from fb) || '/one.png'])::text, true);
select pg_temp.expect((select body = 'Due date does not save' and status = 'new' and not ready and created_by = pg_temp.pid('riya@acupro.in') from public.feedback where id = current_setting('test.fb')::bigint), 'a team member sends a report and sees it');
select pg_temp.expect((select count(*) = 1 from public.feedback_files where feedback_id = current_setting('test.fb')::bigint and not cleared), 'its screenshot goes with it, not cleared for developers');
select pg_temp.blocked($$select public.send_feedback('problem', '   ', 'small', null, null, null, null, null, null)$$, 'an empty report is refused');
select pg_temp.blocked($$select public.send_feedback('problem', 'x', 'huge', null, null, null, null, null, null)$$, 'an unknown impact is refused');
select pg_temp.blocked($$select public.send_feedback('problem', 'x', 'small', null, null, null, null, null, array[(select dev from fb) || '/one.png'])$$, 'another person''s file cannot be attached');
select pg_temp.blocked($$select public.send_feedback('problem', 'x', 'small', null, null, null, null, null, array[(select riya from fb) || '/missing.png'])$$, 'a file never uploaded cannot be attached');
select pg_temp.blocked($$select public.send_feedback('problem', 'x', 'small', null, null, null, null, null, array['a','b','c','d','e','f'])$$, 'at most five screenshots');
select pg_temp.expect((select impact is null from public.feedback where id = public.send_feedback('suggestion', 'Dark mode', 'stuck', null, null, null, null, null, null)) is not false, 'a suggestion can be sent');
select pg_temp.expect((select impact is null from public.feedback where kind = 'suggestion' and body = 'Dark mode'), 'a suggestion has no impact');
select pg_temp.blocked($$insert into public.feedback (created_by, kind, body, impact) values (auth.uid(), 'problem', 'direct', 'small')$$, 'nobody writes a report around the function');
select pg_temp.blocked($$update public.feedback set status = 'fixed'$$, 'nobody edits a report directly');
select pg_temp.blocked($$select public.handle_feedback(current_setting('test.fb')::bigint, 'fixed', null, false, null, null)$$, 'a team member cannot change a report''s status');
select set_config('storage.allow_delete_query', 'true', true);
with gone as (delete from storage.objects where bucket_id = 'feedback' returning name)
  select pg_temp.expect((select count(*) = 1 and bool_and(name like '%/unsent.png') from gone), 'only an unsent upload can be removed');
select public.send_feedback('suggestion', 'Many ' || g, null, null, null, null, null, null, null) from generate_series(1, 18) g;
select pg_temp.blocked($$select public.send_feedback('suggestion', 'One too many', null, null, null, null, null, null, null)$$, 'at most 20 reports an hour');
select pg_temp.as_user('dev@acupro.in');
select pg_temp.expect((select count(*) = 0 from public.feedback) and (select count(*) = 0 from public.feedback_files)
  and (select count(*) = 0 from storage.objects where bucket_id = 'feedback'), 'a senior does not see other people''s reports or screenshots');
select pg_temp.as_user('vikram@acupro.in');
select pg_temp.expect((select count(*) = 0 from public.feedback), 'nor does a partner');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select count(*) = 20 from public.feedback) and (select count(*) = 1 from storage.objects where bucket_id = 'feedback'), 'the admin sees every report and screenshot');
select pg_temp.blocked($$select public.handle_feedback(current_setting('test.fb')::bigint, 'fixed', 'x', false, null, null)$$, 'but the admin cannot change or answer one');
select pg_temp.blocked($$update public.profiles set developer = true where id = auth.uid()$$, 'and cannot make themselves a developer');
reset role;
update public.profiles set developer = true where email in ('arjun@acupro.in', 'kabir@acupro.in');
update public.profiles set active = false where email = 'kabir@acupro.in';
select pg_temp.as_user('kabir@acupro.in');
select pg_temp.expect((select count(*) = 0 from public.feedback), 'a developer whose access is off sees nothing');
select pg_temp.as_user('arjun@acupro.in');
select pg_temp.expect((select count(*) = 20 from public.feedback) and (select count(*) = 1 from storage.objects where bucket_id = 'feedback'), 'a developer sees every report and screenshot, whatever their level');
select pg_temp.blocked($$select public.handle_feedback(current_setting('test.fb')::bigint, 'new', null, true, ' ', null)$$, 'a report is not ready without its checked text');
select pg_temp.blocked($$select public.handle_feedback(current_setting('test.fb')::bigint, 'lost', null, false, null, null)$$, 'an unknown status is refused');
select public.handle_feedback(current_setting('test.fb')::bigint, 'in_progress', 'Looking at it', true, 'The date does not save', (select array_agg(id) from public.feedback_files));
select pg_temp.expect((select status = 'in_progress' and ready and reply = 'Looking at it' from public.feedback where id = current_setting('test.fb')::bigint)
  and (select bool_and(cleared) from public.feedback_files), 'a developer sets the status, reply and what goes in the fix file');
select pg_temp.as_user('neha@acupro.in');
select pg_temp.expect((select count(*) = 2 and bool_and(summary not like '%save%') from public.activity_log where action like 'feedback.%'), 'the log records the change, not the report''s words');
select pg_temp.as_user('riya@acupro.in');
select pg_temp.expect((select reply = 'Looking at it' from public.feedback where id = current_setting('test.fb')::bigint), 'the reporter sees the reply');
select pg_temp.expect((select count(*) = 0 from public.activity_log where action like 'feedback.%'), 'only the admin sees report changes in the log');
reset role;
select pg_temp.expect(not has_table_privilege('anon', 'public.feedback', 'select') and not has_function_privilege('anon', 'public.send_feedback(text, text, text, text, text, text, text, text, text[])', 'execute')
  and not (select public from storage.buckets where id = 'feedback'), 'signed-out visitors can use none of it');

rollback;
