// Runs supabase/tests/access_test.sql inside the local database container and prints the results.
// Every test runs in one transaction that is rolled back, so the data is left as it was.
import { execFileSync, spawnSync } from "node:child_process";
const box = "supabase_db_acupro-practice";
execFileSync("docker", ["cp", "supabase/tests/access_test.sql", `${box}:/tmp/access_test.sql`]);
// psql prints the PASS notices on stderr, so read both streams.
const run = spawnSync("docker", ["exec", box, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-t", "-f", "/tmp/access_test.sql"], { encoding: "utf8" });
const out = (run.stdout ?? "") + (run.stderr ?? "");
const lines = (out.match(/(PASS|FAIL).*|ERROR:.*/g) ?? []);
lines.forEach((l) => console.log(l));
const failed = lines.filter((l) => !l.startsWith("PASS"));
console.log(`\n${lines.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
