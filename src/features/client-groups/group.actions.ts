"use server";
import { rpc, rpcWith } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";
import { isUuid } from "@/lib/validation/ids";
import { CLIENT_CATEGORIES } from "@/config/statuses";

const checkGroup = (name: string, category: string) =>
  !name.trim() ? "Give the group a name." : !CLIENT_CATEGORIES.includes(category) ? "Pick a client category." : null;

export async function createGroup(name: string, category: string): Promise<Result & { id?: string }> {
  const bad = checkGroup(name, category);
  if (bad) return fail(bad);
  const r = await rpcWith<{ id: string }>("create_group", { _name: name, _category: category });
  return r.ok ? { ok: true, id: r.data.id } : r;
}

// Name and category only: the group number never changes.
export async function editGroup(id: string, name: string, category: string): Promise<Result> {
  if (!isUuid(id)) return fail("Group not found.");
  const bad = checkGroup(name, category);
  if (bad) return fail(bad);
  return rpc("edit_group", { _group: id, _name: name, _category: category });
}

// A group with an active project cannot be deactivated (the database checks).
export async function setGroupActive(id: string, active: boolean): Promise<Result> {
  if (!isUuid(id)) return fail("Group not found.");
  return rpc("set_group_active", { _group: id, _active: active });
}
