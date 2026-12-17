import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/validation/ids";
import { requireMe } from "@/lib/authentication/session";
import { groupNo, inr } from "@/lib/utils/labels";
import ProjectTable from "@/features/projects/components/ProjectTable";
import { groupById } from "@/features/client-groups/group.repository";
import { groupProjects } from "@/features/projects/project.repository";

// One client group and all its projects, newest first. Same list as the Projects page.
export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMe(["admin", "partner"]);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [g, projects] = await Promise.all([groupById(id), groupProjects(id)]);
  if (!g) notFound();
  const active = projects.filter((p) => p.status === "active");
  const fees = active.reduce((n, p) => n + (p.fee ?? 0), 0);

  return (
    <>
      <Link href="/groups" className="back">← Groups</Link>
      <div className="head">
        <div>
          <div className="eyebrow"><span className="code">{groupNo(g.code)}</span>{g.category}</div>
          <h1>{g.name}</h1>
        </div>
        <div className="bar">
          <Link className="btn o" href={`/projects/import?what=projects&g=${g.id}`}>Import projects</Link>
          <Link className="btn" href={`/projects/new?g=${g.id}`}>+ Create project</Link>
        </div>
      </div>
      <div className="pmeta">
        <span><b>{active.length}</b> active</span>
        <span><b>{projects.length - active.length}</b> closed</span>
        {fees > 0 && <span>Active fees <b>{inr(fees)}</b></span>}
      </div>
      <div className="card">
        {projects.length === 0
          ? <div className="empty">No projects for this group yet.</div>
          : <ProjectTable list={projects} showClient={false} showRenewal bar />}
      </div>
    </>
  );
}
