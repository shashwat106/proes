import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { groupOptions } from "@/features/client-groups/group.repository";
import { teamsForNewProject } from "@/features/teams/team.repository";
import ProjectForm from "@/features/projects/components/ProjectForm";

// Create project: admin and partners for any team, a manager for the teams they lead.
export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  const me = await requireMe(["admin", "partner", "manager"]);
  const [teams, groups] = await Promise.all([teamsForNewProject(me), groupOptions()]);
  const back = me.role === "manager" ? "/teams" : "/projects";
  return (
    <div className="narrow">
      <Link href={back} className="back">← {me.role === "manager" ? "My teams" : "Projects"}</Link>
      <div className="head mb"><h1>Create project</h1></div>
      <ProjectForm
        initialGroup={(await searchParams).g}
        groups={groups}
        teams={teams}
        canAddGroup={me.role !== "manager"}
        canImport={me.role !== "manager"}
      />
    </div>
  );
}
