import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";

type Entry = {
  id: number; at: string; summary: string; project_id: string | null;
  actor: { full_name: string } | null; team: { name: string } | null;
  project: { code: number; name: string; client: { name: string } | null } | null;
};

// The activity log is append-only in the database. Partners and admins see every team;
// managers and team members see the teams they belong to. Entries are grouped by project,
// most recently changed project first.
// The log shows the latest changes; the note under the list says so when the limit is reached.
const LOG_LIMIT = 500;

export default async function Log({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const me = await requireMe(["partner", "admin", "manager", "member"]);
  const db = await supabaseServer();
  const team = (await searchParams).team ?? "";
  let tq = db.from("teams").select("id, name").order("name");
  if (me.role === "manager" || me.role === "member") {
    const { data: mt } = await db.from("team_members").select("team_id").eq("user_id", me.id);
    const joined = (mt ?? []).map((m) => m.team_id as string);
    if (me.role === "member") tq = tq.in("id", joined);
    else tq = joined.length ? tq.or(`manager_id.eq.${me.id},id.in.(${joined.join(",")})`) : tq.eq("manager_id", me.id);
  }
  const { data: teams } = await tq;
  let q = db.from("activity_log")
    .select("id, at, summary, project_id, actor:profiles!activity_log_actor_id_fkey(full_name), team:teams(name), project:projects(code, name, client:client_groups(name))")
    .order("at", { ascending: false }).limit(LOG_LIMIT);
  if (team) q = q.eq("team_id", team);
  const { data } = await q;
  const entries = (data ?? []) as unknown as Entry[];

  // Entries arrive newest first, so a Map keeps projects in order of their latest change.
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const k = e.project_id ?? "";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(e);
  }
  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const many = (teams?.length ?? 0) > 1;

  return (
    <>
      <h1 className="sr">Activity log</h1>
      {many && (
        <div className="head mb"><div className="bar tr"><div className="seg">
          <Link href="/log" className={`segl ${team ? "" : "on"}`}>All</Link>
          {teams!.map((t) => <Link key={t.id} href={`/log?team=${t.id}`} className={`segl ${team === t.id ? "on" : ""}`}>{t.name}</Link>)}
        </div></div></div>
      )}
      <div className="pcards">
        {groups.size === 0 && <div className="empty">Nothing yet.</div>}
        {entries.length === LOG_LIMIT && <p className="note">Showing the latest {LOG_LIMIT} changes. Older changes are kept, but not listed here.</p>}
        {[...groups].map(([k, es], i) => {
          const p = es[0].project;
          return (
            <details key={k || "none"} className="proj" open={i === 0}>
              <summary className="row pband">
                <span className="chev" aria-hidden="true" />
                {p && <span className="code">{p.code}</span>}
                <span className="pname pn2"><span className="plink">{p ? p.name : "Teams and people"}</span>{p?.client && <span className="sm">{p.client.name}{many && !team ? ` · ${es[0].team?.name ?? "Firm-wide"}` : ""}</span>}</span>
                <span className="sm">{es.length} {es.length === 1 ? "change" : "changes"}</span>
              </summary>
              <div className="inset scroll">
                <table className="logt">
                  <tbody>
                    {es.map((e) => (
                      <tr key={e.id}>
                        <td className="w">{when(e.at)}</td>
                        <td className="p">{e.actor?.full_name ?? "System"}</td>
                        <td>{e.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}
