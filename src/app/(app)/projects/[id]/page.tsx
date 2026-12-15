import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { SUB_SELECT, assignablePeople, teamPeople, type Sub } from "@/lib/data";
import { dmy, inr } from "@/lib/labels";
import SubList from "@/components/SubList";
import AddRow from "@/components/AddRow";
import ProjectClose from "@/components/ProjectClose";

type P = {
  id: string; code: number; name: string; status: string; team_id: string; close_date: string | null; renewal_date: string | null;
  fee: number | null; fee_basis: string | null; fee_status: string | null; close_requested_at: string | null; close_note: string | null;
  client: { name: string }; team: { name: string; manager_id: string };
};

// One project: its details, every subproject the viewer may see, and the line to send it to the admin.
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  const db = await supabaseServer();
  const { data } = await db.from("projects")
    .select("id, code, name, status, team_id, close_date, renewal_date, fee, fee_basis, fee_status, close_requested_at, close_note, client:client_groups(name), team:teams(name, manager_id)")
    .eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as unknown as P;
  const [{ data: subRows }, people, teamPpl] = await Promise.all([
    db.from("subprojects").select(SUB_SELECT).eq("project_id", p.id).neq("approval", "rejected").order("seq"),
    assignablePeople(),
    me.role === "admin" ? Promise.resolve({} as Awaited<ReturnType<typeof teamPeople>>) : teamPeople([p.team_id]),
  ]);
  const subs = (subRows ?? []) as unknown as Sub[];
  const boss = me.role === "partner" || p.team.manager_id === me.id;
  const firm = me.role === "partner" || me.role === "admin";
  const allClosed = subs.length > 0 && subs.every((s) => s.status === "closed");
  const closed = p.status === "closed";
  const doneN = subs.filter((s) => s.status === "closed").length;

  return (
    <>
      <Link href={firm && me.role === "admin" ? "/projects" : "/teams"} className="back">← {me.role === "admin" ? "Projects" : "My teams"}</Link>
      <div className="head" style={{ marginTop: 8 }}>
        <h1 style={{ margin: 0 }}>{p.name}</h1>
        <span className="bar">
          {firm && !closed && <Link className="btn o s" href={`/projects/import?p=${p.code}`}>Import subprojects</Link>}
          <span className={`tag ${closed ? "d" : p.close_requested_at ? "p" : ""}`}>{closed ? "Closed" : p.close_requested_at ? "Waiting to close" : me.role === "member" ? "Active" : `${doneN} of ${subs.length} closed`}</span>
        </span>
      </div>
      <div className="pmeta">
        <span><span className="num" style={{ color: "var(--blue)", fontWeight: 600 }}>{p.code}</span></span>
        <span>Group <b>{p.client.name}</b></span>
        <span>Team <b>{p.team.name}</b></span>
        {p.close_date && <span>Close date <b>{dmy(p.close_date)}</b></span>}
        {p.renewal_date && <span>Renewal <b>{dmy(p.renewal_date)}</b></span>}
        {(firm || boss) && p.fee != null && <span>Fee <b>{inr(p.fee)}</b>{p.fee_basis ? `, ${p.fee_basis.toLowerCase()}` : ""}{p.fee_status ? ` (${p.fee_status.toLowerCase()})` : ""}</span>}
      </div>
      {/* The note is for the team that has to fix it, not for the admin or partner who wrote it. */}
      {!firm && p.close_note && !p.close_requested_at && !closed && <div className="closeln back2" style={{ margin: "0 0 14px" }}>Sent back by the admin: {p.close_note}</div>}
      <div className="card">
        <SubList subs={subs} me={me.id} people={people} peopleByTeam={me.role === "member" ? teamPpl : undefined}
          bossOf={me.role === "partner" ? "all" : boss ? [p.team_id] : []} viewOnly={me.role === "admin"} empty="No subprojects yet." />
        {!closed && me.role !== "admin" && p.status === "active" && !p.close_requested_at && (
          <AddRow me={me.id} projectId={p.id} people={teamPpl[p.team_id] ?? []} manager={p.team.manager_id} />
        )}
        {!closed && allClosed && (boss || firm) && (
          <ProjectClose id={p.id} name={p.name} total={subs.length} waiting={!!p.close_requested_at} note={null} canSend={boss} />
        )}
      </div>
      {me.role === "admin" && p.close_requested_at && !closed && <p style={{ marginTop: 14 }}><Link href="/close">Review it in To close →</Link></p>}
    </>
  );
}
