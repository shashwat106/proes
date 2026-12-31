import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";
import { allRows } from "@/lib/database/paging";
import { isUuid } from "@/lib/validation/ids";
import { firmDate, NO_PROGRESS, projectNo, type Progress } from "@/lib/utils/labels";
import { pageAsked, pageFrom } from "@/lib/utils/page-number";
import type { ProjectDetail, ProjectRow } from "./project.types";
import type { Waiting } from "./components/CloseReview";

const ROW = "id, code, code_suffix, name, status, close_date, renewal_date, fee, fee_currency, close_requested_at, closed_at, client:client_groups(name), team:teams(name), progress:project_progress(live, closed)";

// The database counts progress (project_progress); an embedded view comes back as a list of at most one row.
type RawRow = Omit<ProjectRow, "progress"> & { progress: Progress[] };
const withProgress = (rows: RawRow[]): ProjectRow[] => rows.map((r) => ({ ...r, progress: r.progress[0] ?? NO_PROGRESS }));

export const PROJECT_TABS = ["active", "waiting", "closed", "archive"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

// The Projects page: one tab, one search and one page, newest first, with each tab's count. The database does the
// filtering, counting and paging (project_list), so the page reads 100 rows however many projects the firm has.
export async function projectPage(tab: ProjectTab, term: string, rawPage: string | undefined, size: number) {
  const db = await supabaseServer();
  // Search text is matched as typed: % and _ are not wildcards.
  const like = term ? `%${term.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%` : "";
  const scoped = <Q extends { ilike: (c: string, v: string) => Q }>(q: Q) => (like ? q.ilike("search", like) : q);
  const read = (n: number) => must<Omit<RawRow, "progress">[]>(scoped(db.from("project_list")
    .select("id, code, code_suffix, name, status, close_date, renewal_date, fee, fee_currency, close_requested_at, closed_at, client:client_groups(name), team:teams(name)")
    .eq("tab", tab)).order("code", { ascending: false }).range((n - 1) * size, n * size - 1));
  // The page asked for is read along with the counts, and again only when it is past the last one.
  const asked = pageAsked(rawPage);
  const [first, ...counted] = await Promise.all([read(asked), ...PROJECT_TABS.map(async (t) => {
    const { count, error } = await scoped(db.from("project_list").select("id", { count: "exact", head: true }).eq("tab", t));
    if (error) throw new Error(error.message);
    return [t, count ?? 0] as const;
  })]);
  const counts = Object.fromEntries(counted) as Record<ProjectTab, number>;
  const total = counts[tab];
  const at = pageFrom(rawPage, total, size);
  const rows = at === asked ? first : await read(at);
  const progress = rows.length
    ? await must<(Progress & { project_id: string })[]>(db.from("project_progress").select("project_id, live, closed").in("project_id", rows.map((r) => r.id)))
    : [];
  const byId = new Map(progress.map((p) => [p.project_id, { live: p.live, closed: p.closed }]));
  return { counts, total, page: at, rows: rows.map((r) => ({ ...r, progress: byId.get(r.id) ?? NO_PROGRESS })) as ProjectRow[] };
}

// A client group's projects, newest first.
export async function groupProjects(groupId: string): Promise<ProjectRow[]> {
  if (!isUuid(groupId)) return [];
  const db = await supabaseServer();
  return withProgress(await allRows<RawRow>((a, b) => db.from("projects").select(ROW).eq("client_group_id", groupId)
    .in("status", ["active", "closed"]).order("code", { ascending: false }).order("id").range(a, b)));
}

// One project, or null when it doesn't exist or the person may not see it.
export async function projectById(id: string): Promise<ProjectDetail | null> {
  if (!isUuid(id)) return null;
  const db = await supabaseServer();
  return must<ProjectDetail | null>(db.from("projects")
    .select("id, code, code_suffix, name, status, team_id, client_group_id, close_date, renewal_date, fee, fee_currency, fee_basis, fee_status, close_requested_at, close_note, close_ack_no, client:client_groups(name), team:teams(name)")
    .eq("id", id).maybeSingle());
}

// Projects sent to the admin to close, oldest request first.
export async function waitingToClose(): Promise<Waiting[]> {
  const db = await supabaseServer();
  type Row = Omit<Waiting, "group" | "team" | "sentBy" | "sentAt" | "subs"> & {
    close_requested_at: string; client: { name: string }; team: { name: string }; by: { full_name: string } | null; progress: Progress[];
  };
  const rows = await allRows<Row>((a, b) => db.from("projects")
    .select("id, code, name, close_date, renewal_date, fee, fee_currency, fee_basis, fee_status, close_ack_no, close_requested_at, client:client_groups(name), team:teams(name), by:profiles!projects_close_requested_by_fkey(full_name), progress:project_progress(live)")
    .eq("status", "active").not("close_requested_at", "is", null).order("close_requested_at").order("id").range(a, b));
  return rows.map((p) => ({
    id: p.id, code: p.code, name: p.name, close_date: p.close_date, renewal_date: p.renewal_date, fee: p.fee, fee_currency: p.fee_currency, fee_basis: p.fee_basis, fee_status: p.fee_status, close_ack_no: p.close_ack_no,
    group: p.client.name, team: p.team.name, sentBy: p.by?.full_name ?? "", sentAt: firmDate(p.close_requested_at),
    subs: p.progress[0]?.live ?? 0,
  }));
}

// Names already used in each group, and the project numbers in use (Import projects warns about repeats).
export async function existingProjectNames() {
  const db = await supabaseServer();
  const rows = await allRows<{ client_group_id: string; name: string; code: number; code_suffix: string }>((a, b) =>
    db.from("projects").select("client_group_id, name, code, code_suffix").in("status", ["active", "closed"]).order("id").range(a, b));
  return rows.map((e) => ({ group: e.client_group_id, name: e.name, code: projectNo(e) }));
}

// Projects that can take new subprojects (active, not waiting to close), for Import subprojects.
export async function projectsTakingWork() {
  const db = await supabaseServer();
  return allRows<{ id: string; code: number; name: string; team_id: string; team: { name: string } }>((a, b) => db.from("projects")
    .select("id, code, name, team_id, team:teams(name)").eq("status", "active").is("close_requested_at", null)
    .order("code").order("id").range(a, b));
}
