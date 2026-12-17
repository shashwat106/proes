// Loads firm-scale test data (scripts/load/volume.sql) into a database in the local Supabase container, then
// prints row counts. For load testing only: use a throwaway copy, or back up first.
//
//   node scripts/load/volume.mjs <dbname>          e.g. acupro_load_dev, or postgres (the app's own database)
//   node scripts/load/volume.mjs <dbname> --copy   first make <dbname> as a fresh copy of postgres (drops it if it exists)
//   node scripts/load/volume.mjs <dbname> --drop   drop <dbname> (never postgres) and stop
//   node scripts/load/volume.mjs <dbname> --counts only print the row counts
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const box = "supabase_db_acupro-practice";
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const db = args.find((a) => !a.startsWith("--"));
if (!db || !/^[a-z_][a-z0-9_]*$/.test(db)) {
  console.error("Usage: node scripts/load/volume.mjs <dbname> [--copy | --drop]");
  process.exit(2);
}
const sh = (cmd) => spawnSync("docker", ["exec", box, "bash", "-c", cmd], { encoding: "utf8", maxBuffer: 1 << 28 });
const must = (r, what) => {
  if (r.status !== 0) { console.error(`${what} failed:\n${r.stderr || r.stdout}`); process.exit(1); }
  return r.stdout;
};
const secs = (t0) => ((Date.now() - t0) / 1000).toFixed(1) + " s";

if (args.includes("--drop")) {
  if (db === "postgres") { console.error("Refusing to drop postgres."); process.exit(2); }
  must(sh(`psql -U supabase_admin -d postgres -q -c 'drop database if exists ${db}'`), "drop");
  console.log(`Dropped ${db}.`);
  process.exit(0);
}

if (args.includes("--copy")) {
  if (db === "postgres") { console.error("--copy makes a new database; pick another name."); process.exit(2); }
  const t0 = Date.now();
  must(sh(`psql -U supabase_admin -d postgres -q -c 'drop database if exists ${db}' -c 'create database ${db}'`
    + ` && pg_dump -U supabase_admin -d postgres | psql -U supabase_admin -q -d ${db} > /dev/null 2>&1`), "copy");
  console.log(`Copied postgres to ${db} in ${secs(t0)}.`);
}

if (!args.includes("--counts")) {
  execFileSync("docker", ["cp", join(here, "volume.sql"), `${box}:/tmp/volume.sql`]);
  let t0 = Date.now();
  console.log(`Loading into ${db} ...`);
  must(sh(`psql -U supabase_admin -d ${db} -1 -v ON_ERROR_STOP=1 -q -f /tmp/volume.sql`), "volume.sql");
  console.log(`volume.sql finished in ${secs(t0)}.`);
  t0 = Date.now();
  must(sh(`psql -U supabase_admin -d ${db} -q -c 'vacuum analyze'`), "vacuum analyze");
  console.log(`vacuum analyze finished in ${secs(t0)}.`);
  sh("rm -f /tmp/volume.sql");
}

const counts = must(sh(`psql -U supabase_admin -d ${db} -c "
  select 'auth.users' as table_name, count(*) as rows from auth.users
  union all select 'profiles', count(*) from public.profiles
  union all select 'teams', count(*) from public.teams
  union all select 'team_members', count(*) from public.team_members
  union all select 'client_groups', count(*) from public.client_groups
  union all select 'projects', count(*) from public.projects
  union all select 'subprojects', count(*) from public.subprojects
  union all select 'comments', count(*) from public.comments
  union all select 'activity_log', count(*) from public.activity_log"
  -c "select role, count(*) from public.profiles where email like 'load.%' group by role order by role"
  -c "select case when status = 'active' and close_requested_at is not null then 'waiting to close'
                  when status = 'closed' and public.is_archived(p) then 'archived' else status::text end as project_kind, count(*)
      from public.projects p group by 1 order by 1"
  -c "select status, count(*) from public.subprojects group by 1 order by 1"`.replace(/\s*\n\s*/g, " ")), "counts");
console.log(counts);
