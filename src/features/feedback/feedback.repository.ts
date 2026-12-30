import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { allRows } from "@/lib/database/paging";
import { must } from "@/lib/database/read";
import { pageFrom } from "@/lib/utils/page-number";
import { LIST_PAGE_SIZE } from "@/config/business-rules";
import { TABS, type Report, type Tab } from "./feedback.model";

const SELECT = "id, created_at, kind, body, impact, page, project, device, screen, error_ref, status, reply, ready, dev_text," +
  " person:profiles!feedback_created_by_fkey(full_name), files:feedback_files(id, storage_path, cleared)";

async function count(tab: Tab): Promise<number> {
  const db = await supabaseServer();
  const { count: n, error } = await db.from("feedback").select("id", { count: "exact", head: true }).in("status", [...TABS[tab]]);
  if (error) throw new Error(error.message);
  return n ?? 0;
}
// New reports, for the number in the developers' menu.
export const newReports = () => count("new");

// The list for the admin and the developers: one tab and one page of every report, newest first.
export async function reports(tab: Tab, askedPage: string | undefined) {
  const [n, active, done] = await Promise.all([count("new"), count("active"), count("done")]);
  const counts: Record<Tab, number> = { new: n, active, done };
  const page = pageFrom(askedPage, counts[tab], LIST_PAGE_SIZE);
  const from = (page - 1) * LIST_PAGE_SIZE;
  const db = await supabaseServer();
  const rows = await must<Report[]>(db.from("feedback").select(SELECT).in("status", [...TABS[tab]])
    .order("id", { ascending: false }).range(from, from + LIST_PAGE_SIZE - 1));
  return { rows, counts, page };
}

// One person's own reports, newest first (one page).
export async function myReports(me: string, askedPage: string | undefined) {
  const db = await supabaseServer();
  const { count: n, error } = await db.from("feedback").select("id", { count: "exact", head: true }).eq("created_by", me);
  if (error) throw new Error(error.message);
  const total = n ?? 0, page = pageFrom(askedPage, total, LIST_PAGE_SIZE), from = (page - 1) * LIST_PAGE_SIZE;
  const rows = await must<Report[]>(db.from("feedback").select(SELECT).eq("created_by", me)
    .order("id", { ascending: false }).range(from, from + LIST_PAGE_SIZE - 1));
  return { rows, total, page };
}

// Unfinished reports marked ready for the fix file.
export async function readyReports(): Promise<Report[]> {
  const db = await supabaseServer();
  return allRows<Report>((a, b) => db.from("feedback").select(SELECT).eq("ready", true).in("status", ["new", "in_progress"]).order("id").range(a, b));
}
