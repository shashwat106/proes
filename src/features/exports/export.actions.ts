"use server";
import { supabaseServer } from "@/lib/database/server";
import { allRows } from "@/lib/database/paging";
import type { ExportProject } from "./export.types";

// Every project the caller may see, for Export (the database decides what that is), page by page.
export async function exportProjects(): Promise<ExportProject[]> {
  const db = await supabaseServer();
  return allRows<ExportProject>((a, b) => db.from("projects")
    .select("code, name, status, close_date, renewal_date, fee_basis, fee_status, fee, close_requested_at, closed_at, client:client_groups(code, name), team:teams(name), subs:subprojects(status, approval)")
    .in("status", ["active", "closed"]).order("code", { ascending: false }).order("id").range(a, b));
}
