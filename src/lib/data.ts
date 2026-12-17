import type { Category, Status } from "./labels";
import { supabaseServer } from "./supabase/server";

// The database hands back at most 1000 rows per request (Supabase's API limit). Lists that can grow past
// that (projects, subprojects, open work) are read page by page through this, so nothing is silently cut.
// page(from, to) must build a fresh query with .range(from, to) and a stable order (end with .order("id")).
// A failed read throws, rather than showing an empty or partial list as if it were complete.
const PAGE = 1000;
type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
export async function allRows<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export type Person = { id: string; full_name: string };
export type Sub = {
  id: string;
  code: string;
  name: string;
  category: Category;
  due: string;
  status: Status;
  approval: "pending" | "approved" | "rejected";
  ack_no: string | null;
  date_filed: string | null;
  // Empty until someone in the team picks (Billing and archive, Excel imports).
  doer: Person | null;
  reviewer: Person | null;
  is_billing: boolean;
  project: { id: string; code: number; name: string; team_id: string; client: { name: string } };
};

export const SUB_SELECT =
  "id, code, name, category, due, status, approval, ack_no, date_filed, is_billing," +
  " doer:profiles!subprojects_doer_id_fkey(id, full_name)," +
  " reviewer:profiles!subprojects_reviewer_id_fkey(id, full_name)," +
  " project:projects!inner(id, code, name, team_id, client:client_groups(name))";

// People who can be given work (anyone with a level except admins).
export async function assignablePeople(): Promise<Person[]> {
  const db = await supabaseServer();
  const { data } = await db.from("profiles").select("id, full_name").in("role", ["partner", "manager", "member"]).eq("active", true).is("left_at", null).order("full_name");
  return (data ?? []) as Person[];
}

// People who can be picked per team (its members and manager). Team members may only give work
// inside the project's own team; the database enforces this, these lists just match it.
export async function teamPeople(teamIds: string[]): Promise<Record<string, Person[]>> {
  if (!teamIds.length) return {};
  const db = await supabaseServer();
  const { data } = await db.rpc("team_people", { _teams: teamIds });
  const out: Record<string, Person[]> = {};
  for (const r of (data ?? []) as { team_id: string; id: string; full_name: string }[]) {
    (out[r.team_id] ??= []).push({ id: r.id, full_name: r.full_name });
  }
  return out;
}
