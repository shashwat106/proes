import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { groupNo, inr } from "@/lib/labels";
import ProjectTable, { type ProjectRow } from "@/components/ProjectTable";

// One client group and all its projects, newest first. Same list as the Projects page.
export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMe(["admin", "partner"]);
  const { id } = await params;
  const db = await supabaseServer();
  const [{ data: g }, { data }] = await Promise.all([
    db.from("client_groups").select("id, code, name, category").eq("id", id).maybeSingle(),
    db.from("projects").select("id, code, name, status, close_date, renewal_date, fee, close_requested_at, team:teams(name), subs:subprojects(status, approval)")
      .eq("client_group_id", id).in("status", ["active", "closed"]).order("code", { ascending: false }),
  ]);
  if (!g) notFound();
  const projects = (data ?? []) as unknown as ProjectRow[];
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
