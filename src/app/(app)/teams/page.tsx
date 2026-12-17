import Link from "next/link";
import { fdy, firmDate, isArchived, isoInDays } from "@/lib/utils/labels";
import { cookies } from "next/headers";
import { requireMe } from "@/lib/authentication/session";
import { assignablePeople, teamPeople, teamWork } from "@/features/subprojects/subproject.repository";
import { visibleTeams } from "@/features/teams/team.repository";
import { type Sub } from "@/types";
import TeamPicker from "@/features/teams/components/TeamPicker";
import SubList from "@/features/subprojects/components/SubList";
import ProjectClose from "@/features/projects/components/ProjectClose";
import WorkSearch from "@/features/subprojects/components/WorkSearch";
import ProjectBlock from "@/features/projects/components/ProjectBlock";
import { TEAMS_COOKIE } from "@/config/application";
import { LATER_AFTER_DAYS, MAX_TEAMS_SHOWN } from "@/config/business-rules";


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
  const firmwide = me.role === "partner" || me.role === "admin";
  const member = me.role === "member";

  const teams = await visibleTeams(me);
  if (!teams.length) return <><h1 className="sr">{me.role === "admin" ? "Subprojects" : "Teams"}</h1><div className="card empty">No teams yet.</div></>;

  // The address wins; otherwise the teams last picked on this computer.
  const sp = await searchParams;
  // Open work by default; completed (closed or not applicable) only when asked for.
  const show = sp.show === "done" ? "closed" : sp.show && sp.show in FILTERS ? sp.show : "open";
  const wanted = sp.t ?? (await cookies()).get(TEAMS_COOKIE.name)?.value ?? "";
  const asked = wanted.split(",").filter((id) => teams.some((t) => t.id === id)).slice(0, MAX_TEAMS_SHOWN);
  const shown = asked.length ? asked : firmwide ? [teams[0].id] : teams.slice(0, MAX_TEAMS_SHOWN).map((t) => t.id);
  // Open | Closed: closed projects stay here, view only, for a year after they close; then they move to
  // the Archive, which only the admin and partners see (the database hides them from everyone else).
  const closedView = sp.view === "closed";

  const [{ projects: projRows, subs }, people, teamPpl] = await Promise.all([
    teamWork(shown, closedView ? "closed" : "active"),
    assignablePeople(),
    teamPeople(shown),
  ]);
  // Search: by project name, code or client.
  const term = (sp.q ?? "").trim().toLowerCase();
  // Both lists come in one query, so each tab can show its count; closed ones run newest first.
  const inView = projRows.filter((p) => !isArchived(p));
  const openCount = inView.filter((p) => p.status === "active").length;
  const closedCount = inView.length - openCount;
  const projects = inView.filter((p) => (p.status === "closed") === closedView)
    .sort((a, b) => (closedView ? b.code - a.code : a.code - b.code))
    .filter((p) => !term || `${p.name} ${p.code} ${p.client.name}`.toLowerCase().includes(term));
  // Anyone in a project's team can send it to the admin to close, once all its work is closed.
  const inTeam = (team: string) => (teamPpl[team] ?? []).some((x) => x.id === me.id);
  // Each project's subprojects, grouped once (not by searching the whole list for every project).
  const subsOf = new Map<string, typeof subs>();
  for (const s of subs) {
    const list = subsOf.get(s.project.id);
    if (list) list.push(s); else subsOf.set(s.project.id, [s]);
  }
  const bossOf: string[] | "all" = me.role === "partner" ? "all" : me.role === "manager" ? shown.filter((t) => teams.find((x) => x.id === t)?.manager_id === me.id) : [];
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
              {n > 1 && <div className="colhd"><h2>{team.name}</h2><span className="sm">{team.manager?.full_name}</span></div>}
              <div className="pcards">
                {tp.length === 0 && <div className="empty">{term ? `No projects match "${sp.q}".` : closedView ? "No projects closed in the last year." : "No open projects."}</div>}
                {tp.map((p, i) => {
                  const ps = subsOf.get(p.id) ?? [];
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
                          laterAfter={show === "open" && !term && sp.open !== p.id ? isoInDays(LATER_AFTER_DAYS) : undefined} tools={filterMenu}
                          empty={!ps.length ? "No subprojects yet." : mine ? "Nothing of yours here." : FILTERS[show].empty}
                          openFirst={sp.sub ? ps.find((s) => s.id === sp.sub) : undefined} openKey={sp.k}
                          addTo={!p.close_requested_at ? { projectId: p.id, manager: team.manager_id, people: teamPpl[p.team_id] ?? [] } : undefined} />
                        {!firmwide && p.close_note && !p.close_requested_at && <div className="closeln back2">Sent back by the admin: {p.close_note}</div>}
                        {allClosed && (boss || inTeam(p.team_id) || me.role === "admin") && <ProjectClose id={p.id} name={p.name} total={ps.length} waiting={!!p.close_requested_at} note={null} canSend={me.role !== "admin" && (boss || inTeam(p.team_id))} reviewHref={firmwide ? "/close" : undefined} />}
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
