import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { assignablePeople, SUB_SELECT, type Sub } from "@/lib/data";
import { isLate, isoInDays } from "@/lib/labels";
import SubList from "@/components/SubList";
import RequestSub from "@/components/RequestSub";

// My work: only the subprojects where I am the doer or the reviewer, for every level.
export default async function Work({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireMe(["partner", "manager", "member"]);
  const tab = (await searchParams).tab ?? "do";
  const db = await supabaseServer();
  const { data } = await db.from("subprojects").select(SUB_SELECT)
    .or(`doer_id.eq.${me.id},reviewer_id.eq.${me.id}`).eq("approval", "approved").order("due");
  const all = (data ?? []) as unknown as Sub[];
  const todo = all.filter((s) => s.doer.id === me.id && ["not_started", "in_progress", "sent_back"].includes(s.status));
  const review = all.filter((s) => s.reviewer.id === me.id && s.status === "submitted");
  const done = all.filter((s) => (s.doer.id === me.id && s.status === "submitted") || ["closed", "not_applicable"].includes(s.status));
  const people = await assignablePeople();

  const in7 = isoInDays(7);
  const groups: [string, Sub[]][] =
    tab === "do"
      ? [
          ["Overdue", todo.filter(isLate)],
          ["Next 7 days", todo.filter((s) => !isLate(s) && s.due <= in7)],
          ["Later", todo.filter((s) => !isLate(s) && s.due > in7)],
        ]
      : [[tab === "review" ? "Waiting for you" : "Submitted & closed", tab === "review" ? review : done]];

  const { data: teamProjects } = me.role === "member"
    ? await db.from("projects").select("id, code, name, team_id").eq("status", "active").order("code")
    : { data: [] };

  return (
    <>
      <div className="head">
        <div><div className="lab">{me.full_name}</div><h1>My work</h1></div>
        {me.role === "member" && (teamProjects?.length ?? 0) > 0 && (
          <RequestSub me={me.id} projects={teamProjects ?? []} people={people} />
        )}
      </div>
      <div className="meta">
        {todo.length} to do · {review.length} to review · <span className="dot on" style={{ display: "inline-block", marginTop: 0, verticalAlign: "middle" }} /> started
      </div>
      <div className="seg" role="tablist" style={{ marginBottom: 22 }}>
        {[["do", "To do"], ["review", `To review · ${review.length}`], ["done", "Submitted & closed"]].map(([k, l]) => (
          <Link key={k} href={`/work?tab=${k}`} role="tab" aria-selected={tab === k} className={`segl ${tab === k ? "on" : ""}`}>{l}</Link>
        ))}
      </div>
      <div className="stack">
        {groups.filter(([, l]) => l.length || groups.length === 1).map(([title, list]) => (
          <section key={title} className="stack" style={{ gap: 8 }}>
            <h2 style={{ fontSize: 14, fontWeight: 600, color: title === "Overdue" ? "var(--red)" : "var(--mut)" }}>{title}</h2>
            <div className="card">
              <SubList subs={list} me={me.id} people={people} bossOf={[]} mode="work" empty="Nothing here." />
            </div>
          </section>
        ))}
        {tab === "do" && !todo.length && <div className="card empty">Nothing to do. Well done.</div>}
      </div>
    </>
  );
}
