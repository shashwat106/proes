"use server";
import { siteUrl } from "@/lib/siteUrl";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { allRows } from "@/lib/data";
import type { Role } from "@/lib/session";

// Every action calls a database function that checks the caller's level itself.
// Nothing here trusts the browser: these are thin pass-throughs with the user's own session.

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: { message?: string } | null): Result => ({ ok: false, error: e?.message ?? "Something went wrong." });

async function rpc(fn: string, args: Record<string, unknown>): Promise<Result> {
  const db = await supabaseServer();
  const { error } = await db.rpc(fn, args);
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function actOnSubproject(id: string, action: string, ack: string, filed: string, comment: string) {
  return rpc("act_on_subproject", { _sub: id, _action: action, _ack: ack, _filed: filed, _comment: comment });
}

export async function changeDue(id: string, due: string) {
  if (!due) return { ok: false, error: "Pick a due date." } as Result;
  return rpc("change_due", { _sub: id, _due: due });
}

export async function changeDueMany(ids: string[], due: string) {
  if (!due) return { ok: false, error: "Pick a due date." } as Result;
  return rpc("change_due_many", { _subs: ids, _due: due });
}

export async function renameSubproject(id: string, name: string) {
  if (!name.trim()) return { ok: false, error: "Give the subproject a name." } as Result;
  return rpc("rename_subproject", { _sub: id, _name: name });
}

export async function reassignSubproject(id: string, doer: string | null, reviewer: string | null) {
  return rpc("reassign_subproject", { _sub: id, _doer: doer, _reviewer: reviewer });
}

export async function reassignMany(ids: string[], doer: string | null, reviewer: string | null) {
  // One database transaction: if any subproject can't change, none of them do.
  return rpc("reassign_many", { _subs: ids, _doer: doer, _reviewer: reviewer });
}

export async function createSubproject(project: string, name: string, category: string, due: string, doer: string, reviewer: string) {
  if (!name.trim() || !due) return { ok: false, error: "Add a name and a due date." } as Result;
  return rpc("create_subproject", { _project: project, _name: name, _category: category, _due: due, _doer: doer, _reviewer: reviewer });
}

export type NewProjectInput = {
  name: string; group: string; team: string; close: string; renewal: string;
  feeStatus: string; fee: string;
};

// Admin, partner or the team's manager. The project starts with "Billing and archive" (added by the database).
// Creates the project, then (admin and partners) the subprojects from the file picked on the form.
// If the subprojects are refused, the project still exists: subError says why, so they can be imported again.
export async function createProject(f: NewProjectInput, subs: { name: string; due: string }[] = []): Promise<Result & { id?: string; subError?: string }> {
  if (!f.name.trim()) return { ok: false, error: "Add a project name." };
  if (!f.close) return { ok: false, error: "Add a close date." };
  // ₹, commas, spaces and "Rs" are allowed; anything else (minus signs, "50k", "1.2.3") is refused, not guessed.
  const fee = f.fee.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  if (fee && !/^\d+(\.\d{1,2})?$/.test(fee)) return { ok: false, error: "Fee must be a number in rupees, like 50000 or 1,25,000." };
  const db = await supabaseServer();
  const { data, error } = await db.rpc("create_project", {
    _name: f.name, _client_group: f.group, _team: f.team, _close: f.close, _renewal: f.renewal || null,
    _fee_basis: null, _fee_status: f.feeStatus || null, _fee: fee ? Number(fee) : null,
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

export async function createGroup(name: string, category: string): Promise<Result & { id?: string }> {
  if (!name.trim()) return { ok: false, error: "Give the group a name." };
  const db = await supabaseServer();
  const { data, error } = await db.rpc("create_group", { _name: name, _category: category });
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, id: (data as { id: string }).id };
}

export async function importSubprojects(rows: { code: number; name: string; due: string }[]): Promise<Result & { added?: number }> {
  if (!rows.length) return { ok: false, error: "There are no rows to import." };
  const db = await supabaseServer();
  const { data, error } = await db.rpc("import_subprojects", { _rows: rows });
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, added: data as number };
}

export type ImportProjectRow = {
  group: string; name: string; team: string; close: string; renewal: string; fee_basis: string; fee_status: string; fee: string;
};
export async function importProjects(rows: ImportProjectRow[]): Promise<Result & { added?: number }> {
  if (!rows.length) return { ok: false, error: "There are no rows to import." };
  const db = await supabaseServer();
  const { data, error } = await db.rpc("import_projects", { _rows: rows });
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, added: data as number };
}

// Every project the caller may see, for Export. The database decides what that is.
export type ExportProject = {
  code: number; name: string; status: string; close_date: string | null; renewal_date: string | null;
  fee_basis: string | null; fee_status: string | null; fee: number | null; close_requested_at: string | null; closed_at: string | null;
  client: { code: number; name: string } | null; team: { name: string } | null; subs: { status: string; approval: string }[];
};
export async function exportProjects(): Promise<ExportProject[]> {
  const db = await supabaseServer();
  // Every project, page by page (the database returns at most 1000 rows per request).
  return allRows<ExportProject>((a, b) => db.from("projects")
    .select("code, name, status, close_date, renewal_date, fee_basis, fee_status, fee, close_requested_at, closed_at, client:client_groups(code, name), team:teams(name), subs:subprojects(status, approval)")
    .in("status", ["active", "closed"]).order("code", { ascending: false }).order("id").range(a, b));
}

export async function requestClose(project: string) {
  return rpc("request_close", { _project: project });
}

export async function decideClose(project: string, close: boolean, note: string) {
  if (!close && !note.trim()) return { ok: false, error: "Add a note to say what needs fixing." } as Result;
  return rpc("decide_close", { _project: project, _close: close, _note: note });
}

export async function setUserLevel(id: string, role: Role | null, active: boolean) {
  return rpc("set_user_level", { _user: id, _role: role, _active: active });
}

// A team member is in one team or none (null = Unassigned).
export async function setMemberTeam(id: string, team: string | null) {
  return rpc("set_member_team", { _user: id, _team: team });
}

// Bring someone back from Left. Leaving goes through handOverAndLeave.
export async function setLeft(id: string, left: boolean) {
  return rpc("set_left", { _user: id, _left: left });
}

// The open subprojects a leaver is doer or reviewer of, for the handover. Read with the admin's own access.
export type HandoverItem = {
  id: string; code: string; name: string; due: string; role: "doer" | "reviewer"; other: string;
  project: { id: string; code: number; name: string; team_id: string };
};
export async function handoverItems(user: string): Promise<HandoverItem[]> {
  if (!/^[0-9a-f-]{36}$/i.test(user)) return [];
  const db = await supabaseServer();
  const data = await allRows((a, b) => db.from("subprojects")
    .select("id, code, name, due, doer_id, reviewer_id, project:projects(id, code, name, team_id)")
    .neq("status", "closed").or(`doer_id.eq.${user},reviewer_id.eq.${user}`).order("due").order("id").range(a, b));
  type Row = { id: string; code: string; name: string; due: string; doer_id: string; reviewer_id: string; project: HandoverItem["project"] };
  return ((data ?? []) as unknown as Row[]).map((s) => ({
    id: s.id, code: s.code, name: s.name, due: s.due, project: s.project,
    role: s.doer_id === user ? "doer" : "reviewer", other: s.doer_id === user ? s.reviewer_id : s.doer_id,
  }));
}

// Hand over every open subproject and managed team, then move the person to Left. All or nothing.
export async function handOverAndLeave(user: string, lastDay: string, items: { sub: string; to: string }[], teams: { team: string; manager: string }[]) {
  return rpc("hand_over_and_leave", { _user: user, _last_day: lastDay, _items: items, _teams: teams });
}

export async function saveTeam(id: string | null, name: string, manager: string, members: string[]) {
  if (!name.trim()) return { ok: false, error: "Give the team a name." } as Result;
  return rpc("save_team", { _team: id, _name: name, _manager: manager, _members: members });
}

export async function recordAttachment(sub: string, name: string, path: string) {
  return rpc("record_attachment", { _sub: sub, _name: name, _path: path });
}

// Details for the pop-up: comments and files, read with the user's own access.
export async function subprojectDetail(id: string) {
  const db = await supabaseServer();
  const [c, a] = await Promise.all([
    db.from("comments").select("body, created_at, author:profiles!comments_author_id_fkey(full_name)").eq("subproject_id", id).order("created_at"),
    db.from("attachments").select("id, name, storage_path").eq("subproject_id", id).order("created_at"),
  ]);
  const files = await Promise.all(
    (a.data ?? []).map(async (f) => {
      const { data } = await db.storage.from("proof").createSignedUrl(f.storage_path, 300);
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

export async function signInWithGoogle() {
  const db = await supabaseServer();
  const { data, error } = await db.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await siteUrl()}/auth/callback`, queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) redirect("/login?error=google");
  redirect(data.url);
}

// Local testing only. Switched off unless ALLOW_TEST_LOGINS=1 (never set it in production).
export async function signInWithPassword(_: unknown, form: FormData) {
  if (process.env.ALLOW_TEST_LOGINS !== "1") return { error: "Test logins are switched off." };
  const db = await supabaseServer();
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
  });
  if (error) return { error: "Email or password is wrong." };
  redirect("/");
}

export async function signOut() {
  const db = await supabaseServer();
  await db.auth.signOut();
  redirect("/login");
}

// The search at the top of Subprojects: open projects and their subprojects matching a name or number, across every
// team the person can see (the database decides which). At most 6 projects and 10 subprojects, nearest due first.
export type Found = {
  projects: { id: string; code: number; name: string; client: string; team_id: string; team: string }[];
  subs: { id: string; code: string; name: string; due: string; status: string; project_id: string; project: string; team_id: string; team: string }[];
};
export async function searchWork(term: string): Promise<Found> {
  const t = term.replace(/[,()%*\\:"']/g, " ").trim().slice(0, 60);
  if (t.length < 2) return { projects: [], subs: [] };
  const db = await supabaseServer();
  const like = `%${t}%`;
  const num = /^\d+$/.test(t);
  const [{ data: ps }, { data: ss }] = await Promise.all([
    db.from("projects").select("id, code, name, team_id, client:client_groups(name), team:teams(name)").eq("status", "active")
      .or(num ? `code.eq.${t},name.ilike.${like}` : `name.ilike.${like}`).order("code").limit(6),
    db.from("subprojects").select("id, code, name, due, status, project:projects!inner(id, name, status, team_id, team:teams(name))")
      .eq("project.status", "active").neq("approval", "rejected").or(`name.ilike.${like},code.ilike.${like}`).order("due").limit(10),
  ]);
  type PRow = { id: string; code: number; name: string; team_id: string; client: { name: string } | null; team: { name: string } | null };
  type SRow = { id: string; code: string; name: string; due: string; status: string; project: { id: string; name: string; team_id: string; team: { name: string } | null } };
  return {
    projects: ((ps ?? []) as unknown as PRow[]).map((p) => ({ id: p.id, code: p.code, name: p.name, client: p.client?.name ?? "", team_id: p.team_id, team: p.team?.name ?? "" })),
    subs: ((ss ?? []) as unknown as SRow[]).map((s) => ({ id: s.id, code: s.code, name: s.name, due: s.due, status: s.status,
      project_id: s.project.id, project: s.project.name, team_id: s.project.team_id, team: s.project.team?.name ?? "" })),
  };
}
