"use server";
import { rpc } from "@/lib/database/rpc";
import type { Role } from "@/types";

// Admin only (the database checks). Level and access on/off.
export async function setUserLevel(id: string, role: Role | null, active: boolean) {
  return rpc("set_user_level", { _user: id, _role: role, _active: active });
}

// Put someone in a team or take them out. Anyone but an admin can be in several teams.
export async function setInTeam(id: string, team: string, on: boolean) {
  return rpc("set_in_team", { _user: id, _team: team, _in: on });
}

// Bring someone back from Left. Leaving goes through the handover.
export async function setLeft(id: string, left: boolean) {
  return rpc("set_left", { _user: id, _left: left });
}
