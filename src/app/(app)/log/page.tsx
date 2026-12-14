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
export default async function Log({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const me = await requireMe(["partner", "admin", "manager", "member"]);
  const db = await supabaseServer();
  const team = (await searchParams).team ?? "";
  let tq = db.from("teams").select("id, name").order("name");
  if (me.role === "manager") tq = tq.eq("manager_id", me.id);
  if (me.role === "member") {
    const { data: mt } = await db.from("team_members").select("team_id").eq("user_id", me.id);
    tq = tq.in("id", (mt ?? []).map((m) => m.team_id));
  }
  const { data: teams } = await tq;
  let q = db.from("activity_log")
    .select("id, at, summary, project_id, actor:profiles!activity_log_actor_id_fkey(full_name), team:teams(name), project:projects(code, name, client:client_groups(name))")
    .order("at", { ascending: false }).limit(500);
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
  const firmwide = me.role === "partner" || me.role === "admin";
  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const many = (teams?.length ?? 0) > 1;

  return (
    <>
      <div className="head"><div><div className="lab">{firmwide ? "Acupro Consulting" : "Your teams"}</div><h1>Activity log</h1></div></div>
      <div className="meta">Every change, project by project: who made it and when. Entries can&apos;t be edited or deleted.</div>
      {many && (
        <div className="seg" style={{ marginBottom: 18 }}>
          <Link href="/log" className={`segl ${team ? "" : "on"}`}>All</Link>
          {teams!.map((t) => <Link key={t.id} href={`/log?team=${t.id}`} className={`segl ${team === t.id ? "on" : ""}`}>{t.name}</Link>)}
        </div>
      )}
      <div className="card">
        {groups.size === 0 && <div className="empty">Nothing yet.</div>}
        {[...groups].map(([k, es], i) => {
          const p = es[0].project;
          return (
            <details key={k || "none"} className="proj" open={i === 0}>
              <summary className="row" style={i ? undefined : { borderTop: 0 }}>
                <span className="chev" aria-hidden="true" />
                <span className="pname">{p ? p.name : "Teams and people"}</span>
                {p && <span className="code">{p.code}</span>}
                {p?.client && <span className="cl">{p.client.name}</span>}
                {many && !team && <span className="sm">{es[0].team?.name ?? "Firm-wide"}</span>}
                <span className="sm">{es.length} {es.length === 1 ? "change" : "changes"} · last {when(es[0].at)}</span>
              </summary>
              <div className="inset scroll">
                <table>
                  <thead><tr><th style={{ width: 140 }}>When</th><th style={{ width: 150 }}>Who</th><th>What</th></tr></thead>
                  <tbody>
                    {es.map((e) => (
                      <tr key={e.id}>
                        <td className="sm">{when(e.at)}</td>
                        <td>{e.actor?.full_name ?? "System"}</td>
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
