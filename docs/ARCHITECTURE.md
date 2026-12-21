# How the code is organised

One Next.js app and one Postgres database (Supabase), organised by business area ("feature").
Each feature folder holds everything for that area, so a change to, say, imports touches `src/features/imports/` and little else.

```
src/
  app/                 Pages and routes only (Next.js requires them here). A page reads through a feature's
                       repository and lays out components. No database code in pages.
  features/
    authentication/    Sign-in, sign-out, idle sign-out, test logins
    subprojects/       The work itself: lists, work window, doer/reviewer, due dates, search
    projects/          Projects, closing, the project page
    client-groups/     Client groups
    imports/           Excel imports (projects, subprojects)
    exports/           Excel export
    employees/         People: levels, access, team membership
    teams/             Teams and the people in them
    handover/          Moving someone to Left and handing over their work
    attachments/       Proof files
    activity-log/      The log
    overview/          The partner's Overview counts
  components/
    ui/                Small shared pieces (StatusTag)
    layout/            The menu and page frame
    shared/            Shared widgets used by several features (ListSearch)
  lib/
    database/          Supabase clients, paging (allRows), must(), rpc(), settings
    authentication/    Who is signed in (requireMe), the site address
    validation/        Shared checks (isUuid)
    errors/            The Result type every action returns
    utils/             Dates, money and labels (labels.ts), spreadsheet reading (sheet.ts)
  config/              Every fixed value: business rules, statuses, app names, environment
  types/               Shapes shared across features (Role, Person, Sub, Status)
supabase/
  migrations/          The database: tables, row-level security, and the functions that make every change
  tests/               Permission and rule tests (access_test.sql), run by npm run test:fresh
tests/
  unit/                Unit tests for pure logic, run by npm run test:unit
  support/             Lets Node's test runner read the app's TypeScript
scripts/
  load/                Firm-scale sample data and the many-users simulation (docs/LOAD_TESTING.md)
docs/                  This file
```

## Inside a feature

| File | What it does |
| --- | --- |
| `components/` | The feature's screens and widgets |
| `x.actions.ts` | Server actions: what a button calls. Checks input, then calls one database function |
| `x.repository.ts` | Reads for pages (server only). Raises errors; pages never get a silently empty list |
| `x.validation.ts` | Input checks shared by the screen and the action |
| `x.types.ts` | The feature's own data shapes |
| `x.model.ts` | Small pure helpers about the feature's data |

## Where the business rules live

In the database. Every change goes through a Postgres function (`supabase/migrations`), for example
`act_on_subproject`, `create_project` or `hand_over_and_leave`. Each one checks who the caller is and what
they may do, changes everything in one transaction, and writes the activity log. Row-level security decides
what each person can read.

So there is no separate TypeScript "service" layer: it would copy rules that already live in the database,
and two copies drift apart. Actions only check input for a friendly message, then call the function.

## Rules for new code

- A page never calls the database directly: add a function to the feature's repository.
- A list that can grow past 1000 rows is read with `allRows()` (or `allRowsAtOnce()` for lists read on every
  visit) and a stable order ending in `.order("id")`. A list people scroll shows 100 rows a page (`Pager`).
- Counts and totals are made by the database (a view with `security_invoker = true`), never by reading every row.
- Row-level security never calls a function once per row: wrap it as `(select fn())`, or compare against a
  set-returning helper (`id in (select public.my_team_project_ids())`). Check a new rule at firm scale.
- Reads go through `must()` or `allRows()`, which raise errors. A failed read shows the error screen.
- No fixed number or name in code: add it to `src/config/`. Rules the database also enforces are marked (db).
- Dates are the firm's (India) dates: use `firmDate()` and `todayIso()`, never `.slice(0, 10)` on a timestamp.
- Every change is a database function with `security definer`, `set search_path = ''`, and
  `revoke ... from public, anon; grant ... to authenticated`. Tables stay read-only to the app.
- Before pushing: `npx tsc --noEmit`, `npx eslint src`, `npm test` (unit + database tests) and `npx next build`.
