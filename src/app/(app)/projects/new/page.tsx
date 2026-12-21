import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { groupOptions } from "@/features/client-groups/group.repository";
import { teamsForNewProject } from "@/features/teams/team.repository";
import ProjectForm from "@/features/projects/components/ProjectForm";

// Create project: the admin for any team; a senior or partner for the teams they are in.
export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  const me = await requireMe(["admin", "partner", "senior"]);
  const [teams, groups] = await Promise.all([teamsForNewProject(me), groupOptions()]);
  const back = me.role === "senior" ? "/teams" : "/projects";
  return (
    <div className="narrow">
      <Link href={back} className="back">← {me.role === "senior" ? "My teams" : "Projects"}</Link>
      <div className="head mb"><h1>Create project</h1></div>
      <ProjectForm
        initialGroup={(await searchParams).g}
        groups={groups}
        teams={teams}
        canAddGroup={me.role !== "senior"}
        canImport={me.role !== "senior"}
      />
    </div>
  );
}
