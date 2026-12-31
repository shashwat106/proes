# Load testing: the whole firm at once

Fills the local database to firm scale and has hundreds of simulated employees use the app at the same time,
through real page requests and the same database calls the buttons make. Local Supabase only.

## Firm-scale data

| | |
| --- | --- |
| People | 300 (`load.001`–`load.300@acupro.in`, password `demo123`): 6 partners, 2 admins, 30 seniors, 262 members |
| Teams | 30: one senior each, one partner (each partner is in five teams), 8–9 members. The doer is always a member; the reviewer is the senior (70%) or the partner |
| Client groups | 800 |
| Projects | 6,000 (4,114 active, 91 waiting to close, 920 closed this year, 882 archived) |
| Subprojects | 80,648 |
| Comments / log entries | 40,000 / 150,000 |

## Run it

1. Back up your local data first, and check the dump file exists before loading (in Git Bash on Windows, set `MSYS_NO_PATHCONV=1` or the path is changed and the dump fails) (the load goes into the app's own database, because sign-in only works there):
   `docker exec supabase_db_acupro-practice pg_dump -U supabase_admin -d postgres -Fc -f /tmp/before_load.dump`
2. Load: `node scripts/load/volume.mjs postgres` (about 40 s; refuses to run twice).
3. Build and start the production server (development mode is much slower and not representative):
   `npx next build`, then `npx next start --port 3200`.
4. Simulate:
   - Real working pace: `node scripts/load/simulate.mjs --users 300 --seconds 180 --think 15-45 --base http://127.0.0.1:3200`
   - Stress (each person acts every 1–5 s, about ten times real use): `node scripts/load/simulate.mjs --users 300 --seconds 120 --base http://127.0.0.1:3200`
5. Put your data back: empty the app tables, delete the `load.%` sign-in accounts, then
   `pg_restore -U supabase_admin -d postgres --data-only --disable-triggers -n public -1 /tmp/before_load.dump`.

The report lists each action's count, failures, and timings (p50 = half were faster, p95 = 95 in 100 were faster).
Refusals by business rules (for example "Only the doer can send this for review" after a reassign) are listed
apart from real failures.

## Results (2026-12-17, one laptop, one Next.js server process)

| Run | Actions | Failed | Typical (p50) | p95 |
| --- | ---: | ---: | ---: | ---: |
| Before the fixes, stress | 1,079 | 971 (90%) | 30 s (timeouts) | 30 s |
| After, 300 people at a real pace | 1,865 | 0 | 0.14 s | 0.36 s |
| After, 300 people at stress pace | 3,681 | 0 | 1.7 s (pages queue, saving stays 0.02 s) | 17 s |
| After the second review, 300 people at a real pace | 1,544 | 0 | 0.14 s | 0.42 s |
| Seniors and team roles (2026-12-21), 300 people at a real pace | 1,858 | 0 | 0.14 s | 0.42 s |
| Seniors and team roles (2026-12-21), 300 people at stress pace | 4,032 | 0 | 2.9 s (pages queue, saving stays 0.02 s) | 14 s |
| Random doer and reviewer (2026-12-21), 300 people at a real pace | 1,849 | 0 | 0.11 s | 0.33 s |
| Random doer and reviewer (2026-12-21), 300 people at stress pace | 4,323 | 0 | 1.5 s (pages queue; adding with a random pick 0.02 s) | 12.9 s |
| Edit project, fee required (2026-12-21), 300 people at a real pace | 1,841 | 0 | 0.12 s | 0.34 s |
| Edit project, fee required (2026-12-21), 300 people at stress pace | 4,465 | 0 | 1.4 s (pages queue; an edit 0.02 s) | 13.9 s |
| Groups, send-back reasons, log buttons (2026-12-21), 300 people at a real pace | 1,810 | 0 | 0.15 s (a project log 0.04 s) | 0.49 s |
| Groups, send-back reasons, log buttons (2026-12-21), 300 people at stress pace | 3,405 | 4 (page /teams timeouts) | 1.1 s (pages queue; log reads and edits stay under 0.03 s) | 19 s |
| Edit project moves teams, numbers from 4000 (2026-12-22), 300 people at a real pace | 1,856 | 0 | 0.15 s (an edit 0.07 s, a move 0.12 s) | 0.46 s |
| Edit project moves teams, numbers from 4000 (2026-12-22), 300 people at stress pace, back to back with the code before it | 3,880 | 0 | 0.23 s | 15.6 s |
| The code before it (2026-12-21), same data, run just before | 1,807 | 657 (page timeouts, connection pool) | 17.6 s | 30 s |

What was fixed:
- Row-level security ran its permission functions once per row (a manager's Log took 72 s). The rules now work
  out "my teams and projects" once per query (`20261217000300_fast_access_rules.sql`); the Log takes 0.045 s.
  A check over all 313 people and 6 tables (5 million rows, one database snapshot) found every person sees
  exactly the same rows as under the old rules.
- Missing indexes (`20261217000200_scale_indexes.sql`).
- Counts are made by the database (`project_progress`, `open_work_by_person`) instead of reading every
  subproject; the Overview and Projects lists show 100 rows per page (they sent 3.5–4 MB of HTML each).
- One sign-in check per page instead of three.

Limit found: under stress, one Next.js server process tops out near 45 requests a second (about 15 pages a
second); the database is not the limit. Real use by 300 people is about 5 pages a second. For headroom, host
the app so it runs more than one server process (serverless hosting does this by itself, or two or more
instances behind a load balancer).

The 2026-12-21 stress run had 4 /teams page timeouts out of 3,405 actions; earlier stress runs on the same laptop
had between 0 and 22, and every saving action and log read stayed quick. It is the one-process page limit above,
not the new features: a second real-pace run came in at p95 0.49 s with no failures. The simulated people now also
open project and subproject logs and edit groups (`scripts/load/simulate.mjs`).

On 2026-12-22 the laptop had about 1 GB of free memory, and repeated stress runs on the same data gave very different results
(between 0 and 657 failures). Earlier stress runs that day with the new code, built with Turbopack, had 16, 2, 572 and 273 page timeouts.
Run back to back on the same data, the code before the change failed 657 times and the new code none, so the
failures were the laptop, not the change. Compare versions back to back on the same machine and data, not against old numbers.
The simulation now also moves projects between a partner's teams (`move project`).

## Results with IP addresses and the sign-in log (2026-12-29, same laptop)

Each simulated person now signs in and out, has an address of their own, and has a session the sign-in server knows
(without one, every page sends them to /login).

| Run | Actions | Failed | Typical (p50) | p95 |
| --- | ---: | ---: | ---: | ---: |
| 300 people at a real pace | 2,429 | 0 | 0.11 s | 0.44 s |
| The same after adding group import (80 s) | 1,458 | 0 | 0.04 s | 0.15 s |
| The same after Admin-only project creation (2026-12-30, 60 s, laptop at 61% speed) | 1,274 | 0 | 0.03 s | 0.27 s |
| 300 people at stress pace (75 s) | 2,747 | 0 | 0.12 s (pages queue) | 18.7 s |
| Team list and filter menu fixes (2026-12-30), 300 people at a real pace | 1,746 | 0 | 0.08 s | 0.35 s |
| Top bar and loading sign (2026-12-30), 300 people at a real pace, a shorter run | 1,243 | 0 | 0.04 s | 0.29 s |
| Partner doers, USD fees, old numbers (2026-12-30), 300 people at a real pace | 1,257 | 0 | 0.02 s | 0.13 s |
| Faster pages and proof file rules (2026-12-31), 300 people at a real pace, a shorter run | 1,270 | 0 | 0.05 s | 0.28 s |

All 582 changes in the real-pace run were logged with an address.
