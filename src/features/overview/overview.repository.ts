import "server-only";
import { supabaseServer } from "@/lib/database/server";
import { allRows } from "@/lib/database/paging";
import { isoInDays, todayIso } from "@/lib/utils/labels";
import { OVERVIEW_WINDOWS } from "@/config/business-rules";
import { OPEN_STATUSES } from "@/config/statuses";
import type { Status } from "@/types";

// The partner's Overview: five counts across the firm, counted by the database (never by loading every row),
// and the list behind the one count that is open.
export const OVERVIEW_KINDS = ["late", "soon", "review", "fee", "renew"] as const;
export type OverviewKind = (typeof OVERVIEW_KINDS)[number];

export type OverviewSub = {
  id: string; code: string; name: string; due: string; status: Status; category: string;
  doer: { full_name: string } | null; reviewer: { full_name: string } | null;
  project: { id: string; status: string; client: { name: string }; team: { name: string } };
};
export type OverviewProject = { id: string; code: number; name: string; fee: number | null; fee_status: string | null; renewal_date: string | null; client: { name: string } };

const SUB_FIELDS = "id, code, name, due, status, category, doer:profiles!subprojects_doer_id_fkey(full_name), reviewer:profiles!subprojects_reviewer_id_fkey(full_name), project:projects!inner(id, status, client:client_groups(name), team:teams(name))";
const PROJECT_FIELDS = "id, code, name, fee, fee_status, renewal_date, client:client_groups(name)";

type Db = Awaited<ReturnType<typeof supabaseServer>>;
// The same filters serve the count and the list, so the two can never disagree.
function subsQuery(db: Db, kind: "late" | "soon" | "review", fields: string, head = false) {
  const today = todayIso();
  let q = db.from("subprojects").select(fields, head ? { count: "exact", head: true } : undefined)
    .eq("project.status", "active").neq("approval", "rejected");
  if (kind === "review") return q.eq("status", "submitted");
  q = q.eq("category", "statutory").in("status", OPEN_STATUSES);
  return kind === "late" ? q.lt("due", today) : q.gte("due", today).lte("due", isoInDays(OVERVIEW_WINDOWS.filingsSoonDays));
}
function projectsQuery(db: Db, kind: "fee" | "renew", fields: string, head = false) {
  const q = db.from("projects").select(fields, head ? { count: "exact", head: true } : undefined).eq("status", "active");
  return kind === "fee"
    ? q.or("fee_status.is.null,fee_status.neq.Final")
    : q.not("renewal_date", "is", null).lte("renewal_date", isoInDays(OVERVIEW_WINDOWS.renewalsDays));
}

export async function overviewCounts(): Promise<Record<OverviewKind, number>> {
  const db = await supabaseServer();
  const head = "id, project:projects!inner(status)";
  const results = await Promise.all([
    subsQuery(db, "late", head, true), subsQuery(db, "soon", head, true), subsQuery(db, "review", head, true),
    projectsQuery(db, "fee", "id", true), projectsQuery(db, "renew", "id", true),
  ]);
  const out = {} as Record<OverviewKind, number>;
  OVERVIEW_KINDS.forEach((k, i) => {
    const { count, error } = results[i];
    if (error) throw new Error(error.message);
    out[k] = count ?? 0;
  });
  return out;
}

export async function overviewSubs(kind: "late" | "soon" | "review"): Promise<OverviewSub[]> {
  const db = await supabaseServer();
  return allRows<OverviewSub>((a, b) => subsQuery(db, kind, SUB_FIELDS).order("due").order("id").range(a, b));
}

export async function overviewProjects(kind: "fee" | "renew"): Promise<OverviewProject[]> {
  const db = await supabaseServer();
  return allRows<OverviewProject>((a, b) => projectsQuery(db, kind, PROJECT_FIELDS)
    .order(kind === "renew" ? "renewal_date" : "code").order("id").range(a, b));
}
