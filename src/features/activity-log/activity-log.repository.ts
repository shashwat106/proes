import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";
import { LOG_PAGE_LIMIT } from "@/config/business-rules";

export type LogEntry = {
  id: number; at: string; summary: string; project_id: string | null;
  actor: { full_name: string } | null; team: { name: string } | null;
  project: { code: number; code_suffix: string; name: string; client: { name: string } | null } | null;
};

// The latest changes the person may see (the database decides), newest first, optionally for one team.
export async function latestChanges(team?: string): Promise<LogEntry[]> {
  const db = await supabaseServer();
  let q = db.from("activity_log")
    .select("id, at, summary, project_id, actor:profiles!activity_log_actor_id_fkey(full_name), team:teams(name), project:projects(code, code_suffix, name, client:client_groups(name))")
    .order("at", { ascending: false }).order("id", { ascending: false }).limit(LOG_PAGE_LIMIT);
  if (team) q = q.eq("team_id", team);
  return must<LogEntry[]>(q);
}
