"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/database/server";
import { rpc } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";
import { IMPORT_LIMITS } from "@/config/business-rules";
import { checkEditProject, checkNewProject, parseFee } from "./project.validation";
import type { EditProjectInput, NewProjectInput } from "./project.types";

// The admin only (the database checks). The project starts with "Billing and archive" (added by the database).
// With a subprojects file, the project and its subprojects go in as one transaction:
// if any subproject is refused, nothing is created and the error says why.
export async function createProject(f: NewProjectInput, subs: { name: string; due: string; doer: string; reviewer: string }[] = []): Promise<Result & { id?: string }> {
  const problem = checkNewProject(f);
  if (problem) return fail(problem);
  if (subs.length > IMPORT_LIMITS.subprojects) return fail(`Import at most ${IMPORT_LIMITS.subprojects.toLocaleString("en-IN")} subprojects at a time.`);
  const fee = parseFee(f.fee);
  const db = await supabaseServer();
  const project = {
    _name: f.name, _client_group: f.group, _team: f.team, _close: f.close, _renewal: f.renewal || null,
    _fee_basis: null, _fee_status: f.feeStatus || null, _fee: "fee" in fee ? fee.fee : null, _currency: f.currency,
  };
  const { data, error } = subs.length
    ? await db.rpc("create_project_with_subprojects", { ...project, _subs: subs.map((s) => ({ name: s.name, due: s.due, doer: s.doer, reviewer: s.reviewer })) })
    : await db.rpc("create_project", project);
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, id: (data as { id: string }).id };
}

// The admin, or a senior or partner in the project's team, while it is active and not waiting to close.
// Moving it to another team: the admin, or a senior or partner in both teams (the database checks).
export async function editProject(id: string, f: EditProjectInput): Promise<Result> {
  const problem = checkEditProject(f);
  if (problem) return fail(problem);
  const fee = parseFee(f.fee);
  return rpc("edit_project", {
    _project: id, _name: f.name, _client_group: f.group, _team: f.team, _close: f.close, _renewal: f.renewal || null,
    _fee_status: f.feeStatus || null, _fee: "fee" in fee ? fee.fee : null, _currency: f.currency,
  });
}

// Anyone in the project's team sends a finished project to the admin, with its acknowledgement number.
export async function requestClose(project: string, ackNo: string): Promise<Result> {
  if (!ackNo.trim()) return fail("Enter the acknowledgement number.");
  return rpc("request_close", { _project: project, _ack: ackNo });
}

// Only the admin closes it, or sends it back with a note.
export async function decideClose(project: string, close: boolean, note: string): Promise<Result> {
  if (!close && !note.trim()) return fail("Add a note to say what needs fixing.");
  return rpc("decide_close", { _project: project, _close: close, _note: note });
}
