"use server";
import { rpcWith } from "@/lib/database/rpc";
import { fail, type Result } from "@/lib/errors/result";
import { IMPORT_LIMITS } from "@/config/business-rules";
import { parseFee } from "@/features/projects/project.validation";
import type { ImportGroupRow, ImportProjectRow, ImportSubprojectRow } from "./import.types";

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
  // The same fee rule as the Create project form, checked here too: the browser's own check can be skipped.
  const checked: ImportProjectRow[] = [];
  for (const row of rows) {
    const fee = parseFee(String(row.fee ?? ""));
    if ("error" in fee) return fail(`${row.name || "A project"}: ${fee.error}`);
    checked.push({ ...row, fee: fee.fee == null ? "" : String(fee.fee) });
  }
  const r = await rpcWith<number>("import_projects", { _rows: checked });
  return r.ok ? { ok: true, added: r.data } : r;
}

// The database checks every row again (level, name, category, code), so nothing here can be skipped by a hand-made request.
export async function importGroups(rows: ImportGroupRow[]): Promise<Result & { added?: number }> {
  if (!rows.length) return fail("There are no rows to import.");
  if (rows.length > IMPORT_LIMITS.groups) return fail(`Import at most ${IMPORT_LIMITS.groups.toLocaleString("en-IN")} groups at a time.`);
  const r = await rpcWith<number>("import_groups", { _rows: rows });
  return r.ok ? { ok: true, added: r.data } : r;
}
