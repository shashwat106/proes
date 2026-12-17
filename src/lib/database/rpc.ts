import "server-only";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "./server";
import { fail, type Result } from "@/lib/errors/result";

// Every change goes through a database function that checks the caller's level itself, in one transaction.
// Nothing here trusts the browser: actions are thin pass-throughs with the user's own session.
export async function rpc(fn: string, args: Record<string, unknown>): Promise<Result> {
  const db = await supabaseServer();
  const { error } = await db.rpc(fn, args);
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true };
}

// The same, for functions that return a value.
export async function rpcWith<T>(fn: string, args: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const db = await supabaseServer();
  const { data, error } = await db.rpc(fn, args);
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, data: data as T };
}
