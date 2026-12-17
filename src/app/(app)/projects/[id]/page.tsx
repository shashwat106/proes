import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/authentication/session";
import { assignablePeople, projectSubprojects, teamPeople } from "@/features/subprojects/subproject.repository";
import { projectById } from "@/features/projects/project.repository";
import { countProgress, fdy, inr, projectState } from "@/lib/utils/labels";
import SubList from "@/features/subprojects/components/SubList";
import ProjectClose from "@/features/projects/components/ProjectClose";


// One project: its details, every subproject the viewer may see, and the line to send it to the admin.
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ subs?: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  // Set by Create project when the project was made but its subprojects file was refused.
  const subsError = (await searchParams).subs;
  const p = await projectById(id);
  if (!p) notFound();
  const [subs, people, teamPpl] = await Promise.all([projectSubprojects(p.id), assignablePeople(), teamPeople([p.team_id])]);
  const boss = me.role === "partner" || p.team.manager_id === me.id;
  const firm = me.role === "partner" || me.role === "admin";
  const allClosed = subs.length > 0 && subs.every((s) => s.status === "closed");
  const closed = p.status === "closed";

  const st = projectState(p, countProgress(subs));
  const back = me.role === "admin" ? ["/projects", "Projects"] : me.role === "partner" ? ["/teams", "Teams"] : ["/teams", "My teams"];

  return (
    <>
      <Link href={back[0]} className="back">← {back[1]}</Link>
      <div className="head">
        <div>
          <div className="eyebrow"><span className="code">{p.code}</span>{p.client.name}</div>
          <h1>{p.name}</h1>
          {/* The status sits under the title (0023); members see "Active". */}
          <div className="pstat"><span className={`tag ${closed ? "d" : p.close_requested_at ? "p" : ""}`}>{closed ? "Closed" : p.close_requested_at ? "Waiting to close" : me.role === "member" ? "Active" : st.text}</span></div>
        </div>
        <span className="bar">
          {firm && !closed && !p.close_requested_at && <Link className="btn o" href={`/projects/import?p=${p.code}`}>Import subprojects</Link>}
          {/* The subproject list puts its search and "+ Add subproject" here, on the project's title line (0021). */}
          <span id="sub-tools" className="btools" />
        </span>
      </div>
      {/* Admins and partners see the team here; a member or manager already sees it in the top bar (0023). */}
      <div className="pmeta">
        {firm && <span>Team <b>{p.team.name}</b></span>}
        {p.close_date && <span>Close date <b>{fdy(p.close_date)}</b></span>}
        {p.renewal_date && <span>Renewal <b>{fdy(p.renewal_date)}</b></span>}
        {(firm || boss) && p.fee != null && <span>Fee <b>{inr(p.fee)}</b>{p.fee_basis ? `, ${p.fee_basis.toLowerCase()}` : ""}{p.fee_status ? ` (${p.fee_status.toLowerCase()})` : ""}</span>}
      </div>
      {subsError && <div className="closeln back2" role="alert" style={{ margin: "0 0 14px" }}>The project was created, but its subprojects were not added: {subsError} Use Import subprojects to try again.</div>}
      {/* The note is for the team that has to fix it, not for the admin or partner who wrote it. */}
      {!firm && p.close_note && !p.close_requested_at && !closed && <div className="closeln back2" style={{ margin: "0 0 14px" }}>Sent back by the admin: {p.close_note}</div>}
      <div className="card">
        <SubList subs={subs} me={me.id} people={people} peopleByTeam={me.role === "member" || me.role === "admin" ? teamPpl : undefined}
          viewOnly={closed} waiting={!!p.close_requested_at}
          bossOf={me.role === "partner" ? "all" : boss ? [p.team_id] : []} toolsIn="sub-tools" empty="No subprojects yet."
          addTo={!closed && !p.close_requested_at && (firm || boss || (teamPpl[p.team_id] ?? []).some((x) => x.id === me.id)) ? { projectId: p.id, manager: p.team.manager_id, people: teamPpl[p.team_id] ?? [] } : undefined} />
        {!closed && allClosed && (boss || firm) && (
          <ProjectClose id={p.id} name={p.name} total={subs.length} waiting={!!p.close_requested_at} note={null} canSend={boss}
            reviewHref={firm ? "/close" : undefined} />
        )}
      </div>
    </>
  );
}
