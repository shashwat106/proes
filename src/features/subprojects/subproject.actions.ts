"use server";
import { supabaseServer } from "@/lib/database/server";
import { rpc } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";
import { FILE_LINK_SECONDS, SEARCH_LIMITS } from "@/config/business-rules";
import { PROOF_BUCKET } from "@/config/application";
import type { Found } from "./subproject.types";
import { checkSendBack } from "./subproject.validation";

// Changes to a subproject. Each calls a database function that checks who may do it.

export async function actOnSubproject(id: string, action: string, ack: string, filed: string, comment: string) {
  if (action === "send_back") { const bad = checkSendBack(comment); if (bad) return fail(bad); }
  return rpc("act_on_subproject", { _sub: id, _action: action, _ack: ack, _filed: filed, _comment: comment });
}

export async function changeDue(id: string, due: string): Promise<Result> {
  if (!due) return fail("Pick a due date.");
  return rpc("change_due", { _sub: id, _due: due });
}

export async function changeDueMany(ids: string[], due: string): Promise<Result> {
  if (!due) return fail("Pick a due date.");
  return rpc("change_due_many", { _subs: ids, _due: due });
}

export async function renameSubproject(id: string, name: string): Promise<Result> {
  if (!name.trim()) return fail("Give the subproject a name.");
  return rpc("rename_subproject", { _sub: id, _name: name });
}

export async function reassignSubproject(id: string, doer: string | null, reviewer: string | null) {
  return rpc("reassign_subproject", { _sub: id, _doer: doer, _reviewer: reviewer });
}

// One database transaction: if any subproject can't change, none of them do.
export async function reassignMany(ids: string[], doer: string | null, reviewer: string | null) {
  return rpc("reassign_many", { _subs: ids, _doer: doer, _reviewer: reviewer });
}

// A blank doer or reviewer is picked at random by the database, from the project's team.
export async function createSubproject(project: string, name: string, category: string, due: string, doer: string | null, reviewer: string | null): Promise<Result> {
  if (!name.trim() || !due) return fail("Add a name and a due date.");
  return rpc("create_subproject", { _project: project, _name: name, _category: category, _due: due, _doer: doer, _reviewer: reviewer });
}

// Details for the work window: comments and files, read with the user's own access.
export async function subprojectDetail(id: string) {
  const db = await supabaseServer();
  const [c, a] = await Promise.all([
    db.from("comments").select("body, created_at, author:profiles!comments_author_id_fkey(full_name)").eq("subproject_id", id).order("created_at"),
    db.from("attachments").select("id, name, storage_path").eq("subproject_id", id).order("created_at"),
  ]);
  const files = await Promise.all(
    (a.data ?? []).map(async (f) => {
      const { data } = await db.storage.from(PROOF_BUCKET).createSignedUrl(f.storage_path, FILE_LINK_SECONDS);
      return { id: f.id as number, name: f.name as string, url: data?.signedUrl ?? null };
    }),
  );
  const comments = (c.data ?? []).map((x) => ({
    body: x.body as string,
    at: x.created_at as string,
    who: ((x.author as unknown as { full_name: string } | null)?.full_name ?? "") as string,
  }));
  return { comments, files };
}

// The search at the top of the Teams page: open projects and their subprojects matching a name or number, across
// every team the person can see (the database decides which). A few of each, nearest due first.
export async function searchWork(term: string): Promise<Found> {
  const t = term.replace(/[,()%*\\:"']/g, " ").trim().slice(0, SEARCH_LIMITS.maxLength);
  if (t.length < SEARCH_LIMITS.minLength) return { projects: [], subs: [] };
  const db = await supabaseServer();
  const like = `%${t}%`;
  const num = /^\d+$/.test(t);
  const [{ data: ps }, { data: ss }] = await Promise.all([
    db.from("projects").select("id, code, name, team_id, client:client_groups(name), team:teams(name)").eq("status", "active")
      .or(num ? `code.eq.${t},name.ilike.${like}` : `name.ilike.${like}`).order("code").limit(SEARCH_LIMITS.projects),
    db.from("subprojects").select("id, code, name, due, status, project:projects!inner(id, name, status, team_id, team:teams(name))")
      .eq("project.status", "active").neq("approval", "rejected").or(`name.ilike.${like},code.ilike.${like}`).order("due").limit(SEARCH_LIMITS.subprojects),
  ]);
  type PRow = { id: string; code: number; name: string; team_id: string; client: { name: string } | null; team: { name: string } | null };
  type SRow = { id: string; code: string; name: string; due: string; status: string; project: { id: string; name: string; team_id: string; team: { name: string } | null } };
  return {
    projects: ((ps ?? []) as unknown as PRow[]).map((p) => ({ id: p.id, code: p.code, name: p.name, client: p.client?.name ?? "", team_id: p.team_id, team: p.team?.name ?? "" })),
    subs: ((ss ?? []) as unknown as SRow[]).map((s) => ({ id: s.id, code: s.code, name: s.name, due: s.due, status: s.status,
      project_id: s.project.id, project: s.project.name, team_id: s.project.team_id, team: s.project.team?.name ?? "" })),
  };
}
