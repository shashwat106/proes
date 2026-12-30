import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";
import { LOG_PAGE_LIMIT } from "@/config/business-rules";

export type LogEntry = {
  id: number; at: string; summary: string; project_id: string | null;
  actor: { full_name: string } | null; team: { name: string } | null;
  project: { code: number; name: string; client: { name: string } | null } | null;
};

// Where each of these changes was made from, by change id. Admin only: the database refuses anyone else.
export async function changeIps(ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const db = await supabaseServer();
  const rows = await must<{ id: number; ip: string | null }[]>(db.rpc("change_ips", { _ids: ids }));
  return new Map(rows.flatMap((r) => (r.ip ? [[r.id, r.ip] as const] : [])));
}

// The latest changes the person may see (the database decides), newest first, optionally for one team.
export async function latestChanges(team?: string): Promise<LogEntry[]> {
  const db = await supabaseServer();
  let q = db.from("activity_log")
    .select("id, at, summary, project_id, actor:profiles!activity_log_actor_id_fkey(full_name), team:teams(name), project:projects(code, name, client:client_groups(name))")
    .order("at", { ascending: false }).order("id", { ascending: false }).limit(LOG_PAGE_LIMIT);
  if (team) q = q.eq("team_id", team);
  return must<LogEntry[]>(q);
}
