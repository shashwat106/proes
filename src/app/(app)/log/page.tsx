import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";

type Entry = { id: number; at: string; summary: string; actor: { full_name: string } | null; team: { name: string } | null; project: { code: number; name: string } | null };

// The activity log is append-only in the database. Partners and admins see every team;
// a manager sees only the teams they lead. Team members have no access.
export default async function Log({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const me = await requireMe(["partner", "admin", "manager"]);
  const db = await supabaseServer();
  const team = (await searchParams).team ?? "";
  let tq = db.from("teams").select("id, name").order("name");
  if (me.role === "manager") tq = tq.eq("manager_id", me.id);
  const { data: teams } = await tq;
  let q = db.from("activity_log")
    .select("id, at, summary, actor:profiles!activity_log_actor_id_fkey(full_name), team:teams(name), project:projects(code, name)")
    .order("at", { ascending: false }).limit(300);
  if (team) q = q.eq("team_id", team);
  const { data } = await q;
  const entries = (data ?? []) as unknown as Entry[];
  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

  return (
    <>
      <div className="head"><div><div className="lab">{me.role === "manager" ? "Your teams" : "Acupro Consulting"}</div><h1>Activity log</h1></div></div>
      <div className="meta">Every change, who made it and when. Entries can&apos;t be edited or deleted.</div>
      {(teams?.length ?? 0) > 1 && (
        <div className="seg" style={{ marginBottom: 18 }}>
          <Link href="/log" className={`segl ${team ? "" : "on"}`}>All</Link>
          {teams!.map((t) => <Link key={t.id} href={`/log?team=${t.id}`} className={`segl ${team === t.id ? "on" : ""}`}>{t.name}</Link>)}
        </div>
      )}
      <div className="card scroll">
        <table>
          <thead><tr><th style={{ width: 150 }}>When</th><th style={{ width: 160 }}>Who</th><th>What</th><th style={{ width: 90 }}>Team</th></tr></thead>
          <tbody>
            {entries.length === 0 && <tr><td colSpan={4} className="empty">Nothing yet.</td></tr>}
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="sm">{when(e.at)}</td>
                <td>{e.actor?.full_name ?? "System"}</td>
                <td>{e.summary}</td>
                <td className="sm">{e.team?.name ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
