import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { allRows } from "@/lib/data";
import ProjectSearch from "@/components/ProjectSearch";
import ProjectTable, { type ProjectRow } from "@/components/ProjectTable";
import ExportProjects from "@/components/ExportProjects";
import { isArchived } from "@/lib/labels";

const TABS: Record<string, { label: string; empty: string }> = {
  active: { label: "Active", empty: "No active projects." },
  waiting: { label: "Waiting to close", empty: "Nothing is waiting to close." },
  closed: { label: "Closed", empty: "No projects closed in the last year." },
  archive: { label: "Archive", empty: "Nothing archived yet. Projects move here a year after they close." },
};

// All projects, for the admin and partners. Built like My work: the title and actions, then one lean bar
// with underline tabs and count badges. Search finds projects by name, code or client, across the tabs' counts.
export default async function Projects({ searchParams }: { searchParams: Promise<{ show?: string; q?: string }> }) {
  await requireMe(["admin", "partner"]);
  const sp = await searchParams;
  const show = sp.show && sp.show in TABS ? sp.show : "active";
  const db = await supabaseServer();
  const data = await allRows((a, b) => db.from("projects")
    .select("id, code, name, status, close_date, fee, close_requested_at, closed_at, client:client_groups(name), team:teams(name), subs:subprojects(status, approval)")
    .in("status", ["active", "closed"]).order("code", { ascending: false }).order("id").range(a, b));
  const term = (sp.q ?? "").trim().toLowerCase();
  const all = ((data ?? []) as unknown as ProjectRow[])
    .filter((p) => !term || `${p.name} ${p.code} ${p.client?.name ?? ""}`.toLowerCase().includes(term));
  // Closed for more than a year: Archive, which only the admin and partners can see.
  const tabOf = (p: ProjectRow) => (isArchived(p) ? "archive" : p.status === "closed" ? "closed" : p.close_requested_at ? "waiting" : "active");
  const list = all.filter((p) => tabOf(p) === show);
  const count = (t: string) => all.filter((p) => tabOf(p) === t).length;
  const href = (k: string) => {
    const q = new URLSearchParams();
    if (k !== "active") q.set("show", k);
    if (sp.q) q.set("q", sp.q);
    const s = q.toString();
    return s ? `/projects?${s}` : "/projects";
  };

  return (
    <>
      <div className="head mb">
        <h1 className="sr">Projects</h1>
        {/* Every page: actions on the left; pickers, then the search, on the right (the search always last, same width). */}
        <div className="bar tl">
          <Link className="btn" href="/projects/new">+ Create project</Link>
          <span className="split" role="group" aria-label="Excel">
            <Link className="btn o" href="/projects/import">Import</Link>
            <ExportProjects />
          </span>
        </div>
        <div className="bar tr">
          <ProjectSearch />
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
        {list.length === 0
          ? <div className="empty">{term ? `Nothing in ${TABS[show].label} matches "${sp.q}".` : TABS[show].empty}</div>
          : <ProjectTable list={list} />}
      </div>
    </>
  );
}
