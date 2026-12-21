-- Firm-scale load data: ~300 people, 30 teams, 800 client groups, 6,000 projects, ~80,000 subprojects,
-- 40,000 comments, ~150,000 activity log entries, spread over three years.
--
-- For load testing only. Run it on a throwaway copy or on a database you have backed up:
--   node scripts/load/volume.mjs <dbname>
-- It runs as a superuser (psql -U supabase_admin) in one transaction, with no request.jwt.claims set, so
-- auth.uid() is null and the guard triggers (guard_closed, guard_archived) let the setup rows through.
--
-- Every account is load.NNN@acupro.in with the password demo123 (inserted the same way supabase/seed.sql does).
--   load.001-006 partners (each in five teams), load.007-008 admins, load.009-038 seniors (one team each),
--   load.039-300 members (load.039-296 in teams, eight or nine per team; load.297-300 in no team).
-- The doer is always a member, the reviewer the team's senior (70%) or its partner (2026-12-21 rules).
-- People and teams have fixed ids (a0ad0000-... / a0ad0001-...), so the simulator can find them.

\set ON_ERROR_STOP on
set client_min_messages = warning;
select setseed(0.2026);

do $$
begin
  if exists (select 1 from auth.users where email = 'load.001@acupro.in') then
    raise exception 'Load data is already in this database (load.001@acupro.in exists). Use a fresh copy.';
  end if;
  if current_setting('request.jwt.claims', true) is not null and current_setting('request.jwt.claims', true) <> '' then
    raise exception 'Run this without request.jwt.claims set.';
  end if;
end $$;

create function pg_temp.pick(a text[]) returns text language sql volatile as
  $$ select a[1 + floor(random() * array_length(a, 1))::int] $$;

-- ------------------------------------------------------------------ people
create temp table lp on commit drop as
select n,
       ('a0ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid as id,
       'load.' || lpad(n::text, 3, '0') || '@acupro.in' as email,
       (array['Aarav','Vivaan','Aditya','Ananya','Diya','Ishita','Kavya','Rohit','Saanvi','Arnav','Priya','Karan',
              'Nikhil','Pooja','Rahul','Sneha','Varun','Meghna','Siddharth','Tanvi','Harsh','Nisha','Yash','Ritika',
              'Gaurav','Shruti','Manish','Divya','Akash','Lakshmi','Suresh','Bhavna','Deepak','Komal','Pranav','Jyoti'])
         [1 + (n * 7) % 36]
       || ' ' ||
       (array['Sharma','Verma','Iyer','Nair','Reddy','Patel','Shah','Mehta','Gupta','Joshi','Kulkarni','Desai',
              'Menon','Rao','Pillai','Agarwal','Bansal','Chopra','Malhotra','Saxena','Bhat','Kapoor','Sinha','Das',
              'Ghosh','Mishra','Pandey','Trivedi','Jain','Chauhan','Naidu'])[1 + (n * 11) % 31] as name,
       (case when n <= 6 then 'partner' when n <= 8 then 'admin' when n <= 38 then 'senior' else 'member' end)::public.user_role as role
from generate_series(1, 300) n;

-- handle_new_user only lets firm domains in; open acupro.in while the accounts are made (as seed.sql does).
update public.app_settings set allowed_domains = allowed_domains || array['acupro.in'];

with pw as (select extensions.crypt('demo123', extensions.gen_salt('bf')) as h)
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', lp.id, 'authenticated', 'authenticated', lp.email, pw.h, now(),
       '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', lp.name),
       now() - interval '3 years', now(), '', '', '', ''
from lp, pw;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), lp.id, lp.id::text, jsonb_build_object('sub', lp.id::text, 'email', lp.email),
       'email', now(), now(), now()
from lp;

update public.app_settings set allowed_domains = array_remove(allowed_domains, 'acupro.in');

update public.profiles pr set role = lp.role, created_at = now() - interval '3 years' from lp where pr.id = lp.id;

-- ------------------------------------------------------------------ teams
create temp table lt on commit drop as
select t,
       ('a0ad0001-0000-4000-8000-' || lpad(t::text, 12, '0'))::uuid as id,
       'Load team ' || lpad(t::text, 2, '0') as name,
       (select id from lp where n = 8 + t) as senior_id,
       (select id from lp where n = 1 + (t - 1) % 6) as partner_id
from generate_series(1, 30) t;

insert into public.teams (id, name, created_at)
select id, name, now() - interval '3 years' from lt;

-- Each team: its senior, its partner (each partner is in five teams), and eight or nine members.
insert into public.team_members (team_id, user_id)
select lt.id, lp.id from lp join lt on lt.t = ((lp.n - 39) % 30) + 1
where lp.role = 'member' and lp.n <= 296
union all select id, senior_id from lt
union all select id, partner_id from lt;

-- The people who do the work in each team, numbered: 1 is the senior, 2..k the members.
create temp table ltp on commit drop as
select lt.t, 1 as idx, lt.senior_id as user_id from lt
union all
select lt.t, 1 + row_number() over (partition by lt.t order by lp.n)::int, lp.id
from lt join public.team_members m on m.team_id = lt.id join lp on lp.id = m.user_id and lp.role = 'member';
create index on ltp (t, idx);
create temp table lts on commit drop as select t, count(*)::int as k from ltp group by t;

-- ------------------------------------------------------------------ client groups
create temp table lg on commit drop as
select g, gen_random_uuid() as id, nextval('public.client_group_code')::int as code,
       pg_temp.pick(array['Kaveri','Sunrise','Northline','Ganga','Shakti','Vardhman','Sahyadri','Indus','Lotus','Meridian',
                          'Prakash','Trident','Narmada','Aravali','Coromandel','Deccan','Everest','Konark','Malabar','Saffron'])
       || ' ' ||
       pg_temp.pick(array['Foods','Textiles','Logistics','Pharma','Steels','Motors','Agro','Realty','Chemicals','Polymers',
                          'Infotech','Traders','Exports','Ceramics','Packaging','Hospitality','Finance','Engineering'])
       || ' ' || g as name,
       pg_temp.pick(array['Private limited company','Private limited company','Private limited company','LLP','Partnership firm',
                          'Individual','HUF','Public limited company','Trust or society']) as category
from generate_series(1, 800) g;

insert into public.client_groups (id, code, name, category, created_by, created_at)
select id, code, name, category, (select id from lp where n = 7), now() - interval '3 years' from lg;

-- ------------------------------------------------------------------ projects
-- 70% active (1.5% of all waiting for the admin to close), 15% closed within the last year, 15% closed more
-- than a year ago (the Archive).
create temp table lpj0 on commit drop as
select j, gen_random_uuid() as id, nextval('public.project_code')::int as code,
       1 + floor(random() * 30)::int as t, 1 + floor(random() * 800)::int as g,
       random() as rk, random() as ra, random() as rb, random() as rc,
       3 + floor(random() * 22)::int as nsubs  -- Billing and archive plus 2..23 others: about 13.5 a project
from generate_series(1, 6000) j;

create temp table lpj on commit drop as
select x.*,
       case when x.rk < 0.015 then 'waiting' when x.rk < 0.70 then 'active' when x.rk < 0.85 then 'closed' else 'archived' end as kind
from lpj0 x;
alter table lpj add column closed_at timestamptz, add column created_at timestamptz, add column close_date date;
update lpj set closed_at = case kind when 'closed' then now() - (10 + ra * 340) * interval '1 day'
                                     when 'archived' then now() - (380 + ra * 330) * interval '1 day' end;
update lpj set created_at = case when kind in ('active', 'waiting') then now() - (5 + rb * 540) * interval '1 day'
                                 else closed_at - (180 + rb * 330) * interval '1 day' end;
update lpj set close_date = case when kind in ('active') then (now() + (5 + rc * 360) * interval '1 day')::date
                                 when kind = 'waiting' then (now() - rc * 20 * interval '1 day')::date
                                 else closed_at::date end;
create index on lpj (j);

insert into public.projects (id, code, name, client_group_id, team_id, status, created_by, decided_by, created_at,
                             close_date, renewal_date, fee_basis, fee_status, fee,
                             close_requested_at, close_requested_by, closed_at)
select p.id, p.code,
       pg_temp.pick(array['GST compliance','Statutory audit','Income tax returns','Tax audit','Controllership','TDS compliance',
                          'ROC compliance','Internal audit','Advance tax support','Payroll','Transfer pricing','Bookkeeping'])
         || ' FY ' || extract(year from p.created_at)::int || '-' || lpad(((extract(year from p.created_at)::int + 1) % 100)::text, 2, '0'),
       lg.id, lt.id, (case when p.kind in ('closed', 'archived') then 'closed' else 'active' end)::public.project_status,
       lt.senior_id, (select id from lp where n = 7 + (p.j % 2)), p.created_at,
       p.close_date, case when random() < 0.6 then p.close_date + 365 end,
       pg_temp.pick(array['Fixed', 'Monthly retainer', 'Per filing', null]),
       pg_temp.pick(array['Final', 'Final', 'Not yet decided', 'Likely to change']),
       round((20000 + random() * 480000)::numeric, -3),
       case when p.kind = 'waiting' then now() - random() * 10 * interval '1 day' end,
       case when p.kind = 'waiting' then lt.senior_id end,
       p.closed_at
from lpj p join lt on lt.t = p.t join lg on lg.g = p.g;

-- ------------------------------------------------------------------ subprojects
-- Numbers start at 101 within each project (seq 101 is Billing and archive, like create_project makes it).
-- Computed here rather than through next_sub_seq: a set-based insert can't see its own earlier rows.
create temp table ls0 on commit drop as
select p.j, p.id as project_id, p.code as pcode, p.t, p.kind, p.created_at as p_created, p.closed_at, p.close_date,
       s.i, 100 + s.i as seq, (p.code || '-' || (100 + s.i)) as code,
       random() as rcat, random() as rst, random() as rd, random() as rrm, random() as rr, random() as rdue
from lpj p, lateral generate_series(1, p.nsubs) s(i);

create temp table ls on commit drop as
select x.*, gen_random_uuid() as id,
       case when x.i = 1 then 'non_statutory' when x.rcat < 0.5 then 'statutory' when x.rcat < 0.9 then 'non_statutory' else 'meeting' end::public.sub_category as category,
       case when x.i = 1 then x.close_date
            when x.kind in ('closed', 'archived') then least(x.closed_at::date, (x.p_created + x.rdue * 400 * interval '1 day')::date)
            else (x.p_created + x.rdue * 420 * interval '1 day')::date end as due,
       2 + floor(x.rd * (k.k - 1))::int as d_idx,
       k.k
from ls0 x join lts k on k.t = x.t;
alter table ls add column r_idx int, add column status public.sub_status, add column doer_id uuid, add column reviewer_id uuid, add column name text;
-- The doer is a member (d_idx 2..k); the reviewer the team's senior 70% of the time, otherwise its partner.
update ls set status = (case
    when kind in ('closed', 'archived', 'waiting') then 'closed'
    when due < current_date then case when rst < 0.72 then 'closed' when rst < 0.82 then 'submitted' when rst < 0.95 then 'in_progress' else 'not_started' end
    when due < current_date + 30 then case when rst < 0.15 then 'closed' when rst < 0.30 then 'submitted' when rst < 0.65 then 'in_progress' else 'not_started' end
    else case when rst < 0.05 then 'closed' when rst < 0.10 then 'submitted' when rst < 0.30 then 'in_progress' else 'not_started' end
  end)::public.sub_status;
update ls set doer_id = d.user_id, reviewer_id = case when ls.rrm < 0.7 then lt.senior_id else lt.partner_id end
  from ltp d, lt where d.t = ls.t and d.idx = ls.d_idx and lt.t = ls.t;
-- Billing and archive on open projects has nobody yet, as in the app until the team picks someone.
update ls set doer_id = null, reviewer_id = null where i = 1 and kind = 'active';
update ls set name = case
    when i = 1 then 'Billing and archive'
    when category = 'statutory' then pg_temp.pick(array['GSTR-1','GSTR-3B','TDS return 26Q','TDS return 24Q','PF and ESI return',
                                                         'Professional tax return','Advance tax','GSTR-9 annual return','ITR filing','Form 3CD'])
                                     || ', ' || to_char(due, 'FMMonth YYYY')
    when category = 'non_statutory' then pg_temp.pick(array['MIS pack','Bank reconciliation','Vendor ledger reconciliation','ITC reconciliation',
                                                             'Payroll','Fixed asset register','Board pack','Audit query replies','Ageing review'])
                                         || ', ' || to_char(due, 'FMMonth YYYY')
    else pg_temp.pick(array['Kick-off call','Monthly review call','Closing meeting','Partner review']) || ', ' || to_char(due, 'FMMonth YYYY')
  end;
create index on ls (j, i);

insert into public.subprojects (id, project_id, seq, code, name, category, due, doer_id, reviewer_id, status, approval,
                                ack_no, date_filed, created_by, created_at, updated_at, is_billing)
select s.id, s.project_id, s.seq, s.code, s.name, s.category, s.due, s.doer_id, s.reviewer_id, s.status, 'approved',
       case when s.category = 'statutory' and s.status in ('submitted', 'closed') then 'AA' || upper(substr(md5(random()::text), 1, 13)) end,
       case when s.status in ('submitted', 'closed') and s.i > 1 then to_char(s.due - floor(random() * 5)::int, 'DD-MM-YYYY') end,
       lt.senior_id, s.p_created, least(now(), greatest(s.p_created, s.due::timestamptz)), s.i = 1
from ls s join lt on lt.t = s.t;

-- ------------------------------------------------------------------ comments
create temp table lsn on commit drop as
select row_number() over (order by j, i)::int as rn, id, project_id, code, name, t, p_created, closed_at, due, doer_id, reviewer_id, status, kind
from ls;
create index on lsn (rn);

insert into public.comments (subproject_id, author_id, body, created_at)
select s.id,
       coalesce(case when random() < 0.5 then s.reviewer_id else s.doer_id end, lt.senior_id),
       pg_temp.pick(array['Reverse ITC on hotel bills before filing.','Client has not shared the sales register yet.',
                          'Reconciled with 2B, differences are timing only.','Please check the TDS on rent entries.',
                          'Ack. attached.','Waiting for bank statements for the last month.','Done, please review.',
                          'Vendor confirmations pending from two parties.','Spoke to the CFO, figures confirmed.',
                          'Late fee paid along with the return.','Re-check the HSN summary.','Sent the draft to the client for approval.']),
       least(now(), s.p_created + random() * greatest(extract(epoch from (coalesce(s.closed_at, now()) - s.p_created)), 3600) * interval '1 second')
from (select 1 + floor(random() * (select count(*) from lsn))::int as rn from generate_series(1, 40000)) c
join lsn s on s.rn = c.rn
join lt on lt.t = s.t;

-- ------------------------------------------------------------------ activity log
-- One project.create per project, project.close for closed ones, and subproject events for the rest.
insert into public.activity_log (at, actor_id, action, summary, team_id, project_id, subproject_id)
select p.created_at, lt.senior_id, 'project.create', 'Created project ' || pr.code || ' ' || pr.name, lt.id, p.id, null
from lpj p join lt on lt.t = p.t join public.projects pr on pr.id = p.id;

insert into public.activity_log (at, actor_id, action, summary, team_id, project_id, subproject_id)
select p.closed_at, (select id from lp where n = 7), 'project.close', 'Closed project ' || pr.code || ' ' || pr.name, lt.id, p.id, null
from lpj p join lt on lt.t = p.t join public.projects pr on pr.id = p.id
where p.kind in ('closed', 'archived');

insert into public.activity_log (at, actor_id, action, summary, team_id, project_id, subproject_id, old_value, new_value)
select least(now(), s.p_created + random() * greatest(extract(epoch from (coalesce(s.closed_at, now()) - s.p_created)), 3600) * interval '1 second'),
       coalesce(case when e.a in ('subproject.approve', 'subproject.send_back') then s.reviewer_id
                     when e.a in ('subproject.start', 'subproject.submit') then s.doer_id end, lt.senior_id),
       e.a,
       case e.a when 'subproject.start' then 'Started '
                when 'subproject.submit' then 'Sent for review '
                when 'subproject.approve' then 'Reviewed and closed '
                when 'subproject.send_back' then 'Sent back to work in progress '
                when 'subproject.comment' then 'Commented on '
                when 'subproject.due' then 'Changed '
                when 'subproject.reassign' then 'Changed '
                else 'Added ' end
         || s.code || ' ' || s.name
         || case e.a when 'subproject.send_back' then ': please recheck the figures'
                     when 'subproject.comment' then ': client data received'
                     when 'subproject.due' then ': due ' || to_char(s.due - 7, 'DD-MM-YYYY') || ' → ' || to_char(s.due, 'DD-MM-YYYY')
                     when 'subproject.reassign' then ': doer changed'
                     else '' end,
       lt.id, s.project_id, s.id,
       case when e.a = 'subproject.due' then jsonb_build_object('due', s.due - 7) end,
       case when e.a = 'subproject.due' then jsonb_build_object('due', s.due) end
from (select 1 + floor(random() * (select count(*) from lsn))::int as rn,
             pg_temp.pick(array['subproject.start','subproject.start','subproject.submit','subproject.submit','subproject.approve',
                                'subproject.approve','subproject.send_back','subproject.comment','subproject.due','subproject.reassign',
                                'subproject.create']) as a
      from generate_series(1, 142000)) e
join lsn s on s.rn = e.rn
join lt on lt.t = s.t;

-- ------------------------------------------------------------------ check
do $$
declare bad int;
begin
  -- Only the load data: older data may break the 2026-12-21 rules (the app keeps those people until changed).
  select count(*) into bad from public.subprojects s join public.projects p on p.id = s.project_id
  where p.team_id in (select id from lt)
    and ((s.doer_id is not null and not public.in_project_team(p.team_id, s.doer_id))
      or (s.reviewer_id is not null and not public.in_project_team(p.team_id, s.reviewer_id)));
  if bad > 0 then raise exception '% subprojects have a doer or reviewer outside the project''s team.', bad; end if;
  select count(*) into bad from public.subprojects s join public.projects p on p.id = s.project_id
    left join public.profiles d on d.id = s.doer_id left join public.profiles r on r.id = s.reviewer_id
  where p.team_id in (select id from lt)
    and ((d.id is not null and d.role not in ('member', 'senior')) or (r.id is not null and r.role not in ('senior', 'partner')));
  if bad > 0 then raise exception '% subprojects have a doer or reviewer of the wrong level.', bad; end if;
end $$;
