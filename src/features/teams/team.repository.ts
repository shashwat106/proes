import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { must } from "@/lib/database/read";
import type { Me, Role } from "@/types";

export type TeamRow = { id: string; name: string; manager_id: string; manager: { full_name: string } | null };

// The teams a person works in: admins and partners see every team; a manager the teams they lead and any
// they have joined; a team member the team they are in. (The database allows the same reads.)
export async function visibleTeams(me: Pick<Me, "id"> & { role: Role }): Promise<TeamRow[]> {
  const db = await supabaseServer();
  let q = db.from("teams").select("id, name, manager_id, manager:profiles!teams_manager_id_fkey(full_name)").order("name");
  if (me.role === "manager" || me.role === "member") {
    const joined = (await must<{ team_id: string }[]>(db.from("team_members").select("team_id").eq("user_id", me.id))).map((m) => m.team_id);
    if (me.role === "member") q = q.in("id", joined);
    else q = joined.length ? q.or(`manager_id.eq.${me.id},id.in.(${joined.join(",")})`) : q.eq("manager_id", me.id);
  }
  return must<TeamRow[]>(q);
}

// The teams someone may create projects in: every team for admins and partners, the teams a manager leads.
export async function teamsForNewProject(me: Pick<Me, "id"> & { role: Role }) {
  const db = await supabaseServer();
  let q = db.from("teams").select("id, name, manager:profiles!teams_manager_id_fkey(full_name)").order("name");
  if (me.role === "manager") q = q.eq("manager_id", me.id);
  const rows = await must<{ id: string; name: string; manager: { full_name: string } | null }[]>(q);
  return rows.map((t) => ({ id: t.id, name: t.name, manager: t.manager?.full_name ?? "" }));
}

export async function teamOptions() {
  const db = await supabaseServer();
  return must<{ id: string; name: string }[]>(db.from("teams").select("id, name").order("name"));
}

// The names under a manager's or member's name in the top bar ("Team A, Team B").
export async function myTeamNames(userId: string): Promise<string> {
  const db = await supabaseServer();
  const [led, mem] = await Promise.all([
    must<{ name: string }[]>(db.from("teams").select("name").eq("manager_id", userId).order("name")),
    must<{ team: { name: string } | null }[]>(db.from("team_members").select("team:teams(name)").eq("user_id", userId)),
  ]);
  const names = [...led.map((t) => t.name), ...mem.map((m) => m.team?.name ?? "")];
  return [...new Set(names.filter(Boolean))].sort().join(", ");
}
