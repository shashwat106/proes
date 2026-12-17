"use server";
import { rpc } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";

export async function saveTeam(id: string | null, name: string, manager: string, members: string[]): Promise<Result> {
  if (!name.trim()) return fail("Give the team a name.");
  if (!manager) return fail("Pick a manager.");
  return rpc("save_team", { _team: id, _name: name, _manager: manager, _members: members });
}
