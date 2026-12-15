import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { assignablePeople, SUB_SELECT, teamPeople, type Sub } from "@/lib/data";
import { daysBetween, fd, todayIso, weekEndIso } from "@/lib/labels";
import WorkBoard, { type Card, type Column } from "@/components/WorkBoard";
import SubList from "@/components/SubList";
import RequestSub from "@/components/RequestSub";

// My work: only the subprojects where I am the doer or the reviewer, for every level.
export default async function Work({ searchParams }: { searchParams: Promise<{ tab?: string; by?: string }> }) {
  const me = await requireMe(["partner", "manager", "member"]);
  const sp = await searchParams;
  const tab = sp.tab ?? "do";
  const byProject = sp.by === "project";
  const db = await supabaseServer();
  const { data } = await db.from("subprojects").select(SUB_SELECT)
    .or(`doer_id.eq.${me.id},reviewer_id.eq.${me.id}`).eq("approval", "approved").order("due");
  const all = (data ?? []) as unknown as Sub[];
  const todo = all.filter((s) => s.doer.id === me.id && ["not_started", "in_progress", "sent_back"].includes(s.status));
  const review = all.filter((s) => s.reviewer.id === me.id && s.status === "submitted");
  const done = all.filter((s) => (s.doer.id === me.id && s.status === "submitted") || ["closed", "not_applicable"].includes(s.status));
  const people = await assignablePeople();

  // Board by week: late and today sit at the top of This week.
  const today = todayIso();
  const end1 = weekEndIso(0), end2 = weekEndIso(1);
  const card = (s: Sub): Card => {
    const d = daysBetween(today, s.due);
    if (d < 0 && s.status !== "submitted") return { sub: s, when: `${-d} ${d === -1 ? "day" : "days"} late`, tone: "late" };
    if (d === 0) return { sub: s, when: "Today", tone: "today" };
    if (d === 1) return { sub: s, when: "Tomorrow", tone: "" };
    return { sub: s, when: fd(s.due), tone: "" };
  };
  const shown = tab === "do" ? todo : tab === "review" ? review : done;
  // By project: one card per project, in project-code order, so a whole engagement can be handled together.
  const byProj = new Map<string, Sub[]>();
  for (const s of [...shown].sort((a, b) => a.code.localeCompare(b.code))) {
    const k = `${s.project.code} · ${s.project.name} · ${s.project.client.name}`;
    byProj.set(k, [...(byProj.get(k) ?? []), s]);
  }
  const board = !byProject && tab !== "done";
  const columns: Column[] = [
    { title: "This week", cards: shown.filter((s) => s.due <= end1).map(card), lead: true },
    { title: "Next week", cards: shown.filter((s) => s.due > end1 && s.due <= end2).map(card) },
    { title: "Later", cards: shown.filter((s) => s.due > end2).map(card) },
  ];
  const groups: [string, Sub[]][] = byProject ? [...byProj.entries()] : [["Submitted & closed", done]];

  const { data: teamProjects } = me.role === "member"
    ? await db.from("projects").select("id, code, name, team_id").eq("status", "active").order("code")
    : { data: [] };

  // Team members may only pick people from the project's own team.
  const byTeam = me.role === "member"
    ? await teamPeople([...new Set([...all.map((s) => s.project.team_id), ...(teamProjects ?? []).map((p) => p.team_id)])])
    : undefined;

  return (
    <>
      <div className="head">
        <div><div className="lab">{me.full_name}</div><h1>My work</h1></div>
        {me.role === "member" && (teamProjects?.length ?? 0) > 0 && (
          <RequestSub me={me.id} projects={teamProjects ?? []} people={people} peopleByTeam={byTeam} />
        )}
      </div>
      <div className="bar" style={{ justifyContent: "space-between", margin: "18px 0 22px", flexWrap: "wrap", gap: 10 }}>
      <div className="seg" role="tablist">
        {[["do", `To do ${todo.length}`], ["review", `To review ${review.length}`], ["done", "Submitted & closed"]].map(([k, l]) => (
          <Link key={k} href={`/work?tab=${k}${byProject ? "&by=project" : ""}`} role="tab" aria-selected={tab === k} className={`segl ${tab === k ? "on" : ""}`}>{l}</Link>
        ))}
      </div>
      <div className="seg" aria-label="Group by">
        <Link href={`/work?tab=${tab}`} className={`segl ${byProject ? "" : "on"}`}>By date</Link>
        <Link href={`/work?tab=${tab}&by=project`} className={`segl ${byProject ? "on" : ""}`}>By project</Link>
      </div>
      </div>
      {board && <WorkBoard columns={columns} me={me.id} people={people} peopleByTeam={byTeam} />}
      {!board && <div className="stack">
        {groups.filter(([, l]) => l.length || (!byProject && groups.length === 1)).map(([title, list]) => (
          <section key={title} className="stack" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 14, fontWeight: 600, color: title === "Overdue" ? "var(--red)" : "var(--mut)" }}>{title}{byProject ? ` · ${list.length}` : ""}</h2>
            <div className="card">
              <SubList subs={list} me={me.id} people={people} peopleByTeam={byTeam} bossOf={[]} mode="work" hideClient={byProject} empty="Nothing here." />
            </div>
          </section>
        ))}
        {byProject && !shown.length && <div className="card empty">Nothing here.</div>}
      </div>}
    </>
  );
}
