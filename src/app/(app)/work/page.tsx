import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { allRows, assignablePeople, SUB_SELECT, teamPeople, type Sub } from "@/lib/data";
import { daysBetween, fd, isoInDays, nearDate, todayIso, weekEndIso } from "@/lib/labels";
import WorkBoard, { type Card, type Column } from "@/components/WorkBoard";
import SubList from "@/components/SubList";
import ProjectBlock from "@/components/ProjectBlock";
import ProjectSearch from "@/components/ProjectSearch";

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
  const me = await requireMe(["partner", "manager", "member"]);
  const sp = await searchParams;
  const tab = sp.tab === "review" ? "review" : "do";
  const byProject = sp.by === "project";
  const db = await supabaseServer();
  // Closed work is read only when the By project filter asks for it (Reviewed and closed, or All); otherwise just
  // open work. Read page by page, so a long closed history can never push current work out of the list.
  const withClosed = sp.by === "project" && (sp.show === "closed" || sp.show === "all");
  const all = await allRows<Sub>((a, b) => {
    const q = db.from("subprojects").select(SUB_SELECT)
      .or(`doer_id.eq.${me.id},reviewer_id.eq.${me.id}`).eq("approval", "approved");
    return (withClosed ? q : q.in("status", ["not_started", "in_progress", "submitted"])).order("due").order("id").range(a, b);
  });
  const todo = all.filter((s) => s.doer?.id === me.id && ["not_started", "in_progress"].includes(s.status));
  const review = all.filter((s) => s.reviewer?.id === me.id && s.status === "submitted");
  const people = await assignablePeople();

  // Work the reviewer sent back shows their comment on the card, until it is submitted again.
  const wip = todo.filter((s) => s.status === "in_progress").map((s) => s.id);
  const backNote = new Map<string, string>();
  if (wip.length) {
    // In batches of 100 ids, so the request address stays short however much work is in progress.
    const batches: string[][] = [];
    for (let i = 0; i < wip.length; i += 100) batches.push(wip.slice(i, i + 100));
    const parts = await Promise.all(batches.map((ids) => Promise.all([
      db.from("activity_log").select("subproject_id, action").in("subproject_id", ids)
        .in("action", ["subproject.send_back", "subproject.submit", "subproject.reopen"]).order("at", { ascending: false }),
      db.from("comments").select("subproject_id, body, author:profiles!comments_author_id_fkey(full_name)").in("subproject_id", ids).order("created_at", { ascending: false }),
    ])));
    const acts = parts.flatMap(([x]) => x.data ?? []);
    const cms = parts.flatMap(([, y]) => y.data ?? []);
    const lastAct = new Map<string, string>();
    for (const a of acts ?? []) if (a.subproject_id && !lastAct.has(a.subproject_id)) lastAct.set(a.subproject_id, a.action);
    for (const c of (cms ?? []) as unknown as { subproject_id: string; body: string; author: { full_name: string } | null }[]) {
      if (lastAct.get(c.subproject_id) === "subproject.send_back" && !backNote.has(c.subproject_id)) {
        backNote.set(c.subproject_id, `${(c.author?.full_name ?? "").split(" ")[0]}: ${c.body}`);
      }
    }
  }

  // Board by week: late and today sit at the top of This week.
  const today = todayIso();
  const end1 = weekEndIso(0), end2 = weekEndIso(1);
  const later = isoInDays(30);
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
  for (const s of [...mineByRole].sort((a, b) => a.project.code - b.project.code || a.code.localeCompare(b.code))) {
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

  // Team members may only pick people from the project's own team.
  const byTeam = me.role === "member"
    ? await teamPeople([...new Set(all.map((s) => s.project.team_id))])
    : undefined;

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
          {byProject && <ProjectSearch />}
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
      {board && <WorkBoard laterAfter={fd(later)} columns={columns} me={me.id} people={people} peopleByTeam={byTeam} />}
      {!board && (
        <div className="pcards">
          {groups.length === 0 && <div className="empty">{term ? `Nothing matches "${sp.q}".` : "Nothing here."}</div>}
          {groups.map(([pid, list], i) => {
            const p = list[0].project;
            return (
              <ProjectBlock key={pid} id={p.id} code={p.code} name={p.name} client={p.client.name} first={i === 0} count={String(list.length)} defaultOpen>
                <SubList subs={list} me={me.id} people={people} peopleByTeam={byTeam} bossOf={me.role === "partner" ? "all" : []} tools={filterMenu} />
              </ProjectBlock>
            );
          })}
        </div>
      )}
    </>
  );
}
