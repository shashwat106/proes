import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";
import type { Me, Role } from "@/types";

export type TeamRow = { id: string; name: string };

// The teams a person works in: the admin sees every team; everyone else the teams they are in
// (partners too, since 2026-12-21). The database allows the same reads.
export async function visibleTeams(me: Pick<Me, "id"> & { role: Role }): Promise<TeamRow[]> {
  const db = await supabaseServer();
  if (me.role === "admin") return must<TeamRow[]>(db.from("teams").select("id, name").order("name"));
  // Only teams with a membership row for this person (!inner), in one request.
  const rows = await must<TeamRow[]>(db.from("teams").select("id, name, team_members!inner(user_id)").eq("team_members.user_id", me.id).order("name"));
  return rows.map(({ id, name }) => ({ id, name }));
}

// The teams someone may create projects in: every team for the admin, their own teams for a senior or partner.
export async function teamsForNewProject(me: Pick<Me, "id"> & { role: Role }) {
  return visibleTeams(me);
}

export async function teamOptions() {
  const db = await supabaseServer();
  return must<{ id: string; name: string }[]>(db.from("teams").select("id, name").order("name"));
}

// The names under someone's name in the top bar ("Team A, Team B").
export async function myTeamNames(userId: string): Promise<string> {
  const db = await supabaseServer();
  const mem = await must<{ team: { name: string } | null }[]>(db.from("team_members").select("team:teams(name)").eq("user_id", userId));
  return [...new Set(mem.map((m) => m.team?.name ?? "").filter(Boolean))].sort().join(", ");
}
