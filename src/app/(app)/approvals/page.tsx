import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { SUB_SELECT, type Sub } from "@/lib/data";
import { fd } from "@/lib/labels";
import Decide from "@/components/Decide";

// Partners approve projects; managers approve subprojects their team members asked for.
export default async function Approvals() {
  const me = await requireMe(["partner", "manager"]);
  const db = await supabaseServer();
  const [{ data: projects }, { data: subs }, { data: teamRows }] = await Promise.all([
    me.role === "partner"
      ? db.from("projects").select("id, code, name, created_by, team:teams(name), client:client_groups(name), maker:profiles!projects_created_by_fkey(full_name)").eq("status", "pending").order("code")
      : Promise.resolve({ data: [] }),
    db.from("subprojects").select(SUB_SELECT + ", created_by").eq("approval", "pending").order("due"),
    db.from("teams").select("id, name"),
  ]);
  const teamName = (id: string) => (teamRows ?? []).find((t) => t.id === id)?.name ?? "";
  type P = { id: string; code: number; name: string; created_by: string; team: { name: string }; client: { name: string }; maker: { full_name: string } };
  const ps = (projects ?? []) as unknown as P[];
  const ss = ((subs ?? []) as unknown as (Sub & { created_by: string })[]).filter((s) => s.created_by !== me.id);

  return (
    <>
      <div className="head"><div><div className="lab">{me.full_name}</div><h1>Approvals</h1></div></div>
      <div className="meta">{ps.length + ss.length} waiting for you</div>
      <div className="stack">
        {me.role === "partner" && (
          <section className="stack" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 14, fontWeight: 600, color: "var(--mut)" }}>Projects</h2>
            <div className="card">
              {ps.length === 0 && <div className="empty">No projects waiting.</div>}
              {ps.map((p) => (
                <div className="sub" key={p.id}>
                  <span style={{ flex: "1 1 260px" }}><strong>{p.name}</strong><span className="sm" style={{ display: "block" }}>{p.code} · {p.client.name} · {p.team.name} · asked by {p.maker.full_name}</span></span>
                  <Decide kind="project" id={p.id} />
                </div>
              ))}
            </div>
          </section>
        )}
        <section className="stack" style={{ gap: 8 }}>
          <h2 style={{ fontSize: 14, fontWeight: 600, color: "var(--mut)" }}>Subprojects</h2>
          <div className="card">
            {ss.length === 0 && <div className="empty">No subprojects waiting.</div>}
            {ss.map((s) => (
              <div className="sub" key={s.id}>
                <span style={{ flex: "1 1 260px" }}><strong>{s.name}</strong><span className="sm" style={{ display: "block" }}>{s.code} · {s.project.client.name} · {teamName(s.project.team_id)} · due {fd(s.due)} · {s.doer.full_name} → {s.reviewer.full_name}</span></span>
                <Decide kind="sub" id={s.id} />
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
