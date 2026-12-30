// Simulates many employees using Acupro at once: page loads through Next.js as each signed-in person, and writes
// through the same database functions the app's actions call (act_on_subproject, reassign_subproject, change_due),
// with the person's own token, so row-level security and every check in the database apply.
//
//   node scripts/load/simulate.mjs [--users 300] [--seconds 120] [--base http://127.0.0.1:3000]
//                                  [--accounts load|sample] [--auth mint|signin] [--ramp 20] [--timeout 30]
//
// --accounts load    the load.NNN@acupro.in people from scripts/load/volume.sql (default)
// --accounts sample  the sample people from supabase/seed.sql (riya, kabir, meera, vikram, neha)
// --auth mint        (default) make each person's access token locally, signed with the local JWT secret that
//                    `supabase status` prints. No sign-in requests, so Supabase Auth's sign-in limit doesn't apply.
//                    Local Supabase only: a real project's secret is never available here.
// --auth signin      sign in once per person with demo123, paced under Auth's limit (30 per 5 minutes), and keep
//                    the sessions in scripts/load/.sessions.json; later runs refresh them with the refresh token.
//
// Reads the account list (id, email, level) from the local database container with docker.
// Needs the app running at --base and local Supabase running. Uses only Node built-ins and @supabase/supabase-js.
import { execSync, spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const BOX = "supabase_db_acupro-practice";
const SESSIONS = join(here, ".sessions.json");
const SAMPLE = ["riya@acupro.in", "kabir@acupro.in", "meera@acupro.in", "vikram@acupro.in", "neha@acupro.in"];

// ------------------------------------------------------------------ options
const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : dflt;
};
const USERS = Number(opt("users", 300));
const SECONDS = Number(opt("seconds", 120));
const BASE = opt("base", "http://127.0.0.1:3000").replace(/\/$/, "");
const ACCOUNTS = opt("accounts", "load");
const AUTH = opt("auth", "mint");
const RAMP = Number(opt("ramp", Math.round(Math.min(20, SECONDS / 3))));
// Pause between one person's actions, in seconds ("1-5" = stress pace; "15-45" is closer to a person at work).
const [THINK_MIN, THINK_MAX] = String(opt("think", "1-5")).split("-").map(Number);
const TIMEOUT_MS = Number(opt("timeout", 30)) * 1000;
if (!(USERS > 0) || !(SECONDS > 0) || !["load", "sample"].includes(ACCOUNTS) || !["mint", "signin"].includes(AUTH)) {
  console.error("Usage: node scripts/load/simulate.mjs [--users N] [--seconds D] [--base URL] [--accounts load|sample] [--auth mint|signin]");
  process.exit(2);
}

// ------------------------------------------------------------------ local Supabase
const status = JSON.parse(execSync("npx supabase status -o json", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const API = status.API_URL.replace(/\/$/, "");
const ANON = status.ANON_KEY;
const COOKIE = `sb-${new URL(API).hostname.split(".")[0]}-auth-token`; // as src/lib/supabase/host.ts names it

function psql(sql) {
  const r = spawnSync("docker", ["exec", BOX, "psql", "-U", "postgres", "-d", "postgres", "-At", "-F", "\t", "-c", sql], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr || "psql failed");
  return r.stdout.trim().split("\n").filter(Boolean).map((l) => l.split("\t"));
}

const where = ACCOUNTS === "sample"
  ? `email in (${SAMPLE.map((e) => `'${e}'`).join(",")})`
  : "email like 'load.%@acupro.in'";
const accounts = psql(`select id, email, full_name, role from public.profiles
  where ${where} and active and role is not null and (left_at is null or left_at > now()) order by email`)
  .map(([id, email, full_name, role]) => ({ id, email, full_name, role }));
if (!accounts.length) {
  console.error(ACCOUNTS === "load"
    ? "No load.NNN@acupro.in accounts in the app's database. Load them first: node scripts/load/volume.mjs postgres"
    : "The sample accounts are missing from the app's database.");
  process.exit(1);
}

// ------------------------------------------------------------------ auth
const b64u = (s) => Buffer.from(s).toString("base64url");
// The sign-in server refuses a token whose session it does not know, so each made-up session is put on its list first
// (this computer's database only; they go when the load.% accounts are deleted).
const sessionIds = new Map();
function registerSessions(list) {
  list.forEach((a) => sessionIds.set(a.id, randomUUID()));
  psql(`insert into auth.sessions (id, user_id, created_at, updated_at, aal) values ${
    list.map((a) => `('${sessionIds.get(a.id)}', '${a.id}', now(), now(), 'aal1')`).join(",")}`);
}
function mint(acc, lifetime) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify({
    aud: "authenticated", exp: now + lifetime, iat: now, iss: `${API}/auth/v1`, sub: acc.id, email: acc.email,
    session_id: sessionIds.get(acc.id), phone: "", role: "authenticated", aal: "aal1", amr: [{ method: "password", timestamp: now }], is_anonymous: false,
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { full_name: acc.full_name },
  }));
  const sig = createHmac("sha256", status.JWT_SECRET).update(`${head}.${body}`).digest("base64url");
  return {
    access_token: `${head}.${body}.${sig}`, token_type: "bearer", expires_in: lifetime, expires_at: now + lifetime,
    // Never used: the token outlives the run, so nothing tries to refresh it.
    refresh_token: "minted-for-load-test",
    user: { id: acc.id, aud: "authenticated", role: "authenticated", email: acc.email, app_metadata: { provider: "email" }, user_metadata: { full_name: acc.full_name } },
  };
}

async function authPost(grant, payload) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=${grant}`, {
    method: "POST", headers: { apikey: ANON, "content-type": "application/json" }, body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.msg || j.error_description || j.message || `HTTP ${r.status}`), { status: r.status });
  return j;
}

async function signedInSessions(list, needUntil) {
  const cache = existsSync(SESSIONS) ? JSON.parse(readFileSync(SESSIONS, "utf8")) : {};
  const save = () => writeFileSync(SESSIONS, JSON.stringify(cache));
  const fresh = (s) => s && s.expires_at > needUntil;
  let lastSignIn = 0;
  const SIGNIN_GAP_MS = 10_500; // under 30 sign-ins per 5 minutes
  for (const acc of list) {
    if (fresh(cache[acc.email])) continue;
    if (cache[acc.email]?.refresh_token) {
      try { cache[acc.email] = await authPost("refresh_token", { refresh_token: cache[acc.email].refresh_token }); save(); continue; }
      catch (e) { if (e.status === 429) await new Promise((r) => setTimeout(r, 30_000)); }
    }
    const wait = lastSignIn + SIGNIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    process.stdout.write(`  signing in ${acc.email} ... `);
    for (let attempt = 0; ; attempt++) {
      try {
        lastSignIn = Date.now();
        cache[acc.email] = await authPost("password", { email: acc.email, password: "demo123" });
        save(); console.log("ok"); break;
      } catch (e) {
        if (e.status === 429 && attempt < 10) { await new Promise((r) => setTimeout(r, 30_000)); continue; }
        console.log(e.message); throw e;
      }
    }
    if (!fresh(cache[acc.email])) {
      console.log(`  note: Auth gives ${Math.round((cache[acc.email].expires_at - Date.now() / 1000) / 60)} min tokens; a longer run outlives them.`);
    }
  }
  return cache;
}

// The cookie @supabase/ssr reads (cookieEncoding "base64url"): "base64-" + base64url(JSON session), split into
// name.0, name.1, ... when longer than 3180 characters.
function authCookie(session) {
  const value = "base64-" + b64u(JSON.stringify(session));
  const MAX = 3180;
  if (value.length <= MAX) return `${COOKIE}=${value}`;
  const parts = [];
  for (let i = 0; i * MAX < value.length; i++) parts.push(`${COOKIE}.${i}=${value.slice(i * MAX, (i + 1) * MAX)}`);
  return parts.join("; ");
}

// ------------------------------------------------------------------ metrics
const stats = new Map();
let httpRequests = 0;
const stat = (name) => {
  if (!stats.has(name)) stats.set(name, { n: 0, ok: 0, refused: 0, failed: 0, lat: [], refusals: new Map(), failures: new Map() });
  return stats.get(name);
};
const bump = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);

// Messages the database raises on purpose when someone may not do something, or the work moved on meanwhile
// (another person acted first). These are the app working correctly, not failures.
const REFUSAL = [
  /^Only the /, /cannot/i, /can no longer be changed/, /waiting for the admin/, /^Closed work/, /must be different people/,
  /^Pick someone from this project/, /^Subproject not found/, /^Add the ack/, /^Write a comment/, /^Add a comment/,
  /is archived/, /reached its last subproject number/, /^That person cannot be given work/,
];
class Refusal extends Error {}
class Failure extends Error {}
// Nothing to do for this action right now (no work of that kind): not counted; the person picks something else.
class Skip extends Error {}

function classify(err) {
  const msg = String(err?.message ?? err);
  if (err instanceof Refusal) return ["refused", msg];
  if (err?.name === "TimeoutError" || err?.name === "AbortError" || /timeout|aborted/i.test(msg)) return ["failed", "timeout"];
  return ["failed", msg.slice(0, 160)];
}

async function timed(name, fn) {
  const t = performance.now();
  let s;
  try {
    await fn();
    s = stat(name);
    s.ok++;
  } catch (e) {
    if (e instanceof Skip) return false;
    s = stat(name);
    const [kind, msg] = classify(e);
    if (kind === "refused") { s.refused++; bump(s.refusals, msg); } else { s.failed++; bump(s.failures, msg); }
  } finally {
    if (s) { s.n++; s.lat.push(performance.now() - t); }
  }
  return true;
}

// A database call through supabase-js: refusals are expected, anything else (5xx, deadlock, statement timeout,
// network) is a real failure.
async function db(promiseLike) {
  httpRequests++;
  const r = await promiseLike;
  if (r.error) {
    const m = r.error.message ?? String(r.error);
    if (r.status && r.status < 500 && REFUSAL.some((re) => re.test(m))) throw new Refusal(m);
    throw new Failure(`${r.status ?? "?"} ${r.error.code ?? ""} ${m}`.trim());
  }
  return r.data;
}

// ------------------------------------------------------------------ one employee
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const iso = (d) => d.toISOString().slice(0, 10);
const dmy = (d) => iso(d).split("-").reverse().join("-");
const weighted = (table) => {
  const total = table.reduce((t, [, w]) => t + w, 0);
  let x = Math.random() * total;
  for (const [k, w] of table) if ((x -= w) < 0) return k;
  return table[0][0];
};

const WEIGHTS = {
  member: [
    ["page /work", 16], ["page /work by project", 7], ["page /work to review", 4], ["page /teams", 10], ["page /log", 2],
    ["open subproject", 12], ["search", 3], ["start", 6], ["submit", 6], ["approve", 5], ["send back", 2],
    ["comment", 6], ["reassign", 3], ["change due", 4], ["add, random people", 2], ["project log", 3], ["subproject log", 3],
  ],
  partner: [
    ["page /overview", 10], ["page /overview tab", 8], ["page /projects", 6], ["page /projects tab", 3], ["page /teams", 6],
    ["page /log", 5], ["open subproject", 4], ["comment", 1], ["approve", 3], ["send back", 1], ["edit project", 1],
    ["project log", 3], ["subproject log", 2], ["edit group", 1], ["move project", 1],
  ],
  admin: [
    ["page /admin", 6], ["page /admin teams", 3], ["page /admin sign-ins", 3], ["page /log", 3], ["page /projects", 6], ["page /projects tab", 2], ["page /projects search", 2], ["page /close", 4],
    ["export", 2], ["page /groups", 4], ["page /groups/[id]", 3], ["page /teams", 3],
    ["project log", 2], ["edit group", 1],
  ],
};
WEIGHTS.senior = [...WEIGHTS.member, ["edit project", 2], ["page /groups", 3], ["page /groups/[id]", 2]];
WEIGHTS.partner.push(["page /groups", 3], ["page /groups/[id]", 2]); // in their menu since 2026-12-30

class Employee {
  constructor(acc, session) {
    this.acc = acc;
    this.cookie = authCookie(session);
    // Each person has an address of their own (a range kept for examples), as the app sends it on.
    this.ip = `198.18.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;
    this.sb = createClient(API, ANON, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${session.access_token}`, "x-client-ip": this.ip }, fetch: (u, o) => fetch(u, { ...o, signal: AbortSignal.timeout(TIMEOUT_MS) }) },
    });
    this.mine = []; this.mineAt = 0;
    this.teamSubs = []; this.teamAt = 0;
    this.teams = null; this.people = [];
    this.groups = null; this.checked = false;
  }

  // A full page load as this person, the way a browser asks for it. A redirect (to /login or elsewhere) is a
  // failure: it means the page didn't open for them.
  async page(path) {
    httpRequests++;
    const r = await fetch(BASE + path, {
      headers: { cookie: this.cookie, accept: "text/html", "x-forwarded-for": this.ip }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const html = await r.text();
    if (r.status >= 300 && r.status < 400) throw new Failure(`${path} redirected to ${r.headers.get("location")}`);
    if (r.status !== 200) throw new Failure(`HTTP ${r.status} on ${path.split("?")[0]}`);
    if (!this.checked) {
      // The top bar shows the signed-in person's name: proof the page was built for them.
      const name = this.acc.full_name.replace(/&/g, "&amp;").replace(/'/g, "&#x27;");
      if (!html.includes(name)) throw new Failure(`${path.split("?")[0]} did not show the signed-in person`);
      this.checked = true;
    }
  }

  async myTeams() {
    if (this.teams) return this.teams;
    // Everyone but the admin is in the teams they were put in (2026-12-21: no team managers).
    this.teams = this.acc.role === "admin" ? []
      : (await db(this.sb.from("team_members").select("team_id").eq("user_id", this.acc.id))).map((r) => r.team_id);
    if (this.teams.length) {
      this.people = await db(this.sb.rpc("team_people", { _teams: this.teams }));
    }
    return this.teams;
  }

  // My open work, as My work reads it (doer or reviewer, not closed).
  async myWork(force) {
    if (!force && Date.now() - this.mineAt < 60_000 && this.mine.length) return this.mine;
    this.mine = await db(this.sb.from("subprojects")
      .select("id, code, category, status, due, doer_id, reviewer_id, project_id, project:projects!inner(team_id, status, close_requested_at)")
      .or(`doer_id.eq.${this.acc.id},reviewer_id.eq.${this.acc.id}`).eq("approval", "approved")
      .in("status", ["not_started", "in_progress", "submitted"]).order("due").order("id").limit(1000));
    this.mineAt = Date.now();
    return this.mine;
  }

  // Open work in my team(s), for team-wide edits.
  async teamWork() {
    const teams = await this.myTeams();
    if (!teams.length) return [];
    if (Date.now() - this.teamAt < 90_000 && this.teamSubs.length) return this.teamSubs;
    this.teamSubs = await db(this.sb.from("subprojects")
      .select("id, code, status, due, doer_id, reviewer_id, project_id, project:projects!inner(team_id, status, close_requested_at)")
      .in("project.team_id", teams).eq("project.status", "active").is("project.close_requested_at", null)
      .in("status", ["not_started", "in_progress"]).not("doer_id", "is", null).order("due").order("id").limit(500));
    this.teamAt = Date.now();
    return this.teamSubs;
  }

  act(sub, action, ack = "", filed = "", comment = "") {
    return db(this.sb.rpc("act_on_subproject", { _sub: sub.id, _action: action, _ack: ack, _filed: filed, _comment: comment }));
  }

  async run(action) {
    const me = this.acc.id;
    switch (action) {
      case "page /work": return this.page("/work");
      case "page /work by project": return this.page("/work?by=project");
      case "page /work to review": return this.page("/work?tab=review");
      case "page /teams": return this.page("/teams");
      case "page /log": return this.page("/log");
      case "page /overview": return this.page("/overview");
      case "page /overview tab": return this.page(`/overview?show=${pick(["soon", "review", "fee", "renew"])}`);
      case "page /projects": return this.page("/projects");
      case "page /projects tab": return this.page(`/projects?show=${pick(["waiting", "closed", "archive"])}`);
      case "page /projects search": return this.page(`/projects?q=${pick(["audit", "GST", "Kaveri", "2027", "200"])}&p=${pick(["1", "2", "3"])}`);
      case "page /admin": return this.page("/admin");
      case "page /admin teams": return this.page("/admin?tab=teams");
      case "page /admin sign-ins": return this.page("/admin?tab=signins");
      case "page /close": return this.page("/close");
      case "page /groups": return this.page("/groups");
      case "page /groups/[id]": {
        this.groups ??= (await db(this.sb.from("client_groups").select("id").eq("active", true).limit(1000))).map((g) => g.id);
        return this.page(`/groups/${pick(this.groups)}`);
      }
      case "export": {
        // What Export reads (exportProjects in the app's actions): every active and closed project with its
        // progress, 1000 rows a request, each request starting after the last code read.
        for (let after = null; ;) {
          let q = this.sb.from("projects")
            .select("code, name, status, close_date, renewal_date, fee_basis, fee_status, fee, close_requested_at, closed_at, client:client_groups(code, name), team:teams(name), progress:project_progress(live, closed)")
            .in("status", ["active", "closed"]).order("code", { ascending: false }).limit(1000);
          if (after != null) q = q.lt("code", after);
          const rows = await db(q);
          if (rows.length < 1000) return;
          after = rows[rows.length - 1].code;
        }
      }
      case "search": {
        // The search at the top of Subprojects (searchWork): two reads.
        const t = pick(["GSTR", "TDS", "audit", "payroll", "MIS", "2026", "Kaveri", "Sunrise", "ITC", "return"]);
        const like = `%${t}%`;
        await Promise.all([
          db(this.sb.from("projects").select("id, code, name, team_id, client:client_groups(name), team:teams(name)").eq("status", "active")
            .or(`name.ilike.${like}`).order("code").limit(6)),
          db(this.sb.from("subprojects").select("id, code, name, due, status, project:projects!inner(id, name, status, team_id, team:teams(name))")
            .eq("project.status", "active").neq("approval", "rejected").or(`name.ilike.${like},code.ilike.${like}`).order("due").limit(10)),
        ]);
        return;
      }
      case "open subproject": {
        // The work window (subprojectDetail): comments and files.
        const pool = this.acc.role === "partner" ? await this.anyOpen() : [...(await this.myWork()), ...(await this.teamWork())];
        if (!pool.length) throw new Skip("nothing to open");
        const s = pick(pool);
        await Promise.all([
          db(this.sb.from("comments").select("body, created_at, author:profiles!comments_author_id_fkey(full_name)").eq("subproject_id", s.id).order("created_at")),
          db(this.sb.from("attachments").select("id, name, storage_path").eq("subproject_id", s.id).order("created_at")),
        ]);
        return;
      }
      case "start": case "submit": case "approve": case "send back": {
        const mine = await this.myWork();
        const want = {
          start: (s) => s.doer_id === me && s.status === "not_started",
          submit: (s) => s.doer_id === me && ["not_started", "in_progress"].includes(s.status),
          approve: (s) => s.reviewer_id === me && s.status === "submitted",
          "send back": (s) => s.reviewer_id === me && s.status === "submitted",
        }[action];
        const open = mine.filter((s) => want(s) && s.project.status === "active" && !s.project.close_requested_at);
        if (!open.length) throw new Skip(`no work to ${action}`);
        const s = pick(open);
        if (action === "start") { await this.act(s, "start"); s.status = "in_progress"; }
        if (action === "submit") {
          const ack = s.category === "statutory" ? `AA${Math.random().toString(36).slice(2, 15).toUpperCase()}` : "";
          await this.act(s, "submit", ack, dmy(new Date())); s.status = "submitted";
        }
        if (action === "approve") { await this.act(s, "approve"); s.status = "closed"; this.mine = this.mine.filter((x) => x !== s); }
        if (action === "send back") { await this.act(s, "send_back", "", "", "Please recheck the figures against the books."); s.status = "in_progress"; }
        return;
      }
      case "comment": {
        const pool = this.acc.role === "partner" ? await this.anyOpen() : [...(await this.myWork()), ...(await this.teamWork())];
        if (!pool.length) throw new Skip("nothing to comment on");
        await this.act(pick(pool), "comment", "", "", pick(["Client data received.", "Following up with the client.", "Done, please review.", "Waiting for bank statements."]));
        return;
      }
      case "reassign": {
        const subs = await this.teamWork();
        if (!subs.length) throw new Skip("no team work to reassign");
        const s = pick(subs);
        // A new doer: a team member or senior in the project's team, not the current doer or reviewer.
        const choices = this.people.filter((p) => p.team_id === s.project.team_id && ["member", "senior"].includes(p.role)
          && p.id !== s.doer_id && p.id !== s.reviewer_id);
        if (!choices.length) throw new Skip("nobody else in the team");
        const to = pick(choices).id;
        await db(this.sb.rpc("reassign_subproject", { _sub: s.id, _doer: to, _reviewer: null }));
        s.doer_id = to;
        return;
      }
      case "project log": case "subproject log": {
        // The Activity log buttons (projectLog / subprojectLog): the latest 500 lines, read under the row rules.
        const pool = this.acc.role === "partner" ? await this.anyOpen()
          : this.acc.role === "admin" ? await db(this.sb.from("subprojects").select("id, project_id").limit(200))
          : [...(await this.myWork()), ...(await this.teamWork())];
        if (!pool.length) throw new Skip("nothing to read the log of");
        const s = pick(pool);
        const log = () => this.sb.from("activity_log").select("id, at, summary, actor:profiles!activity_log_actor_id_fkey(full_name)")
          .order("at", { ascending: false }).order("id", { ascending: false }).limit(500);
        if (action === "project log") await Promise.all([db(log().eq("project_id", s.project_id).is("subproject_id", null)),
          db(log().eq("project_id", s.project_id).not("subproject_id", "is", null))]);
        else await db(log().eq("subproject_id", s.id));
        return;
      }
      case "edit group": {
        // Edit group (P1-05), as the dialog sends it: the same name, one of the new categories.
        const groups = await db(this.sb.from("client_groups").select("id, name").eq("active", true).limit(300));
        if (!groups.length) throw new Skip("no group to edit");
        const g = pick(groups);
        await db(this.sb.rpc("edit_group", { _group: g.id, _name: g.name,
          _category: pick(["Multinational Corporation", "Start-up", "Domestic Company", "Individual", "Internal"]) }));
        return;
      }
      case "edit project": {
        // Edit project, as the dialog sends it: the project's own values with a new fee.
        const subs = this.acc.role === "partner" ? await this.anyOpen() : await this.teamWork();
        if (!subs.length) throw new Skip("no project to edit");
        const id = pick(subs).project_id;
        const [p] = await db(this.sb.from("projects").select("id, name, client_group_id, team_id, close_date, renewal_date, fee_status, fee").eq("id", id));
        if (!p?.close_date) throw new Skip("project has no close date");
        const fee = Math.round(20 + Math.random() * 480) * 1000;
        await db(this.sb.rpc("edit_project", { _project: p.id, _name: p.name, _client_group: p.client_group_id, _team: p.team_id,
          _close: p.close_date, _renewal: p.renewal_date, _fee_status: p.fee_status, _fee: fee }));
        return;
      }
      case "move project": {
        // Edit project with another team (question 48): a partner moves a project between two of their teams.
        // Open work gets people from the new team where needed (picked by the database).
        const teams = await this.myTeams();
        if (teams.length < 2) throw new Skip("in one team only");
        const subs = await this.anyOpen();
        if (!subs.length) throw new Skip("no project to move");
        const id = pick(subs).project_id;
        const [p] = await db(this.sb.from("projects").select("id, name, client_group_id, team_id, close_date, renewal_date, fee_status, fee")
          .eq("id", id).eq("status", "active").is("close_requested_at", null));
        if (!p?.close_date) throw new Skip("project not open to edit");
        const to = pick(teams.filter((t) => t !== p.team_id));
        await db(this.sb.rpc("edit_project", { _project: p.id, _name: p.name, _client_group: p.client_group_id, _team: to,
          _close: p.close_date, _renewal: p.renewal_date, _fee_status: p.fee_status, _fee: p.fee }));
        this.mine = [];
        return;
      }
      case "add, random people": {
        // The Add row left on Random: the database picks the doer and reviewer from the project's team.
        const subs = await this.teamWork();
        if (!subs.length) throw new Skip("no team project to add to");
        const d = new Date(); d.setUTCDate(d.getUTCDate() + pick([3, 7, 14, 30]));
        const s = await db(this.sb.rpc("create_subproject", { _project: pick(subs).project_id, _name: "Load check " + Math.random().toString(36).slice(2, 7),
          _category: "statutory", _due: iso(d), _doer: null, _reviewer: null }));
        if (!s?.doer_id || !s?.reviewer_id || s.doer_id === s.reviewer_id) throw new Error("random pick left a gap");
        return;
      }
      case "change due": {
        const subs = [...(await this.teamWork()), ...(await this.myWork()).filter((x) => x.status !== "submitted")];
        if (!subs.length) throw new Skip("no work to change");
        const s = pick(subs);
        const d = new Date(s.due + "T00:00:00Z");
        d.setUTCDate(d.getUTCDate() + pick([-3, -1, 1, 2, 5, 7, 10]));
        await db(this.sb.rpc("change_due", { _sub: s.id, _due: iso(d) }));
        s.due = iso(d);
        return;
      }
    }
    throw new Error(`unknown action ${action}`);
  }

  // For partners: some open work in their teams (the database shows a partner only their own teams).
  async anyOpen() {
    if (Date.now() - this.mineAt < 120_000 && this.mine.length) return this.mine;
    this.mine = await db(this.sb.from("subprojects").select("id, code, status, due, doer_id, reviewer_id, project_id, project:projects!inner(team_id, status, close_requested_at)")
      .eq("project.status", "active").is("project.close_requested_at", null).in("status", ["not_started", "in_progress"])
      .order("due", { ascending: false }).order("id").limit(300));
    this.mineAt = Date.now();
    return this.mine;
  }

  async loop(deadline) {
    const table = WEIGHTS[this.acc.role] ?? WEIGHTS.member;
    // Everyone opens their first screen as they arrive.
    const first = { partner: "page /overview", admin: "page /admin" }[this.acc.role] ?? "page /work";
    // Recorded as the app records it when someone signs in, and again as they leave.
    const sign = (event) => timed(event.replace("_", " "), () => db(this.sb.rpc("record_sign_event", { _event: event, _device: "Load test" })));
    await sign("sign_in");
    await timed(first, () => this.run(first));
    while (Date.now() < deadline) {
      await sleep((THINK_MIN + Math.random() * (THINK_MAX - THINK_MIN)) * 1000);
      if (Date.now() >= deadline) break;
      for (let tries = 0; tries < 5; tries++) {
        const a = weighted(table);
        if (await timed(a, () => this.run(a))) break;
      }
    }
    await sign("sign_out");
  }
}

// ------------------------------------------------------------------ run
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : 0);
const ms = (x) => `${Math.round(x)}`;

async function main() {
  const team = Array.from({ length: USERS }, (_, i) => accounts[i % accounts.length]);
  const distinct = [...new Map(team.map((a) => [a.email, a])).values()];
  const needUntil = Math.floor(Date.now() / 1000) + SECONDS + 120;
  console.log(`${USERS} employees (${distinct.length} accounts, ${ACCOUNTS}) for ${SECONDS} s, ramping up over ${RAMP} s, against ${BASE}`);
  console.log(`Auth: ${AUTH === "mint" ? "access tokens made locally with the local JWT secret" : "password sign-in, sessions cached in scripts/load/.sessions.json"}`);

  let sessions;
  if (AUTH === "signin") sessions = await signedInSessions(distinct, needUntil);
  else registerSessions(distinct);
  const sessionFor = (acc) => (AUTH === "mint" ? mint(acc, SECONDS + 3600) : sessions[acc.email]);

  const roles = {};
  team.forEach((a) => (roles[a.role] = (roles[a.role] ?? 0) + 1));
  console.log("By level:", Object.entries(roles).map(([r, n]) => `${r} ${n}`).join(", "));

  const t0 = Date.now();
  const deadline = t0 + SECONDS * 1000;
  let active = 0, peak = 0;
  const ticker = setInterval(() => {
    const done = [...stats.values()].reduce((t, s) => t + s.n, 0);
    const failed = [...stats.values()].reduce((t, s) => t + s.failed, 0);
    console.log(`  ${Math.round((Date.now() - t0) / 1000)} s: ${active} active, ${done} actions, ${failed} failures`);
  }, 10_000);
  await Promise.all(team.map(async (acc, i) => {
    await sleep((RAMP * 1000 * i) / USERS);
    if (Date.now() >= deadline) return;
    active++; peak = Math.max(peak, active);
    try { await new Employee(acc, sessionFor(acc)).loop(deadline); } finally { active--; }
  }));
  clearInterval(ticker);
  const elapsed = (Date.now() - t0) / 1000;

  // ---------------------------------------------------------------- report
  const rows = [...stats.entries()].sort((a, b) => b[1].n - a[1].n);
  const pad = (s, n) => String(s).padEnd(n);
  const lpad = (s, n) => String(s).padStart(n);
  console.log(`\nRan ${elapsed.toFixed(1)} s with up to ${peak} employees at once.\n`);
  console.log(pad("action", 24) + lpad("count", 7) + lpad("ok", 7) + lpad("refused", 9) + lpad("failed", 8) + lpad("p50 ms", 9) + lpad("p95 ms", 9) + lpad("p99 ms", 9) + lpad("max ms", 9));
  let n = 0, ok = 0, refused = 0, failed = 0;
  const all = [];
  for (const [name, s] of rows) {
    const lat = [...s.lat].sort((a, b) => a - b);
    all.push(...lat);
    n += s.n; ok += s.ok; refused += s.refused; failed += s.failed;
    console.log(pad(name, 24) + lpad(s.n, 7) + lpad(s.ok, 7) + lpad(s.refused, 9) + lpad(s.failed, 8)
      + lpad(ms(pct(lat, 50)), 9) + lpad(ms(pct(lat, 95)), 9) + lpad(ms(pct(lat, 99)), 9) + lpad(ms(lat.at(-1) ?? 0), 9));
  }
  all.sort((a, b) => a - b);
  console.log(pad("ALL", 24) + lpad(n, 7) + lpad(ok, 7) + lpad(refused, 9) + lpad(failed, 8)
    + lpad(ms(pct(all, 50)), 9) + lpad(ms(pct(all, 95)), 9) + lpad(ms(pct(all, 99)), 9) + lpad(ms(all.at(-1) ?? 0), 9));
  console.log(`\nThroughput: ${(n / elapsed).toFixed(1)} actions/s, ${(httpRequests / elapsed).toFixed(1)} HTTP requests/s (${httpRequests} requests).`);

  const listing = (label, key) => {
    const merged = new Map();
    for (const [name, s] of rows) for (const [m, c] of s[key]) merged.set(`${name}: ${m}`, (merged.get(`${name}: ${m}`) ?? 0) + c);
    if (!merged.size) { console.log(`\n${label}: none`); return; }
    console.log(`\n${label}:`);
    for (const [m, c] of [...merged.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${lpad(c, 6)}  ${m}`);
  };
  listing("Expected refusals (business rules, or nothing to do, or someone else acted first)", "refusals");
  listing("Real failures (5xx, timeouts, network, redirects to login, unexpected errors)", "failures");
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exit(1); });
