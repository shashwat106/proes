// Runs supabase/tests/access_test.sql inside the local database container and prints the results.
// Every test runs in one transaction that is rolled back, so the data is left as it was.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
const box = "supabase_db_acupro-practice";
execFileSync("docker", ["cp", "supabase/tests/access_test.sql", `${box}:/tmp/access_test.sql`]);
// psql prints the PASS notices on stderr, so read both streams.
const run = spawnSync("docker", ["exec", box, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-t", "-f", "/tmp/access_test.sql"], { encoding: "utf8" });
const out = (run.stdout ?? "") + (run.stderr ?? "");
const lines = (out.match(/(PASS|FAIL).*|ERROR:.*/g) ?? []);
lines.forEach((l) => console.log(l));
// Over the real Auth API: nobody can make an account with a password or an email link (Google only).
// Uses the public URL and key from .env.local, as any browser could.
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l))
  .map((l) => [l.split("=")[0], l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const auth = (path, body) => fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/${path}`, {
  method: "POST", headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "content-type": "application/json" }, body: JSON.stringify(body) });
const stamp = Date.now();
const su = await auth("signup", { email: `no-password-${stamp}@acuproconsulting.com`, password: "Not-allowed-123" });
lines.push(su.ok ? "FAIL: anyone can sign up with a password" : "PASS: nobody can sign up with a password (Google only)");
const ml = await auth("otp", { email: `no-link-${stamp}@acuproconsulting.com`, create_user: true });
lines.push(ml.ok ? "FAIL: anyone can sign up with an email link" : "PASS: nobody can sign up with an email link (Google only)");
const si = await auth("token?grant_type=password", { email: "riya@acupro.in", password: "demo123" });
lines.push(si.ok ? "PASS: existing test accounts still sign in" : "FAIL: existing test accounts cannot sign in");
lines.slice(-3).forEach((l) => console.log(l));
const failed = lines.filter((l) => !l.startsWith("PASS"));
console.log(`\n${lines.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
