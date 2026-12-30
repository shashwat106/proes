-- Local test data only. Every test account uses the password demo123.
-- Real sign-in is Google Workspace; these accounts exist so each level can be tried locally.

-- The sample accounts use the made-up domain acupro.in, which is not a firm domain.
-- Let it in only while they are created, then take it out again.
update public.app_settings set allowed_domains = allowed_domains || array['acupro.in'];

do $$
declare
  u record;
begin
  for u in select * from (values
    ('11111111-0000-0000-0000-000000000001'::uuid, 'vikram@acupro.in', 'Vikram Nair'),
    ('11111111-0000-0000-0000-000000000002'::uuid, 'neha@acupro.in',   'Neha Iyer'),
    ('11111111-0000-0000-0000-000000000003'::uuid, 'arjun@acupro.in',  'Arjun Mehta'),
    ('11111111-0000-0000-0000-000000000004'::uuid, 'meera@acupro.in',  'Meera Pillai'),
    ('11111111-0000-0000-0000-000000000005'::uuid, 'dev@acupro.in',    'Dev Patel'),
    ('11111111-0000-0000-0000-000000000006'::uuid, 'riya@acupro.in',   'Riya Shah'),
    ('11111111-0000-0000-0000-000000000007'::uuid, 'kabir@acupro.in',  'Kabir Rao'),
    ('11111111-0000-0000-0000-000000000008'::uuid, 'sana@acupro.in',   'Sana Khan'),
    ('11111111-0000-0000-0000-000000000009'::uuid, 'tara@acupro.in',   'Tara Joshi'),
    ('11111111-0000-0000-0000-00000000000a'::uuid, 'ishaan@acupro.in', 'Ishaan Gupta'),
    ('11111111-0000-0000-0000-00000000000b'::uuid, 'pooja@acupro.in',  'Pooja Menon'),
    -- a new sign-in: a team member in no team yet
    ('11111111-0000-0000-0000-00000000000c'::uuid, 'aman@acupro.in',   'Aman Kapoor'),
    -- someone who has left the firm
    ('11111111-0000-0000-0000-00000000000d'::uuid, 'rohan@acupro.in',  'Rohan Das')
  ) as t(id, email, name)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
            extensions.crypt('demo123', extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name), now(), now(),
            '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email),
            'email', now(), now(), now());
  end loop;
end $$;

update public.app_settings set allowed_domains = array_remove(allowed_domains, 'acupro.in');

update public.profiles set role = 'partner' where email = 'vikram@acupro.in';
update public.profiles set role = 'admin'   where email = 'neha@acupro.in';
update public.profiles set role = 'senior'  where email in ('arjun@acupro.in', 'meera@acupro.in', 'dev@acupro.in');
update public.profiles set role = 'member'  where email in ('riya@acupro.in', 'kabir@acupro.in', 'sana@acupro.in', 'tara@acupro.in', 'ishaan@acupro.in', 'pooja@acupro.in');
-- Aman keeps the default level a new sign-in gets (member). Rohan has left.
update public.profiles set left_at = now() - interval '40 days', last_day = current_date - 41, active = false where email = 'rohan@acupro.in';

-- Teams have no manager (2026-12-21): a team is its people, of any level but admin.
insert into public.teams (id, name) values
  ('22222222-0000-0000-0000-00000000000a', 'Team A'),
  ('22222222-0000-0000-0000-00000000000b', 'Team B'),
  ('22222222-0000-0000-0000-00000000000c', 'Team C'),
  ('22222222-0000-0000-0000-00000000000d', 'Team D');

insert into public.team_members (team_id, user_id) values
  ('22222222-0000-0000-0000-00000000000a', '11111111-0000-0000-0000-000000000006'),
  ('22222222-0000-0000-0000-00000000000a', '11111111-0000-0000-0000-000000000007'),
  ('22222222-0000-0000-0000-00000000000b', '11111111-0000-0000-0000-000000000008'),
  ('22222222-0000-0000-0000-00000000000c', '11111111-0000-0000-0000-000000000009'),
  ('22222222-0000-0000-0000-00000000000d', '11111111-0000-0000-0000-00000000000a'),
  ('22222222-0000-0000-0000-00000000000d', '11111111-0000-0000-0000-00000000000b'),
  -- Seniors: Arjun is in two teams, to try the team picker as a senior.
  ('22222222-0000-0000-0000-00000000000a', '11111111-0000-0000-0000-000000000003'),
  ('22222222-0000-0000-0000-00000000000d', '11111111-0000-0000-0000-000000000003'),
  ('22222222-0000-0000-0000-00000000000b', '11111111-0000-0000-0000-000000000004'),
  ('22222222-0000-0000-0000-00000000000c', '11111111-0000-0000-0000-000000000005'),
  -- Vikram, the partner, is in Teams A and B only: he does not see Teams C and D.
  ('22222222-0000-0000-0000-00000000000a', '11111111-0000-0000-0000-000000000001'),
  ('22222222-0000-0000-0000-00000000000b', '11111111-0000-0000-0000-000000000001');

-- Sunrise Textiles keeps an old legal-form category, and Old Mills is deactivated, as some live groups are.
insert into public.client_groups (id, code, name, category, active, deactivated_at) values
  ('33333333-0000-0000-0000-000000000001', 5001, 'ABC Group', 'Domestic Company', true, null),
  ('33333333-0000-0000-0000-000000000002', 5002, 'Kaveri Foods', 'Start-up', true, null),
  ('33333333-0000-0000-0000-000000000003', 5003, 'Northline Logistics', 'Multinational Corporation', true, null),
  ('33333333-0000-0000-0000-000000000004', 5004, 'Sunrise Textiles', 'Private limited company', true, null),
  ('33333333-0000-0000-0000-000000000005', 5005, 'Old Mills', 'Domestic Company', false, now() - interval '30 days');
select setval('public.client_group_code', 5005);

insert into public.projects (id, code, name, client_group_id, team_id, status, created_by, decided_by, fee, fee_status) values
  ('44444444-0000-0000-0000-000000020015', 20015, 'GST compliance FY 2027-28', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', 'active', '11111111-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 120000, 'Final'),
  ('44444444-0000-0000-0000-000000020021', 20021, 'GST compliance FY 2027-28', '33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', 'active', '11111111-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 90000, 'Final'),
  ('44444444-0000-0000-0000-000000020019', 20019, 'Statutory audit FY 2026-27', '33333333-0000-0000-0000-000000000003', '22222222-0000-0000-0000-00000000000b', 'active', '11111111-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000001', 450000, 'Final'),
  ('44444444-0000-0000-0000-000000020024', 20024, 'Controllership FY 2027-28', '33333333-0000-0000-0000-000000000004', '22222222-0000-0000-0000-00000000000c', 'active', '11111111-0000-0000-0000-000000000005', '11111111-0000-0000-0000-000000000001', 300000, 'Final'),
  ('44444444-0000-0000-0000-000000020027', 20027, 'Income tax returns AY 2027-28', '33333333-0000-0000-0000-000000000004', '22222222-0000-0000-0000-00000000000d', 'active', '11111111-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', 60000, 'Final'),
  ('44444444-0000-0000-0000-000000020030', 20030, 'Advance tax support FY 2027-28', '33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', 'active', '11111111-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000003', 40000, 'Final');
select setval('public.project_code', 4000, false);  -- projects made in the app go on from 4000

-- (project, seq, name, category, days from today until due, doer, reviewer, status, ack, filed)
-- Doers are team members or seniors, reviewers seniors or partners (2026-12-21).
insert into public.subprojects (project_id, seq, code, name, category, due, doer_id, reviewer_id, status, ack_no, date_filed, created_by)
select ('44444444-0000-0000-0000-0000000' || p)::uuid, seq + 100, p || '-' || (seq + 100), name, cat::public.sub_category, current_date + due::int,
       ('11111111-0000-0000-0000-00000000000' || d)::uuid, ('11111111-0000-0000-0000-00000000000' || r)::uuid,
       st::public.sub_status, ack, filed, '11111111-0000-0000-0000-000000000003'
from (values
  ('20015', 1, 'MIS pack, May', 'non_statutory', '-5', 6, 3, 'closed', null, null),
  ('20015', 2, 'Reconcile vendor ledger differences', 'meeting', '4', 6, 3, 'not_started', null, null),
  ('20015', 3, 'GSTR-1, May', 'statutory', '-3', 6, 3, 'submitted', 'AA270627031455P', '10-06-2027'),
  ('20015', 4, 'GSTR-3B, May', 'statutory', '6', 6, 3, 'in_progress', null, null),
  ('20015', 5, 'GSTR-1, June', 'statutory', '27', 7, 1, 'not_started', null, null),
  ('20015', 6, 'ITC reconciliation, Q1', 'non_statutory', '31', 7, 3, 'not_started', null, null),
  ('20015', 7, 'TDS return 26Q, Q4', 'statutory', '-5', 6, 1, 'in_progress', null, null),
  ('20021', 1, 'GSTR-1, May', 'statutory', '-5', 7, 1, 'closed', 'AA330627011200R', '09-06-2027'),
  ('20021', 2, 'GSTR-3B, May', 'statutory', '6', 7, 1, 'submitted', 'AA330627099871R', '14-06-2027'),
  ('20019', 1, 'Audit report sign-off', 'non_statutory', '16', 8, 4, 'in_progress', null, null),
  ('20019', 2, 'Management letter', 'non_statutory', '26', 8, 4, 'not_started', null, null),
  ('20024', 1, 'April close', 'non_statutory', '-35', 9, 5, 'closed', null, null),
  ('20024', 2, 'Payroll, June', 'non_statutory', '16', 9, 5, 'in_progress', null, null),
  ('20027', 1, 'ITR-6 filing', 'statutory', '20', 7, 3, 'not_started', null, null),
  ('20027', 2, 'Tax audit report 3CD', 'non_statutory', '12', 8, 3, 'in_progress', null, null)
) as v(p, seq, name, cat, due, d, r, st, ack, filed);

-- Team D's own members do its work.
update public.subprojects set doer_id = '11111111-0000-0000-0000-00000000000a' where code = '20027-101';
update public.subprojects set doer_id = '11111111-0000-0000-0000-00000000000b' where code = '20027-102';

insert into public.comments (subproject_id, author_id, body)
select id, '11111111-0000-0000-0000-000000000003', 'Reverse ITC on hotel bills before filing.'
from public.subprojects where code = '20015-104';

insert into public.activity_log (at, actor_id, action, summary, team_id, project_id, subproject_id)
select '2027-06-14 16:20+05:30', '11111111-0000-0000-0000-000000000003', 'subproject.send_back',
       'Sent back 20015-104 GSTR-3B, May: reverse ITC on hotel bills before filing',
       '22222222-0000-0000-0000-00000000000a', project_id, id
from public.subprojects where code = '20015-104';
