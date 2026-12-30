import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import ListSearch from "@/components/shared/ListSearch";
import ProjectTable from "@/features/projects/components/ProjectTable";
import { projectPage, type ProjectTab } from "@/features/projects/project.repository";
import ExportProjects from "@/features/exports/components/ExportProjects";
import Pager from "@/components/shared/Pager";
import { LIST_PAGE_SIZE } from "@/config/business-rules";

const TABS: Record<string, { label: string; empty: string }> = {
  active: { label: "Active", empty: "No active projects." },
  waiting: { label: "Waiting to close", empty: "Nothing is waiting to close." },
  closed: { label: "Closed", empty: "No projects closed in the last year." },
  archive: { label: "Archive", empty: "Nothing archived yet. Projects move here a year after they close." },
};

// All projects, for the admin and partners. Built like My work: the title and actions, then one lean bar
// with underline tabs and count badges. Search finds projects by name, code or client, across the tabs' counts.
export default async function Projects({ searchParams }: { searchParams: Promise<{ show?: string; q?: string; p?: string }> }) {
  const me = await requireMe(["admin", "partner"]);
  const sp = await searchParams;
  const show = (sp.show && sp.show in TABS ? sp.show : "active") as ProjectTab;
  const term = (sp.q ?? "").trim();
  // The database filters, counts and pages: closed for more than a year is Archive, which only the admin and partners see.
  const { counts, total, page, rows: shown } = await projectPage(show, term, sp.p, LIST_PAGE_SIZE);
  const count = (t: string) => counts[t as ProjectTab];
  // A tab's address; a page number only when asked (changing tab or search starts again at page 1).
  const href = (k: string, n = 1) => {
    const q = new URLSearchParams();
    if (k !== "active") q.set("show", k);
    if (sp.q) q.set("q", sp.q);
    if (n > 1) q.set("p", String(n));
    const s = q.toString();
    return s ? `/projects?${s}` : "/projects";
  };

  return (
    <>
      <div className="head mb">
        <h1 className="sr">Projects</h1>
        {/* Every page: actions on the left; pickers, then the search, on the right (the search always last, same width). */}
        <div className="bar tl">
          {me.role === "admin" && <Link className="btn" href="/projects/new">+ Create project</Link>}
          <span className="split" role="group" aria-label="Excel">
            <Link className="btn o" href="/projects/import">Import</Link>
            <ExportProjects />
          </span>
        </div>
        <div className="bar tr">
          <ListSearch />
        </div>
      </div>
      <div className="wbar">
        <nav className="wtabs" aria-label="Show projects">
          {Object.entries(TABS).map(([k, { label }]) => (
            <Link key={k} href={href(k)} className={show === k ? "on" : ""} aria-current={show === k ? "page" : undefined}>
              {label} <span className="bd">{count(k)}</span>
            </Link>
          ))}
        </nav>
      </div>
      <div className="card">
        {total === 0
          ? <div className="empty">{term ? `Nothing in ${TABS[show].label} matches "${sp.q}".` : TABS[show].empty}</div>
          : <><ProjectTable list={shown} /><Pager page={page} size={LIST_PAGE_SIZE} total={total} href={(n) => href(show, n)} /></>}
      </div>
    </>
  );
}
