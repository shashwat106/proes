import type { Category, Status } from "./labels";
import { supabaseServer } from "./supabase/server";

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
  const { data } = await db.from("profiles").select("id, full_name").in("role", ["partner", "manager", "member"]).eq("active", true).order("full_name");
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
