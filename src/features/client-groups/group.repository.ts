import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { allRows } from "@/lib/database/paging";
import { must } from "@/lib/database/read";

export type GroupRow = { id: string; code: number; name: string; category: string; active: boolean; projects: { status: string }[] };
export type Group = { id: string; code: number; name: string; category: string; active: boolean; deactivated_at: string | null };

// Every client group with its projects' statuses (for the counts on the Groups page).
export async function listGroups(): Promise<GroupRow[]> {
  const db = await supabaseServer();
  return allRows<GroupRow>((a, b) => db.from("client_groups").select("id, code, name, category, active, projects(status)").order("code").range(a, b));
}

export async function groupById(id: string) {
  const db = await supabaseServer();
  return must<Group | null>(db.from("client_groups").select("id, code, name, category, active, deactivated_at").eq("id", id).maybeSingle());
}

// Every group's name and number, active or not (Import groups warns about repeats). Read in pages: the database
// gives at most 1,000 rows at a time.
export async function groupNames() {
  const db = await supabaseServer();
  return allRows<{ code: number; name: string }>((a, b) => db.from("client_groups").select("code, name").order("code").range(a, b));
}

// For pickers (Create project, Import projects, Edit project): active groups only. A deactivated group takes no new projects.
export async function groupOptions() {
  const db = await supabaseServer();
  return allRows<{ id: string; code: number; name: string }>((a, b) =>
    db.from("client_groups").select("id, code, name").eq("active", true).order("name").order("id").range(a, b));
}
