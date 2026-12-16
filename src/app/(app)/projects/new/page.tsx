import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import ProjectForm from "@/components/ProjectForm";

// Create project: admin and partners for any team, a manager for the teams they lead.
export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  const me = await requireMe(["admin", "partner", "manager"]);
  const db = await supabaseServer();
  let tq = db.from("teams").select("id, name, manager:profiles!teams_manager_id_fkey(full_name)").order("name");
  if (me.role === "manager") tq = tq.eq("manager_id", me.id);
  const [{ data: teams }, { data: groups }] = await Promise.all([
    tq,
    db.from("client_groups").select("id, code, name").order("name"),
  ]);
  const back = me.role === "manager" ? "/teams" : "/projects";
  return (
    <div className="narrow">
      <Link href={back} className="back">← {me.role === "manager" ? "My teams" : "Projects"}</Link>
      <div className="head mb"><h1>Create project</h1></div>
      <ProjectForm
        initialGroup={(await searchParams).g}
        groups={groups ?? []}
        teams={((teams ?? []) as unknown as { id: string; name: string; manager: { full_name: string } }[]).map((t) => ({ id: t.id, name: t.name, manager: t.manager.full_name }))}
        canAddGroup={me.role !== "manager"}
        canImport={me.role !== "manager"}
      />
    </div>
  );
}
