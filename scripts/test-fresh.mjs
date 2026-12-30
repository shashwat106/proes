// Runs supabase/tests/access_test.sql on a throwaway copy of the local database, reloaded with the fresh
// sample data from supabase/seed.sql, then deletes the copy. Your own local data is never touched.
// Use this when your local data has drifted from the sample data (for example older subproject numbers).
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const box = "supabase_db_acupro-practice";
const copy = "acupro_fresh_test";
const sh = (cmd) => spawnSync("docker", ["exec", box, "bash", "-c", cmd], { encoding: "utf8", maxBuffer: 1 << 28 });

const dir = mkdtempSync(join(tmpdir(), "acupro-fresh-"));
try {
  const reset = [
    "set storage.allow_delete_query = 'true';",
    "delete from storage.objects where bucket_id = 'feedback';",
    "truncate public.feedback_files, public.feedback, public.sign_events, public.activity_log, public.attachments, public.comments, public.subprojects, public.projects,",
    "  public.client_groups, public.team_members, public.teams cascade;",
    "delete from public.profiles where email like '%@acupro.in';",
    "delete from auth.users where email like '%@acupro.in';",
    readFileSync("supabase/seed.sql", "utf8"),
  ].join("\n");
  writeFileSync(join(dir, "fresh.sql"), reset);
  execFileSync("docker", ["cp", join(dir, "fresh.sql"), `${box}:/tmp/fresh.sql`]);
  execFileSync("docker", ["cp", "supabase/tests/access_test.sql", `${box}:/tmp/access_test.sql`]);

  const made = sh(`psql -U supabase_admin -d postgres -q -c 'drop database if exists ${copy}' -c 'create database ${copy}'`
    + ` && pg_dump -U supabase_admin -d postgres | psql -U supabase_admin -q -d ${copy} > /dev/null 2>&1`
    + ` && psql -U supabase_admin -d ${copy} -1 -v ON_ERROR_STOP=1 -q -f /tmp/fresh.sql`);
  if (made.status !== 0) { console.error(made.stderr || made.stdout); process.exitCode = 1; }
  else {
    const run = sh(`psql -U postgres -d ${copy} -v ON_ERROR_STOP=1 -q -t -f /tmp/access_test.sql`);
    const lines = ((run.stdout ?? "") + (run.stderr ?? "")).match(/(PASS|FAIL).*|ERROR:.*/g) ?? [];
    lines.forEach((l) => console.log(l));
    const failed = lines.filter((l) => !l.startsWith("PASS"));
    const passed = lines.length - failed.length;
    console.log(`\n${passed} passed, ${failed.length} failed (fresh sample data)`);
    // A run only counts when psql finished cleanly and actually ran tests: a crash, a stop part-way (the first
    // failure stops the file) or an empty run is a failure, never a quiet success.
    if (run.status !== 0) console.error(`The test file stopped early (psql exit ${run.status}); tests after that point did not run.`);
    if (passed === 0) console.error("No tests ran.");
    if (failed.length || run.status !== 0 || passed === 0) process.exitCode = 1;
  }
} finally {
  sh(`psql -U supabase_admin -d postgres -q -c 'drop database if exists ${copy}'; rm -f /tmp/fresh.sql`);
  rmSync(dir, { recursive: true, force: true });
}
