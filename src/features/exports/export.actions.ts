"use server";
import { supabaseServer } from "@/lib/database/server";
import { PAGE_SIZE } from "@/lib/database/paging";
import type { ExportProject } from "./export.types";

// Every project the caller may see, for Export (the database decides what that is), newest first.
// Read in pages that each start after the last code already read (codes are unique), not at a row number:
// a project added or closed while the export runs can never make another row appear twice or go missing.
export async function exportProjects(): Promise<ExportProject[]> {
  const db = await supabaseServer();
  const out: ExportProject[] = [];
  for (let after: number | null = null; ;) {
    let q = db.from("projects")
      .select("code, name, status, close_date, renewal_date, fee_basis, fee_status, fee, close_requested_at, closed_at, client:client_groups(code, name, category), team:teams(name), progress:project_progress(live, closed)")
      .in("status", ["active", "closed"]).order("code", { ascending: false }).limit(PAGE_SIZE);
    if (after != null) q = q.lt("code", after);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const page = (data ?? []) as unknown as ExportProject[];
    out.push(...page);
    if (page.length < PAGE_SIZE) return out;
    after = page[page.length - 1].code;
  }
}
