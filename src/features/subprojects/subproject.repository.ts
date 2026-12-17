import "server-only";
import { supabaseServer } from "@/lib/database/server";
import type { Person, Sub } from "@/types";
import { allRows, inBatches } from "@/lib/database/paging";
import { must } from "@/lib/database/read";
import { UNFINISHED_STATUSES } from "@/config/statuses";

// How every list reads a subproject (the Sub type in @/types matches it).
export const SUB_SELECT =
  "id, code, name, category, due, status, approval, ack_no, date_filed, is_billing," +
  " doer:profiles!subprojects_doer_id_fkey(id, full_name)," +
  " reviewer:profiles!subprojects_reviewer_id_fkey(id, full_name)," +
  " project:projects!inner(id, code, name, team_id, client:client_groups(name))";

// People who can be given work: anyone with a level except admins, with access on, not leaving or left.
export async function assignablePeople(): Promise<Person[]> {
  const db = await supabaseServer();
  const { data, error } = await db.from("profiles").select("id, full_name").in("role", ["partner", "manager", "member"])
    .eq("active", true).is("left_at", null).order("full_name");
  if (error) throw new Error(error.message);
  return (data ?? []) as Person[];
}

// People who can be picked per team (its members and manager). Team members may only give work
// inside the project's own team; the database enforces this, these lists just match it.
export async function teamPeople(teamIds: string[]): Promise<Record<string, Person[]>> {
  if (!teamIds.length) return {};
  const db = await supabaseServer();
  const { data, error } = await db.rpc("team_people", { _teams: teamIds });
  if (error) throw new Error(error.message);
  const out: Record<string, Person[]> = {};
  for (const r of (data ?? []) as { team_id: string; id: string; full_name: string }[]) {
    (out[r.team_id] ??= []).push({ id: r.id, full_name: r.full_name });
  }
  return out;
}


// A project's subprojects, in their order.
export async function projectSubprojects(projectId: string): Promise<Sub[]> {
  const db = await supabaseServer();
  return allRows<Sub>((a, b) => db.from("subprojects").select(SUB_SELECT).eq("project_id", projectId)
    .neq("approval", "rejected").order("seq").order("id").range(a, b));
}

// Projects of the teams on screen, and the subprojects of those in the current view (Open: active projects;
// Closed: projects closed in the last year). The history of closed projects is not read for the Open view.
export type TeamProject = {
  id: string; code: number; name: string; status: string; team_id: string; close_requested_at: string | null;
  close_note: string | null; closed_at: string | null; close_date: string | null; client: { name: string };
};
export async function teamWork(teamIds: string[], view: "active" | "closed") {
  const db = await supabaseServer();
  const [projects, subs] = await Promise.all([
    allRows<TeamProject>((a, b) => db.from("projects")
      .select("id, code, name, status, team_id, close_requested_at, close_note, closed_at, close_date, client:client_groups(name)")
      .in("team_id", teamIds).in("status", ["active", "closed"]).order("code").order("id").range(a, b)),
    allRows<Sub>((a, b) => db.from("subprojects").select(SUB_SELECT).in("project.team_id", teamIds).eq("project.status", view)
      .neq("approval", "rejected").order("due").order("id").range(a, b)),
  ]);
  return { projects, subs };
}

// My work: where I am doer or reviewer. Closed work only when asked for (it grows without end).
export async function myWork(userId: string, withClosed: boolean): Promise<Sub[]> {
  const db = await supabaseServer();
  return allRows<Sub>((a, b) => {
    const q = db.from("subprojects").select(SUB_SELECT)
      .or(`doer_id.eq.${userId},reviewer_id.eq.${userId}`).eq("approval", "approved");
    return (withClosed ? q : q.in("status", UNFINISHED_STATUSES)).order("due").order("id").range(a, b);
  });
}

// For work the reviewer sent back: their comment ("Meera: fix the totals"), until it is submitted again.
export async function sendBackNotes(inProgressIds: string[]): Promise<Map<string, string>> {
  const notes = new Map<string, string>();
  if (!inProgressIds.length) return notes;
  const db = await supabaseServer();
  type Act = { subproject_id: string | null; action: string };
  type Cm = { subproject_id: string; body: string; author: { full_name: string } | null };
  const parts = await Promise.all(inBatches(inProgressIds).map((ids) => Promise.all([
    must<Act[]>(db.from("activity_log").select("subproject_id, action").in("subproject_id", ids)
      .in("action", ["subproject.send_back", "subproject.submit", "subproject.reopen"]).order("at", { ascending: false })),
    must<Cm[]>(db.from("comments").select("subproject_id, body, author:profiles!comments_author_id_fkey(full_name)")
      .in("subproject_id", ids).order("created_at", { ascending: false })),
  ])));
  const lastAct = new Map<string, string>();
  for (const a of parts.flatMap(([x]) => x)) if (a.subproject_id && !lastAct.has(a.subproject_id)) lastAct.set(a.subproject_id, a.action);
  for (const c of parts.flatMap(([, y]) => y)) {
    if (lastAct.get(c.subproject_id) === "subproject.send_back" && !notes.has(c.subproject_id)) {
      notes.set(c.subproject_id, `${(c.author?.full_name ?? "").split(" ")[0]}: ${c.body}`);
    }
  }
  return notes;
}
