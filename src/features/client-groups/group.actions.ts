"use server";
import { rpcWith } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";

export async function createGroup(name: string, category: string): Promise<Result & { id?: string }> {
  if (!name.trim()) return fail("Give the group a name.");
  const r = await rpcWith<{ id: string }>("create_group", { _name: name, _category: category });
  return r.ok ? { ok: true, id: r.data.id } : r;
}
