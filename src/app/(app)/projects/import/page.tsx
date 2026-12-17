import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { groupOptions } from "@/features/client-groups/group.repository";
import { teamOptions } from "@/features/teams/team.repository";
import { existingProjectNames, projectsTakingWork } from "@/features/projects/project.repository";
import SubprojectImportForm from "@/features/imports/components/SubprojectImportForm";
import ProjectImportForm from "@/features/imports/components/ProjectImportForm";

// One Import page for the admin and partners: projects (many for a group at once) or subprojects.
// ?what=projects|subprojects; ?g=<group> starts on that group; ?p=<project code> starts on subprojects for it;
// ?from=subprojects (the Subprojects page's Import button) starts on subprojects and goes back there.
export default async function ImportPage({ searchParams }: { searchParams: Promise<{ what?: string; g?: string; p?: string; from?: string }> }) {
  await requireMe(["admin", "partner"]);
  const sp = await searchParams;
  const what = sp.what === "subprojects" || (!sp.what && sp.p) ? "subprojects" : "projects";
  const q = (w: string) => {
    const u = new URLSearchParams({ what: w });
    if (sp.g) u.set("g", sp.g);
    if (sp.p) u.set("p", sp.p);
    if (sp.from === "subprojects") u.set("from", sp.from);
    return `/projects/import?${u}`;
  };

  let body: React.ReactNode;
  let back = sp.from === "subprojects" ? { href: "/teams", label: "Subprojects" } : { href: "/projects", label: "Projects" };
  if (what === "projects") {
    const [groups, teams, existing] = await Promise.all([groupOptions(), teamOptions(), existingProjectNames()]);
    const from = sp.g ? groups.find((g) => g.id === sp.g) : undefined;
    if (from) back = { href: `/groups/${from.id}`, label: from.name };
    body = (
      <ProjectImportForm groups={groups} teams={teams} initialGroup={from?.id}
        existing={existing}
        doneHref={from ? `/groups/${from.id}` : "/projects"} />
    );
  } else {
    const rows = await projectsTakingWork();
    const from = sp.p ? rows.find((r) => String(r.code) === sp.p) : undefined;
    if (from) back = { href: `/projects/${from.id}`, label: from.name };
    body = <SubprojectImportForm projects={rows.map((p) => ({ code: p.code, name: p.name, team: p.team.name, room: p.room }))} initial={sp.p} doneHref={back.href} />;
  }

  return (
    <div className="narrow">
      <Link href={back.href} className="back">← {back.label}</Link>
      <div className="head mb"><h1>Import</h1></div>
      <div className="wbar">
        <nav className="wtabs" aria-label="What to import">
          <Link href={q("projects")} className={what === "projects" ? "on" : ""} aria-current={what === "projects" ? "page" : undefined}>Projects</Link>
          <Link href={q("subprojects")} className={what === "subprojects" ? "on" : ""} aria-current={what === "subprojects" ? "page" : undefined}>Subprojects</Link>
        </nav>
      </div>
      {body}
    </div>
  );
}
