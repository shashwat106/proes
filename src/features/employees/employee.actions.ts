"use server";
import { rpc } from "@/lib/database/rpc";
import type { Role } from "@/types";

// Admin only (the database checks). Level and access on/off.
export async function setUserLevel(id: string, role: Role | null, active: boolean) {
  return rpc("set_user_level", { _user: id, _role: role, _active: active });
}

// A team member is in one team or none (null = Unassigned).
export async function setMemberTeam(id: string, team: string | null) {
  return rpc("set_member_team", { _user: id, _team: team });
}

// Bring someone back from Left. Leaving goes through the handover.
export async function setLeft(id: string, left: boolean) {
  return rpc("set_left", { _user: id, _left: left });
}
