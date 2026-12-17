"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/database/server";
import { rpc } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";
import { IMPORT_LIMITS } from "@/config/business-rules";
import { checkNewProject, parseFee } from "./project.validation";
import type { NewProjectInput } from "./project.types";

// Admin, partner or the team's manager. The project starts with "Billing and archive" (added by the database).
// Creates the project, then (admin and partners) the subprojects from the file picked on the form.
// If the subprojects are refused, the project still exists: subError says why, so they can be imported again.
export async function createProject(f: NewProjectInput, subs: { name: string; due: string }[] = []): Promise<Result & { id?: string; subError?: string }> {
  const problem = checkNewProject(f);
  if (problem) return fail(problem);
  if (subs.length > IMPORT_LIMITS.subprojects) return fail(`Import at most ${IMPORT_LIMITS.subprojects.toLocaleString("en-IN")} subprojects at a time.`);
  const fee = parseFee(f.fee);
  const db = await supabaseServer();
  const { data, error } = await db.rpc("create_project", {
    _name: f.name, _client_group: f.group, _team: f.team, _close: f.close, _renewal: f.renewal || null,
    _fee_basis: null, _fee_status: f.feeStatus || null, _fee: "fee" in fee ? fee.fee : null,
  });
  if (error) return fail(error);
  const p = data as { id: string; code: number };
  let subError: string | undefined;
  if (subs.length) {
    const r = await db.rpc("import_subprojects", { _rows: subs.map((s) => ({ code: p.code, name: s.name, due: s.due })) });
    if (r.error) subError = r.error.message;
  }
  revalidatePath("/", "layout");
  return { ok: true, id: p.id, subError };
}

// The team's manager or a partner sends a finished project to the admin.
export async function requestClose(project: string) {
  return rpc("request_close", { _project: project });
}

// The admin or a partner closes it, or sends it back with a note.
export async function decideClose(project: string, close: boolean, note: string): Promise<Result> {
  if (!close && !note.trim()) return fail("Add a note to say what needs fixing.");
  return rpc("decide_close", { _project: project, _close: close, _note: note });
}
