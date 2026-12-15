import Link from "next/link";
import { cookies } from "next/headers";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { assignablePeople, SUB_SELECT, teamPeople, type Sub } from "@/lib/data";
import TeamPicker from "@/components/TeamPicker";
import SubList from "@/components/SubList";
import AddRow from "@/components/AddRow";
import NewProject from "@/components/NewProject";
import ProjectSearch from "@/components/ProjectSearch";
import { isLate, weekEndIso } from "@/lib/labels";

type Project = { id: string; code: number; name: string; status: string; team_id: string; client: { name: string } };

// Team projects. Partners and admins can pick any teams (up to 3 side by side);
// a manager sees the teams they lead. The database only returns what each level may see.
// Default view: work still to be done. Sent for review and closed only when filtered.
const FILTERS: Record<string, { label: string; statuses: string[] | null; empty: string }> = {
  open: { label: "Not started & in progress", statuses: ["not_started", "in_progress"], empty: "Nothing to work on here." },
  review: { label: "Sent for review", statuses: ["submitted"], empty: "Nothing sent for review." },
  closed: { label: "Reviewed and closed", statuses: ["closed"], empty: "Nothing closed yet." },
  all: { label: "All", statuses: null, empty: "No subprojects yet." },
};

export default async function Teams({ searchParams }: { searchParams: Promise<{ t?: string; show?: string; q?: string }> }) {
  const me = await requireMe(["partner", "admin", "manager", "member"]);
  const db = await supabaseServer();
  const firmwide = me.role === "partner" || me.role === "admin";
  const member = me.role === "member";

  let q = db.from("teams").select("id, name, manager_id, manager:profiles!teams_manager_id_fkey(full_name)").order("name");
  if (me.role === "manager") q = q.eq("manager_id", me.id);
  if (member) {
    const { data: mt } = await db.from("team_members").select("team_id").eq("user_id", me.id);
    q = q.in("id", (mt ?? []).map((m) => m.team_id));
  }
  const { data: teamRows } = await q;
  const teams = (teamRows ?? []) as unknown as { id: string; name: string; manager_id: string; manager: { full_name: string } }[];
  if (!teams.length) return <><h1>Teams</h1><div className="card empty" style={{ marginTop: 20 }}>No teams yet.</div></>;

  // The address wins; otherwise the teams last picked on this computer.
  const sp = await searchParams;
  // Open work by default; completed (closed or not applicable) only when asked for.
  const show = sp.show === "done" ? "closed" : sp.show && sp.show in FILTERS ? sp.show : "open";
  const wanted = sp.t ?? (await cookies()).get("acupro_teams")?.value ?? "";
  const asked = wanted.split(",").filter((id) => teams.some((t) => t.id === id)).slice(0, 3);
  const shown = asked.length ? asked : firmwide ? [teams[0].id] : teams.slice(0, 3).map((t) => t.id);

  const [{ data: projRows }, { data: subRows }, people, { data: groups }] = await Promise.all([
    db.from("projects").select("id, code, name, status, team_id, client:client_groups(name)").in("team_id", shown).eq("status", "active").order("code"),
    db.from("subprojects").select(SUB_SELECT).in("project.team_id", shown).neq("approval", "rejected").order("due"),
    assignablePeople(),
    db.from("client_groups").select("id, code, name").order("name"),
  ]);
  // Search: by project name, code or client.
  const term = (sp.q ?? "").trim().toLowerCase();
  const projects = ((projRows ?? []) as unknown as Project[]).filter((p) =>
    !term || `${p.name} ${p.code} ${p.client.name}`.toLowerCase().includes(term));
  const subs = (subRows ?? []) as unknown as Sub[];
  const bossOf: string[] | "all" = me.role === "partner" ? "all" : me.role === "manager" ? shown : [];
  // Team members pick doer and reviewer only from the project's own team.
  const teamPpl = me.role === "admin" ? {} : await teamPeople(shown);
  const byTeam = member ? teamPpl : undefined;
  const canCreate = me.role === "partner" || me.role === "manager";
  const n = shown.length;
  const showHref = (v: string) => {
    const q = new URLSearchParams();
    if (sp.t) q.set("t", sp.t);
    if (sp.q) q.set("q", sp.q);
    if (v !== "open") q.set("show", v);
    const str = q.toString();
    return str ? `/teams?${str}` : "/teams";
  };
  const statuses = FILTERS[show].statuses;
  // The filter sits in each project's header line, next to Select all. It applies to the whole page.
  const filterMenu = (
    <details className="fmenu" key={show}>
      <summary className={`fbtn ${show !== "open" ? "on" : ""}`} aria-label="Filter subprojects">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        {show === "open" ? "Filter" : FILTERS[show].label}
      </summary>
      <nav className="menu" aria-label="Show subprojects">
        {Object.entries(FILTERS).map(([v, { label: l }]) => (
          <Link key={v} href={showHref(v)} className={`mitem ${show === v ? "on" : ""}`} aria-current={show === v ? "true" : undefined}>{l}</Link>
        ))}
      </nav>
    </details>
  );
  const visible = (s: Sub) => !statuses || statuses.includes(s.status);
  // What needs attention across the teams on screen.
  const openSubs = subs.filter((s) => s.status === "not_started" || s.status === "in_progress");
  const late = openSubs.filter(isLate).length;
  const weekEnd = weekEndIso(0);
  const thisWeek = openSubs.filter((s) => !isLate(s) && s.due <= weekEnd).length;
  const toReview = subs.filter((s) => s.status === "submitted" && (s.reviewer.id === me.id || bossOf === "all" || (bossOf.includes(s.project.team_id)))).length;
  const stats: [number, string, string][] = [
    [openSubs.length, "open", ""],
    [late, "overdue", late ? "bad" : ""],
    [thisWeek, "due this week", ""],
    [toReview, "to review", toReview ? "hi" : ""],
  ];

  return (
    <>
      <div className="head">
        <div><h1>{n === 1 ? teams.find((t) => t.id === shown[0])!.name : "Teams"}</h1></div>
        <div className="bar">
          <ProjectSearch />
          {teams.length > 1 && <TeamPicker teams={teams.map(({ id, name }) => ({ id, name }))} selected={shown} />}
          {canCreate && <NewProject teams={teams.filter((t) => shown.includes(t.id)).map(({ id, name }) => ({ id, name }))} groups={groups ?? []} />}
        </div>
      </div>
      {me.role === "admin" ? (
        <div className="meta">View only. Admins manage people and teams, not client work.</div>
      ) : (
        <ul className="stats" aria-label="Summary">
          {stats.map(([v, l, tone]) => (
            <li key={l} className={tone}><b>{v}</b> {l}</li>
          ))}
        </ul>
      )}
      <div className={`cols n${n}`}>
        {shown.map((tid) => {
          const team = teams.find((t) => t.id === tid)!;
          const tp = projects.filter((p) => p.team_id === tid);
          return (
            <section key={tid} className={n > 1 ? "compact" : ""}>
              {n > 1 && <div className="colhd"><h2>{team.name}</h2><span className="sm">{team.manager.full_name}</span></div>}
              <div className="card">
                {tp.length === 0 && <div className="empty">{term ? `No projects match "${sp.q}".` : "No open projects."}</div>}
                {tp.map((p, i) => {
                  const ps = subs.filter((s) => s.project.id === p.id);
                  const open = ps.filter((s) => s.status === "not_started" || s.status === "in_progress").length;
                  return (
                    <details key={p.id} className="proj" open={!!term || (n === 1 && i === 0)}>
                      <summary className="row" style={i ? undefined : { borderTop: 0 }}>
                        <span className="chev" aria-hidden="true" />
                        <span className="pname">{p.name}</span>
                        <span className="code">{p.code}</span>
                        {n === 1 && <span className="cl">{p.client.name}</span>}
                        <span className="sm">{`${open} open`}</span>
                      </summary>
                      <div className="inset">
                          <SubList subs={ps.filter(visible)} me={me.id} people={people} peopleByTeam={byTeam} bossOf={bossOf} tools={filterMenu} empty={ps.length ? FILTERS[show].empty : member ? "Nothing of yours here yet." : "No subprojects yet."} />
                          {me.role !== "admin" && (
                            <AddRow me={me.id} projectId={p.id} people={teamPpl[p.team_id] ?? []} manager={team.manager_id} />
                          )}
                      </div>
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
