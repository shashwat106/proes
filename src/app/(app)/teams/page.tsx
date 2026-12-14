import { cookies } from "next/headers";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { assignablePeople, SUB_SELECT, type Sub } from "@/lib/data";
import TeamPicker from "@/components/TeamPicker";
import SubList from "@/components/SubList";
import RequestSub from "@/components/RequestSub";
import NewProject from "@/components/NewProject";

type Project = { id: string; code: number; name: string; status: string; team_id: string; client: { name: string } };

// Team projects. Partners and admins can pick any teams (up to 3 side by side);
// a manager sees the teams they lead. The database only returns what each level may see.
export default async function Teams({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const me = await requireMe(["partner", "admin", "manager"]);
  const db = await supabaseServer();
  const firmwide = me.role !== "manager";

  let q = db.from("teams").select("id, name, manager:profiles!teams_manager_id_fkey(full_name)").order("name");
  if (!firmwide) q = q.eq("manager_id", me.id);
  const { data: teamRows } = await q;
  const teams = (teamRows ?? []) as unknown as { id: string; name: string; manager: { full_name: string } }[];
  if (!teams.length) return <><h1>Teams</h1><div className="card empty" style={{ marginTop: 20 }}>No teams yet.</div></>;

  // The address wins; otherwise the teams last picked on this computer.
  const wanted = (await searchParams).t ?? (await cookies()).get("acupro_teams")?.value ?? "";
  const asked = wanted.split(",").filter((id) => teams.some((t) => t.id === id)).slice(0, 3);
  const shown = asked.length ? asked : firmwide ? [teams[0].id] : teams.slice(0, 3).map((t) => t.id);

  const [{ data: projRows }, { data: subRows }, people, { data: groups }] = await Promise.all([
    db.from("projects").select("id, code, name, status, team_id, client:client_groups(name)").in("team_id", shown).in("status", ["active", "pending"]).order("code"),
    db.from("subprojects").select(SUB_SELECT).in("project.team_id", shown).neq("approval", "rejected").order("due"),
    assignablePeople(),
    db.from("client_groups").select("id, code, name").order("name"),
  ]);
  const projects = (projRows ?? []) as unknown as Project[];
  const subs = (subRows ?? []) as unknown as Sub[];
  const bossOf: string[] | "all" = me.role === "partner" ? "all" : me.role === "manager" ? shown : [];
  const canCreate = me.role === "partner" || me.role === "manager";
  const n = shown.length;

  return (
    <>
      <div className="head">
        <div><div className="lab">{firmwide ? "Acupro Consulting" : me.full_name}</div><h1>{n === 1 ? teams.find((t) => t.id === shown[0])!.name : "Teams"}</h1></div>
        <div className="bar">
          {teams.length > 1 && <TeamPicker teams={teams.map(({ id, name }) => ({ id, name }))} selected={shown} />}
          {canCreate && <NewProject teams={teams.filter((t) => shown.includes(t.id)).map(({ id, name }) => ({ id, name }))} groups={groups ?? []} />}
        </div>
      </div>
      <div className="meta">{me.role === "admin" ? "View only. Admins manage people and teams, not client work." : "Open a project to see its subprojects. Click a subproject to fill or review it."}</div>
      <div className={`cols n${n}`}>
        {shown.map((tid) => {
          const team = teams.find((t) => t.id === tid)!;
          const tp = projects.filter((p) => p.team_id === tid);
          return (
            <section key={tid} className={n > 1 ? "compact" : ""}>
              {n > 1 && <div className="colhd"><h2>{team.name}</h2><span className="sm">{team.manager.full_name}</span></div>}
              <div className="card">
                {tp.length === 0 && <div className="empty">No open projects.</div>}
                {tp.map((p, i) => {
                  const ps = subs.filter((s) => s.project.id === p.id);
                  const open = ps.filter((s) => !["closed", "not_applicable"].includes(s.status)).length;
                  return (
                    <details key={p.id} className="proj" open={n === 1 && i === 0}>
                      <summary className="row" style={i ? undefined : { borderTop: 0 }}>
                        <span className="chev" aria-hidden="true" />
                        <span className="pname">{p.name}</span>
                        <span className="code">{p.code}</span>
                        {n === 1 && <span className="cl">{p.client.name}</span>}
                        <span className="sm">{p.status === "pending" ? <span className="pending">Waiting for partner</span> : `${open} open · ${ps.length} total`}</span>
                      </summary>
                      {p.status === "active" && (
                        <div className="inset">
                          <SubList subs={ps} me={me.id} people={people} bossOf={bossOf} empty="No subprojects yet." />
                          {(me.role === "partner" || (me.role === "manager" && bossOf !== "all" && bossOf.includes(p.team_id))) && (
                            <div style={{ padding: "10px 16px", borderTop: "1px solid var(--soft)" }}>
                              <RequestSub me={me.id} projects={[p]} people={people} fixedProject={p.id} label="+ Subproject" />
                            </div>
                          )}
                        </div>
                      )}
                    </details>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
