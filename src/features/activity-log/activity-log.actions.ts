"use server";
import { supabaseServer } from "@/lib/database/server";
import { isUuid } from "@/lib/validation/ids";
import { LOG_PAGE_LIMIT } from "@/config/business-rules";

// The Activity log buttons (review P1-19). The database's row rules decide what each person may read,
// exactly as on the Activity log page; these only narrow it to one project or one subproject.
export type LogLine = { id: number; at: string; who: string; summary: string };

type Raw = { id: number; at: string; summary: string; actor: { full_name: string } | null };
const FIELDS = "id, at, summary, actor:profiles!activity_log_actor_id_fkey(full_name)";
const lines = (rows: Raw[] | null): LogLine[] =>
  (rows ?? []).map((r) => ({ id: r.id, at: r.at, who: r.actor?.full_name ?? "System", summary: r.summary }));

// Project log: changes to the project itself (name, dates, fee, team, status). Subproject log: its subprojects'
// doer, reviewer, status, comments and files. Newest first, the latest LOG_PAGE_LIMIT of each.
export async function projectLog(project: string): Promise<{ project: LogLine[]; subs: LogLine[]; more: boolean }> {
  if (!isUuid(project)) return { project: [], subs: [], more: false };
  const db = await supabaseServer();
  const base = () => db.from("activity_log").select(FIELDS).eq("project_id", project)
    .order("at", { ascending: false }).order("id", { ascending: false }).limit(LOG_PAGE_LIMIT);
  const [p, s] = await Promise.all([base().is("subproject_id", null), base().not("subproject_id", "is", null)]);
  if (p.error || s.error) throw new Error("The log could not be read.");
  const a = lines(p.data as unknown as Raw[]), b = lines(s.data as unknown as Raw[]);
  return { project: a, subs: b, more: a.length === LOG_PAGE_LIMIT || b.length === LOG_PAGE_LIMIT };
}

// One subproject's own log, for the button in its window.
export async function subprojectLog(sub: string): Promise<LogLine[]> {
  if (!isUuid(sub)) return [];
  const db = await supabaseServer();
  const { data, error } = await db.from("activity_log").select(FIELDS).eq("subproject_id", sub)
    .order("at", { ascending: false }).order("id", { ascending: false }).limit(LOG_PAGE_LIMIT);
  if (error) throw new Error("The log could not be read.");
  return lines(data as unknown as Raw[]);
}
