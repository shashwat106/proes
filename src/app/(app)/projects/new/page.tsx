import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { groupOptions } from "@/features/client-groups/group.repository";
import { teamOptions } from "@/features/teams/team.repository";
import { teamPeople } from "@/features/subprojects/subproject.repository";
import ProjectForm from "@/features/projects/components/ProjectForm";

// Create project: the admin only, for any team (2026-12-30).
export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  await requireMe(["admin"]);
  const [teams, groups] = await Promise.all([teamOptions(), groupOptions()]);
  const people = await teamPeople(teams.map((t) => t.id));
  return (
    <div className="narrow">
      <Link href="/projects" className="back">← Projects</Link>
      <div className="head mb"><h1>Create project</h1></div>
      <ProjectForm
        initialGroup={(await searchParams).g}
        groups={groups}
        teams={teams}
        people={people}
      />
    </div>
  );
}
