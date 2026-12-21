import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { myWork, sendBackNotes, teamPeople } from "@/features/subprojects/subproject.repository";
import { visibleTeams } from "@/features/teams/team.repository";
import { type Sub } from "@/types";
import { byCode, daysBetween, fd, isoInDays, nearDate, todayIso, weekEndIso } from "@/lib/utils/labels";
import WorkBoard, { type Card, type Column } from "@/features/subprojects/components/WorkBoard";
import SubList from "@/features/subprojects/components/SubList";
import ProjectBlock from "@/features/projects/components/ProjectBlock";
import ListSearch from "@/components/shared/ListSearch";
import { LATER_AFTER_DAYS } from "@/config/business-rules";

// My work: only the subprojects where I am the doer or the reviewer, for every level.
// Two views (decision 0013): By week (the board) and By project (the team page's sections, limited to my work).
// One lean bar: To do / To review tabs with counts on the left; search (project view) and the view switch on the right.
const FILTERS: Record<string, { label: string; statuses: string[] | null }> = {
  open: { label: "Not started & in progress", statuses: ["not_started", "in_progress"] },
  review: { label: "Submitted", statuses: ["submitted"] },
  closed: { label: "Reviewed and closed", statuses: ["closed"] },
  all: { label: "All", statuses: null },
};

export default async function Work({ searchParams }: { searchParams: Promise<{ tab?: string; by?: string; show?: string; q?: string }> }) {
  const me = await requireMe(["partner", "senior", "member"]);
  const sp = await searchParams;
  const tab = sp.tab === "review" ? "review" : "do";
  const byProject = sp.by === "project";
  // Closed work is read only when the By project filter asks for it (Reviewed and closed, or All).
  const withClosed = sp.by === "project" && (sp.show === "closed" || sp.show === "all");
  const [all, mine] = await Promise.all([myWork(me.id, withClosed), visibleTeams(me)]);
  const todo = all.filter((s) => s.doer?.id === me.id && ["not_started", "in_progress"].includes(s.status));
  const review = all.filter((s) => s.reviewer?.id === me.id && s.status === "submitted");

  // Work the reviewer sent back shows their comment on the card, until it is submitted again.
  const backNote = await sendBackNotes(todo.filter((s) => s.status === "in_progress").map((s) => s.id));

  // Board by week: late and today sit at the top of This week.
  const today = todayIso();
  const end1 = weekEndIso(0), end2 = weekEndIso(1);
  const later = isoInDays(LATER_AFTER_DAYS);
  const card = (s: Sub): Card => {
    const d = daysBetween(today, s.due);
    const extra = {
      note: backNote.get(s.id),
      from: tab === "review" ? `from ${(s.doer?.full_name ?? "").split(" ")[0]}` : undefined,
      far: s.status === "not_started" && s.due > later,
    };
    const open = s.status !== "submitted";
    if (open && d < 0) return { sub: s, when: `${-d} ${d === -1 ? "day" : "days"} late`, tone: "late", ...extra };
    if (open && d === 0) return { sub: s, when: "Today", tone: "today", ...extra };
    return { sub: s, when: nearDate(s.due), tone: "", ...extra };
  };
  const shown = tab === "do" ? todo : review;
  // By project: the tab picks my role; the filter picks statuses (To do: open work, To review: submitted, unless filtered).
  const dflt = tab === "do" ? "open" : "review";
  const show = sp.show && sp.show in FILTERS ? sp.show : dflt;
  const statuses = FILTERS[show].statuses;
  const term = (sp.q ?? "").trim().toLowerCase();
  const mineByRole = all.filter((s) => (tab === "do" ? s.doer?.id === me.id : s.reviewer?.id === me.id)
    && (!statuses || statuses.includes(s.status))
    && (!term || `${s.project.name} ${s.project.code} ${s.project.client.name} ${s.name}`.toLowerCase().includes(term)));
  const byProj = new Map<string, Sub[]>();
  for (const s of [...mineByRole].sort((a, b) => a.project.code - b.project.code || byCode(a.code, b.code))) {
    byProj.set(s.project.id, [...(byProj.get(s.project.id) ?? []), s]);
  }
  const board = !byProject;
  const columns: Column[] = [
    { title: "This week", cards: shown.filter((s) => s.due <= end1).map(card), lead: true },
    { title: "Next week", cards: shown.filter((s) => s.due > end1 && s.due <= end2).map(card) },
    { title: "Later", cards: shown.filter((s) => s.due > end2).map(card) },
  ];
  const groups: [string, Sub[]][] = [...byProj.entries()];
  const href = (o: { tab?: string; by?: boolean; show?: string }) => {
    const q = new URLSearchParams();
    const t = o.tab ?? tab, b = o.by ?? byProject;
    if (t !== "do") q.set("tab", t);
    if (b) q.set("by", "project");
    if (b && o.show && o.show !== (t === "do" ? "open" : "review")) q.set("show", o.show);
    if (b && sp.q && o.tab === undefined) q.set("q", sp.q);
    const str = q.toString();
    return str ? `/work?${str}` : "/work";
  };
  const filterMenu = (
    <details className="fmenu" key={show}>
      <summary className={`fbtn ${show !== dflt ? "on" : ""}`} aria-label="Filter subprojects">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        {show === dflt ? "Filter" : FILTERS[show].label}
      </summary>
      <nav className="menu" aria-label="Show subprojects">
        {Object.entries(FILTERS).map(([v, { label: l }]) => (
          <Link key={v} href={href({ show: v })} className={`mitem ${show === v ? "on" : ""}`} aria-current={show === v ? "true" : undefined}>{l}</Link>
        ))}
      </nav>
    </details>
  );

  // Work is given inside the project's own team: each project offers its team's people.
  const byTeam = await teamPeople([...new Set(all.map((s) => s.project.team_id))]);
  // Seniors and partners can do what a team's manager could, in the teams they are in.
  const bossOf = me.role === "senior" || me.role === "partner" ? mine.map((t) => t.id) : [];

  return (
    <>
      <h1 className="sr">My work</h1>
      <div className="wbar">
        <nav className="wtabs" aria-label="My work">
          {([["do", "To do", todo.length], ["review", "To review", review.length]] as const).map(([k, l, c]) => (
            <Link key={k} href={href({ tab: k })} className={tab === k ? "on" : ""} aria-current={tab === k ? "page" : undefined}>{l} <span className="bd">{c}</span></Link>
          ))}
        </nav>
        {/* The search (by project only), then the view switch at the far right, where it never moves. */}
        <div className="wr">
          {byProject && <ListSearch />}
          <div className="vsw" role="group" aria-label="View">
            <Link href={href({ by: false })} className={byProject ? "" : "on"} aria-label="By week" title="By week" aria-current={byProject ? undefined : "true"}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><rect x="3" y="4" width="5" height="16" rx="1" /><rect x="10" y="4" width="5" height="11" rx="1" /><rect x="17" y="4" width="4" height="7" rx="1" /></svg>
            </Link>
            <Link href={href({ by: true })} className={byProject ? "on" : ""} aria-label="By project" title="By project" aria-current={byProject ? "true" : undefined}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </Link>
          </div>
        </div>
      </div>
      {board && <WorkBoard laterAfter={fd(later)} columns={columns} me={me.id} peopleByTeam={byTeam} />}
      {!board && (
        <div className="pcards">
          {groups.length === 0 && <div className="empty">{term ? `Nothing matches "${sp.q}".` : "Nothing here."}</div>}
          {groups.map(([pid, list], i) => {
            const p = list[0].project;
            return (
              <ProjectBlock key={pid} id={p.id} code={p.code} name={p.name} client={p.client.name} first={i === 0} count={String(list.length)} defaultOpen>
                <SubList subs={list} me={me.id} peopleByTeam={byTeam} bossOf={bossOf} tools={filterMenu} />
              </ProjectBlock>
            );
          })}
        </div>
      )}
    </>
  );
}
