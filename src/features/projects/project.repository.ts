import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";
import { allRows, allRowsAtOnce } from "@/lib/database/paging";
import { isUuid } from "@/lib/validation/ids";
import { firmDate, NO_PROGRESS, type Progress } from "@/lib/utils/labels";
import type { ProjectDetail, ProjectRow } from "./project.types";
import type { Waiting } from "./components/CloseReview";

const ROW = "id, code, name, status, close_date, renewal_date, fee, close_requested_at, closed_at, client:client_groups(name), team:teams(name), progress:project_progress(live, closed)";

// The database counts progress (project_progress); an embedded view comes back as a list of at most one row.
type RawRow = Omit<ProjectRow, "progress"> & { progress: Progress[] };
const withProgress = (rows: RawRow[]): ProjectRow[] => rows.map((r) => ({ ...r, progress: r.progress[0] ?? NO_PROGRESS }));

// Every active and closed project the person may see (the database decides), newest first.
export async function listProjects(): Promise<ProjectRow[]> {
  const db = await supabaseServer();
  return withProgress(await allRowsAtOnce<RawRow>((a, b, count) => db.from("projects").select(ROW, count ? { count: "exact" } : undefined)
    .in("status", ["active", "closed"]).order("code", { ascending: false }).order("id").range(a, b)));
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
    .select("id, code, name, status, team_id, close_date, renewal_date, fee, fee_basis, fee_status, close_requested_at, close_note, client:client_groups(name), team:teams(name, manager_id)")
    .eq("id", id).maybeSingle());
}

// Projects sent to the admin to close, oldest request first.
export async function waitingToClose(): Promise<Waiting[]> {
  const db = await supabaseServer();
  type Row = Omit<Waiting, "group" | "team" | "sentBy" | "sentAt" | "subs"> & {
    close_requested_at: string; client: { name: string }; team: { name: string }; by: { full_name: string } | null; progress: Progress[];
  };
  const rows = await allRows<Row>((a, b) => db.from("projects")
    .select("id, code, name, close_date, renewal_date, fee, fee_basis, close_requested_at, client:client_groups(name), team:teams(name), by:profiles!projects_close_requested_by_fkey(full_name), progress:project_progress(live)")
    .eq("status", "active").not("close_requested_at", "is", null).order("close_requested_at").order("id").range(a, b));
  return rows.map((p) => ({
    id: p.id, code: p.code, name: p.name, close_date: p.close_date, renewal_date: p.renewal_date, fee: p.fee, fee_basis: p.fee_basis,
    group: p.client.name, team: p.team.name, sentBy: p.by?.full_name ?? "", sentAt: firmDate(p.close_requested_at),
    subs: p.progress[0]?.live ?? 0,
  }));
}

// Names already used in each group (Import projects warns about repeats).
export async function existingProjectNames() {
  const db = await supabaseServer();
  const rows = await allRows<{ client_group_id: string; name: string }>((a, b) =>
    db.from("projects").select("client_group_id, name").in("status", ["active", "closed"]).order("id").range(a, b));
  return rows.map((e) => ({ group: e.client_group_id, name: e.name }));
}

// Projects that can take new subprojects (active, not waiting to close), for Import subprojects.
export async function projectsTakingWork() {
  const db = await supabaseServer();
  return allRows<{ id: string; code: number; name: string; team: { name: string } }>((a, b) => db.from("projects")
    .select("id, code, name, team:teams(name)").eq("status", "active").is("close_requested_at", null)
    .order("code").order("id").range(a, b));
}
