import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";

export type GroupRow = { id: string; code: number; name: string; category: string; projects: { status: string }[] };

// Every client group with its projects' statuses (for the counts on the Groups page).
export async function listGroups(): Promise<GroupRow[]> {
  const db = await supabaseServer();
  return must<GroupRow[]>(db.from("client_groups").select("id, code, name, category, projects(status)").order("code"));
}

export async function groupById(id: string) {
  const db = await supabaseServer();
  return must<{ id: string; code: number; name: string; category: string } | null>(
    db.from("client_groups").select("id, code, name, category").eq("id", id).maybeSingle());
}

// For pickers (Create project, Import projects).
export async function groupOptions() {
  const db = await supabaseServer();
  return must<{ id: string; code: number; name: string }[]>(db.from("client_groups").select("id, code, name").order("name"));
}
