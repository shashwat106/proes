import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/validation/ids";
import { requireMe } from "@/lib/authentication/session";
import { projectSubprojects, teamPeople } from "@/features/subprojects/subproject.repository";
import { projectById } from "@/features/projects/project.repository";
import { countProgress, fdy, projectState, money, projectNo } from "@/lib/utils/labels";
import SubList from "@/features/subprojects/components/SubList";
import ProjectClose from "@/features/projects/components/ProjectClose";
import EditProject from "@/features/projects/components/EditProject";
import { groupOptions } from "@/features/client-groups/group.repository";
import { teamsForNewProject } from "@/features/teams/team.repository";
import ProjectLogButton from "@/features/activity-log/components/ProjectLogButton";


// One project: its details, every subproject the viewer may see, and the line to send it to the admin.
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  // Set by Create project when the project was made but its subprojects file was refused.
  if (!isUuid(id)) notFound();
  // Read together: the database gives each person only what they may see, whether or not the project itself comes back.
  const [p, subs] = await Promise.all([projectById(id), projectSubprojects(id)]);
  if (!p) notFound();
  const closed = p.status === "closed";
  // Who might edit: the lists for Edit project are read along with the team, and used only if canEdit below says so.
  const mightEdit = me.role !== "member" && !closed && !p.close_requested_at;
  const [teamPpl, groupList, teamList] = await Promise.all([
    teamPeople([p.team_id]), mightEdit ? groupOptions() : [], mightEdit ? teamsForNewProject(me) : [],
  ]);
  // A senior or partner in the project's team can do what a team's manager could (reopen, mark not applicable).
  const inTeam = (teamPpl[p.team_id] ?? []).some((x) => x.id === me.id);
  const boss = (me.role === "senior" || me.role === "partner") && inTeam;
  const firm = me.role === "partner" || me.role === "admin";
  const done = subs.filter((s) => s.status === "closed").length;
  const allClosed = subs.length > 0 && done === subs.length;
  // Anyone in the project's team can send it to the admin to close (not the admin).
  const canSend = me.role !== "admin" && inTeam;
  // Edit project: whoever may create it (the admin, or a senior or partner in its team), while it is active.
  const canEdit = (me.role === "admin" || boss) && !closed && !p.close_requested_at;
  // Teams it can move to: every team for the admin, the senior's or partner's own teams.
  const [groups, teams] = canEdit ? [groupList, teamList] : [[], []];

  const st = projectState(p, countProgress(subs));
  const back = me.role === "admin" ? ["/projects", "Projects"] : me.role === "partner" ? ["/teams", "Teams"] : ["/teams", "My teams"];

  return (
    <>
      <Link href={back[0]} className="back">← {back[1]}</Link>
      <div className="head">
        <div>
          <div className="eyebrow"><span className="code">{projectNo(p)}</span>{p.client.name}</div>
          <h1>{p.name}</h1>
          {/* The status sits under the title (0023); members see "Active". */}
          <div className="pstat"><span className={`tag ${closed ? "d" : p.close_requested_at ? "p" : ""}`}>{closed ? "Closed" : p.close_requested_at ? "Waiting to close" : me.role === "member" ? "Active" : st.text}</span></div>
        </div>
        <span className="bar">
          <ProjectLogButton id={p.id} code={projectNo(p)} name={p.name} />
          {canEdit && <EditProject project={p} groups={groups} teams={teams} />}
          {firm && !closed && !p.close_requested_at && <Link className="btn o" href={`/projects/import?p=${p.code}`}>Import subprojects</Link>}
          {/* The subproject list puts its search and "+ Add subproject" here, on the project's title line (0021). */}
          <span id="sub-tools" className="btools" />
        </span>
      </div>
      {/* Admins and partners see the team here; a member or senior already sees it in the top bar (0023). */}
      <div className="pmeta">
        {firm && <span>Team <b>{p.team.name}</b></span>}
        {p.close_date && <span>Close date <b>{fdy(p.close_date)}</b></span>}
        {p.renewal_date && <span>Renewal <b>{fdy(p.renewal_date)}</b></span>}
        {(firm || boss) && p.fee != null && <span>Fee <b>{money(p.fee, p.fee_currency)}</b>{p.fee_basis ? `, ${p.fee_basis.toLowerCase()}` : ""}{p.fee_status ? ` (${p.fee_status.toLowerCase()})` : ""}</span>}
        {closed && p.close_ack_no && <span>Ack. no. <b>{p.close_ack_no}</b></span>}
      </div>
      {/* The note is for the team that has to fix it, not for the admin who wrote it. */}
      {me.role !== "admin" && p.close_note && !p.close_requested_at && !closed && <div className="closeln back2" style={{ margin: "0 0 14px" }}>Sent back by the admin: {p.close_note}</div>}
      <div className="card">
        <SubList subs={subs} me={me.id} peopleByTeam={teamPpl}
          viewOnly={closed} waiting={!!p.close_requested_at}
          bossOf={boss ? [p.team_id] : []} toolsIn="sub-tools" empty="No subprojects yet."
          addTo={!closed && !p.close_requested_at && (me.role === "admin" || inTeam) ? { projectId: p.id, people: teamPpl[p.team_id] ?? [] } : undefined} />
        {!closed && (canSend || (allClosed && firm)) && (
          <ProjectClose id={p.id} name={p.name} total={subs.length} done={done} waiting={!!p.close_requested_at} note={null} feeStatus={p.fee_status} ackNo={p.close_ack_no} canSend={canSend}
            reviewHref={me.role === "admin" ? "/close" : undefined} />
        )}
      </div>
    </>
  );
}
