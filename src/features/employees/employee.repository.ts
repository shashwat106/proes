import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";
import { allRows } from "@/lib/database/paging";
import type { M, P, T } from "./employee.model";

// Everything People & teams shows: people, teams, memberships, and each person's open work (to warn before
// someone is moved to Left).
export async function peopleAndTeams() {
  const db = await supabaseServer();
  const [people, teams, members, open] = await Promise.all([
    allRows<P>((a, b) => db.from("profiles").select("id, email, full_name, role, active, left_at, last_day").order("full_name").order("id").range(a, b)),
    must<T[]>(db.from("teams").select("id, name, manager_id").order("name")),
    allRows<M>((a, b) => db.from("team_members").select("team_id, user_id").order("team_id").order("user_id").range(a, b)),
    allRows<{ doer_id: string | null; reviewer_id: string | null }>((a, b) =>
      db.from("subprojects").select("doer_id, reviewer_id").neq("status", "closed").order("id").range(a, b)),
  ]);
  const openWork: Record<string, number> = {};
  for (const s of open) for (const id of new Set([s.doer_id, s.reviewer_id])) if (id) openWork[id] = (openWork[id] ?? 0) + 1;
  return { people, teams, members, openWork };
}
