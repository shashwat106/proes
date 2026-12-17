import Link from "next/link";
import { fdy, firmDate, isArchived, isoInDays } from "@/lib/labels";
import { cookies } from "next/headers";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { allRows, assignablePeople, SUB_SELECT, teamPeople, type Sub } from "@/lib/data";
import TeamPicker from "@/components/TeamPicker";
import SubList from "@/components/SubList";
import ProjectClose from "@/components/ProjectClose";
import WorkSearch from "@/components/WorkSearch";
import ProjectBlock from "@/components/ProjectBlock";

type Project = { id: string; code: number; name: string; status: string; team_id: string; close_requested_at: string | null; close_note: string | null; closed_at: string | null; close_date: string | null; client: { name: string } };

// Team projects. Partners and admins can pick any teams (up to 3 side by side);
// a manager sees the teams they lead. The database only returns what each level may see.
// Default view: work still to be done. Submitted and closed only when filtered.
// Everyone in a team sees all of its work (decision 0011); "Only work I do or review" narrows it.
// The admin edits here like everyone else (decision 0021): name, due date, doer and reviewer in place, add, bulk changes.
// ?open=<project> opens that project and ?sub=<subproject> its work window (picked in the search at the top; ?k makes
// a repeated pick open again).
const FILTERS: Record<string, { label: string; statuses: string[] | null; empty: string }> = {
  open: { label: "Not started & in progress", statuses: ["not_started", "in_progress"], empty: "Nothing to work on here." },
  review: { label: "Submitted", statuses: ["submitted"], empty: "Nothing submitted." },
  closed: { label: "Reviewed and closed", statuses: ["closed"], empty: "Nothing closed yet." },
  all: { label: "All", statuses: null, empty: "No subprojects yet." },
};

export default async function Teams({ searchParams }: { searchParams: Promise<{ t?: string; show?: string; q?: string; mine?: string; open?: string; sub?: string; k?: string; view?: string }> }) {
  const me = await requireMe(["partner", "admin", "manager", "member"]);
  const db = await supabaseServer();
  const firmwide = me.role === "partner" || me.role === "admin";
  const member = me.role === "member";

  let q = db.from("teams").select("id, name, manager_id, manager:profiles!teams_manager_id_fkey(full_name)").order("name");
  // A member sees the teams they are in; a manager sees the teams they lead and any team they have also joined.
  if (!firmwide) {
    const { data: mt } = await db.from("team_members").select("team_id").eq("user_id", me.id);
    const joined = (mt ?? []).map((m) => m.team_id as string);
    if (member) q = q.in("id", joined);
    else q = joined.length ? q.or(`manager_id.eq.${me.id},id.in.(${joined.join(",")})`) : q.eq("manager_id", me.id);
  }
  const { data: teamRows } = await q;
  const teams = (teamRows ?? []) as unknown as { id: string; name: string; manager_id: string; manager: { full_name: string } }[];
  if (!teams.length) return <><h1 className="sr">{me.role === "admin" ? "Subprojects" : "Teams"}</h1><div className="card empty">No teams yet.</div></>;

  // The address wins; otherwise the teams last picked on this computer.
  const sp = await searchParams;
  // Open work by default; completed (closed or not applicable) only when asked for.
  const show = sp.show === "done" ? "closed" : sp.show && sp.show in FILTERS ? sp.show : "open";
  const wanted = sp.t ?? (await cookies()).get("acupro_teams")?.value ?? "";
  const asked = wanted.split(",").filter((id) => teams.some((t) => t.id === id)).slice(0, 3);
  const shown = asked.length ? asked : firmwide ? [teams[0].id] : teams.slice(0, 3).map((t) => t.id);
  // Open | Closed: closed projects stay here, view only, for a year after they close; then they move to
  // the Archive, which only the admin and partners see (the database hides them from everyone else).
  const closedView = sp.view === "closed";

  const [{ data: projRows }, { data: subRows }, people] = await Promise.all([
    allRows((a, b) => db.from("projects").select("id, code, name, status, team_id, close_requested_at, close_note, closed_at, close_date, client:client_groups(name)").in("team_id", shown).in("status", ["active", "closed"]).order("code").order("id").range(a, b)).then((data) => ({ data })),
    allRows((a, b) => db.from("subprojects").select(SUB_SELECT).in("project.team_id", shown).neq("approval", "rejected").order("due").order("id").range(a, b)).then((data) => ({ data })),
    assignablePeople(),
  ]);
  // Search: by project name, code or client.
  const term = (sp.q ?? "").trim().toLowerCase();
  // Both lists come in one query, so each tab can show its count; closed ones run newest first.
  const inView = ((projRows ?? []) as unknown as Project[]).filter((p) => !isArchived(p));
  const openCount = inView.filter((p) => p.status === "active").length;
  const closedCount = inView.length - openCount;
  const projects = inView.filter((p) => (p.status === "closed") === closedView)
    .sort((a, b) => (closedView ? b.code - a.code : a.code - b.code))
    .filter((p) => !term || `${p.name} ${p.code} ${p.client.name}`.toLowerCase().includes(term));
  const subs = (subRows ?? []) as unknown as Sub[];
  const bossOf: string[] | "all" = me.role === "partner" ? "all" : me.role === "manager" ? shown.filter((t) => teams.find((x) => x.id === t)?.manager_id === me.id) : [];
  // Team members pick doer and reviewer only from the project's own team.
  const teamPpl = await teamPeople(shown);
  // Team members and the admin pick doer and reviewer from the project's own team (0021); partners and managers from everyone.
  const byTeam = member || me.role === "admin" ? teamPpl : undefined;
  const canCreate = me.role === "partner" || me.role === "manager";
  const canImport = firmwide;
  const n = shown.length;
  const mine = sp.mine === "1";
  const showHref = (v: string, m = mine) => {
    const q = new URLSearchParams();
    if (sp.t) q.set("t", sp.t);
    if (sp.q) q.set("q", sp.q);
    if (v !== "open") q.set("show", v);
    if (m) q.set("mine", "1");
    const str = q.toString();
    return str ? `/teams?${str}` : "/teams";
  };
  const viewHref = (closed: boolean) => {
    const q = new URLSearchParams();
    if (sp.t) q.set("t", sp.t);
    if (sp.q) q.set("q", sp.q);
    if (closed) q.set("view", "closed");
    const str = q.toString();
    return str ? `/teams?${str}` : "/teams";
  };
  const statuses = FILTERS[show].statuses;
  // The filter sits in each project's header line, next to Select all. It applies to the whole page.
  const filterMenu = (
    <details className="fmenu" key={`${show}${mine}`}>
      <summary className={`fbtn ${show !== "open" || mine ? "on" : ""}`} aria-label="Filter subprojects">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        {show === "open" && !mine ? "Filter" : [show !== "open" ? FILTERS[show].label : "", mine ? "Mine" : ""].filter(Boolean).join(", ")}
      </summary>
      <nav className="menu" aria-label="Show subprojects">
        {Object.entries(FILTERS).map(([v, { label: l }]) => (
          <Link key={v} href={showHref(v)} className={`mitem ${show === v ? "on" : ""}`} aria-current={show === v ? "true" : undefined}>{l}</Link>
        ))}
        <Link href={showHref(show, !mine)} className={`mitem ${mine ? "on" : ""}`} style={{ borderTop: "1px solid var(--soft)", marginTop: 4, paddingTop: 11 }}
          aria-current={mine ? "true" : undefined}>Only work I do or review</Link>
      </nav>
    </details>
  );
  const visible = (s: Sub) => closedView || ((!statuses || statuses.includes(s.status)) && (!mine || s.doer?.id === me.id || s.reviewer?.id === me.id));

  // With no actions (members, managers who cannot import), the picker and search join the tabs line,
  // like My work, instead of sitting alone on a row of their own (0023).
  const hasActions = canCreate || canImport;
  const pickers = (
    <>
      {teams.length > 1 && <TeamPicker teams={teams.map(({ id, name }) => ({ id, name }))} selected={shown} />}
      <WorkSearch shown={shown} />
    </>
  );

  return (
    <>
      <h1 className="sr">{me.role === "admin" ? "Subprojects" : "Teams"}{n === 1 ? `: ${teams.find((t) => t.id === shown[0])!.name}` : ""}</h1>
      {hasActions && <div className="head mb">
        {/* Actions on the left; the team picker, then the search, on the right (same place on every page). */}
        <div className="bar tl">
          {canCreate && <Link className="btn" href="/projects/new">+ Create project</Link>}
          {canImport && <Link className="btn o" href="/projects/import?what=subprojects&from=subprojects">Import subprojects</Link>}
        </div>
        <div className="bar tr">{pickers}</div>
      </div>}
      {/* Open | Closed as tabs, like To do | To review on My work (0023). */}
      <div className="wbar">
        <nav className="wtabs" aria-label="Open or closed projects">
          <Link href={viewHref(false)} className={closedView ? "" : "on"} aria-current={closedView ? undefined : "page"}>Open <span className="bd">{openCount}</span></Link>
          <Link href={viewHref(true)} className={closedView ? "on" : ""} aria-current={closedView ? "page" : undefined}>Closed <span className="bd">{closedCount}</span></Link>
        </nav>
        {!hasActions && <div className="wr">{pickers}</div>}
      </div>
      <div className={`cols n${n}`}>
        {shown.map((tid) => {
          const team = teams.find((t) => t.id === tid)!;
          const tp = projects.filter((p) => p.team_id === tid);
          return (
            <section key={tid} className={n > 1 ? "compact" : ""}>
              {n > 1 && <div className="colhd"><h2>{team.name}</h2><span className="sm">{team.manager.full_name}</span></div>}
              <div className="pcards">
                {tp.length === 0 && <div className="empty">{term ? `No projects match "${sp.q}".` : closedView ? "No projects closed in the last year." : "No open projects."}</div>}
                {tp.map((p, i) => {
                  const ps = subs.filter((s) => s.project.id === p.id);
                  const done = ps.filter((s) => s.status === "closed").length;
                  const open = ps.filter((s) => s.status === "not_started" || s.status === "in_progress").length;
                  const allClosed = ps.length > 0 && done === ps.length;
                  const boss = bossOf === "all" || bossOf.includes(p.team_id);
                  return (
                    <ProjectBlock key={p.id} id={p.id} code={p.code} name={p.name} client={p.client.name} first={i === 0}
                      count={closedView ? `Closed ${fdy(p.closed_at ? firmDate(p.closed_at) : p.close_date)}` : p.close_requested_at ? "Waiting to close" : !ps.length ? "No subprojects" : allClosed ? "All closed" : `${open} open`} countOk={!closedView && allClosed && !member}
                      defaultOpen={!!term || sp.open === p.id} focus={sp.open === p.id ? sp.k ?? "1" : undefined}>
                      {closedView ? (
                        <SubList subs={ps} me={me.id} people={people} peopleByTeam={byTeam} bossOf={[]} viewOnly />
                      ) : <>
                        <SubList subs={ps.filter(visible)} me={me.id} people={people} peopleByTeam={byTeam} bossOf={bossOf}
                          laterAfter={show === "open" && !term && sp.open !== p.id ? isoInDays(30) : undefined} tools={filterMenu}
                          empty={!ps.length ? "No subprojects yet." : mine ? "Nothing of yours here." : FILTERS[show].empty}
                          openFirst={sp.sub ? ps.find((s) => s.id === sp.sub) : undefined} openKey={sp.k}
                          addTo={!p.close_requested_at ? { projectId: p.id, manager: team.manager_id, people: teamPpl[p.team_id] ?? [] } : undefined} />
                        {!firmwide && p.close_note && !p.close_requested_at && <div className="closeln back2">Sent back by the admin: {p.close_note}</div>}
                        {allClosed && (boss || me.role === "admin") && <ProjectClose id={p.id} name={p.name} total={ps.length} waiting={!!p.close_requested_at} note={null} canSend={boss} reviewHref={firmwide ? "/close" : undefined} />}
                      </>}
                    </ProjectBlock>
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
