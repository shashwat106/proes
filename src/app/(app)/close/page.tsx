import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { firmDate } from "@/lib/labels";
import CloseReview, { type Waiting } from "@/components/CloseReview";

export default async function ToClose() {
  await requireMe(["admin", "partner"]);
  const db = await supabaseServer();
  const { data } = await db.from("projects")
    .select("id, code, name, close_date, renewal_date, fee, fee_basis, close_requested_at, client:client_groups(name), team:teams(name), by:profiles!projects_close_requested_by_fkey(full_name), subs:subprojects(id, approval)")
    .eq("status", "active").not("close_requested_at", "is", null).order("close_requested_at");
  type Row = Omit<Waiting, "group" | "team" | "sentBy" | "sentAt" | "subs"> & {
    close_requested_at: string; client: { name: string }; team: { name: string }; by: { full_name: string } | null; subs: { approval: string }[];
  };
  const list: Waiting[] = ((data ?? []) as unknown as Row[]).map((p) => ({
    id: p.id, code: p.code, name: p.name, close_date: p.close_date, renewal_date: p.renewal_date, fee: p.fee, fee_basis: p.fee_basis,
    group: p.client.name, team: p.team.name, sentBy: p.by?.full_name ?? "", sentAt: firmDate(p.close_requested_at),
    subs: p.subs.filter((s) => s.approval !== "rejected").length,
  }));
  return (
    <>
      <Link href="/projects" className="back">← Projects</Link>
      <div className="head mb"><h1>Waiting to close</h1></div>
      <CloseReview list={list} />
    </>
  );
}
