"use server";
import { rpcWith } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";
import { IMPORT_LIMITS } from "@/config/business-rules";
import type { ImportProjectRow, ImportSubprojectRow } from "./import.types";

// Each import is one database transaction: every row goes in, or none does.

export async function importSubprojects(rows: ImportSubprojectRow[]): Promise<Result & { added?: number }> {
  if (!rows.length) return fail("There are no rows to import.");
  if (rows.length > IMPORT_LIMITS.subprojects) return fail(`Import at most ${IMPORT_LIMITS.subprojects.toLocaleString("en-IN")} rows at a time.`);
  const r = await rpcWith<number>("import_subprojects", { _rows: rows });
  return r.ok ? { ok: true, added: r.data } : r;
}

export async function importProjects(rows: ImportProjectRow[]): Promise<Result & { added?: number }> {
  if (!rows.length) return fail("There are no rows to import.");
  if (rows.length > IMPORT_LIMITS.projects) return fail(`Import at most ${IMPORT_LIMITS.projects} projects at a time.`);
  const r = await rpcWith<number>("import_projects", { _rows: rows });
  return r.ok ? { ok: true, added: r.data } : r;
}
