import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/validation/ids";
import { requireMe } from "@/lib/authentication/session";
import { groupNo, money } from "@/lib/utils/labels";
import ProjectTable from "@/features/projects/components/ProjectTable";
import { groupById } from "@/features/client-groups/group.repository";
import { groupProjects } from "@/features/projects/project.repository";
import GroupActions from "@/features/client-groups/components/GroupActions";
import { isCurrentCategory } from "@/config/statuses";

// One client group and all its projects, newest first. Same list as the Projects page.
// Edit group and Deactivate / Reactivate (review P1-05); a deactivated group offers no Create or Import.
// A senior looks at active groups only and changes nothing. Everyone but the admin sees their own teams' projects.
export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe(["admin", "partner", "senior"]);
  const manages = me.role !== "senior";
  const canCreate = me.role === "admin";
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [g, projects] = await Promise.all([groupById(id), groupProjects(id)]);
  if (!g || (!manages && !g.active)) notFound();
  const active = projects.filter((p) => p.status === "active");
  // Rupees and dollars are never added together.
  const fees = (["INR", "USD"] as const).map((c) => [c, active.reduce((n, p) => n + (p.fee_currency === c ? p.fee ?? 0 : 0), 0)] as const).filter(([, sum]) => sum > 0);

  return (
    <>
      <Link href="/groups" className="back">← Groups</Link>
      <div className="head">
        <div>
          <div className="eyebrow"><span className="code">{groupNo(g.code)}</span>{isCurrentCategory(g.category) ? g.category : `${g.category} (old category)`}</div>
          <h1>{g.name} {!g.active && <span className="tag n" style={{ verticalAlign: "middle" }}>Inactive</span>}</h1>
        </div>
        <div className="bar">
          {manages && <GroupActions group={{ id: g.id, code: groupNo(g.code), name: g.name, category: g.category, active: g.active }} activeProjects={active.length} />}
          {canCreate && g.active && <Link className="btn o" href={`/projects/import?what=projects&g=${g.id}`}>Import projects</Link>}
          {canCreate && g.active && <Link className="btn" href={`/projects/new?g=${g.id}`}>+ Create project</Link>}
        </div>
      </div>
      <div className="pmeta">
        <span><b>{active.length}</b> active</span>
        <span><b>{projects.length - active.length}</b> closed</span>
        {fees.length > 0 && <span>Active fees <b>{fees.map(([c, sum]) => money(sum, c)).join(" + ")}</b></span>}
      </div>
      <div className="card">
        {projects.length === 0
          ? <div className="empty">{me.role === "admin" ? "No projects for this group yet." : "You have no projects for this group."}</div>
          : <ProjectTable list={projects} showClient={false} showRenewal bar />}
      </div>
    </>
  );
}
