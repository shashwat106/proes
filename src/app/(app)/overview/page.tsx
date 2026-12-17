import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { allRows } from "@/lib/data";
import { daysBetween, fd, inr, isoInDays, nearDate, NONE, todayIso } from "@/lib/labels";
import Tag from "@/components/Tag";
import type { Status } from "@/lib/labels";

type S = {
  id: string; code: string; name: string; due: string; status: Status; category: string;
  doer: { full_name: string } | null; reviewer: { full_name: string } | null;
  project: { id: string; status: string; client: { name: string }; team: { name: string } };
};
type P = { id: string; code: number; name: string; fee: number | null; fee_status: string | null; renewal_date: string | null; client: { name: string } };

const COUNTS = [
  ["late", "Late filings"], ["soon", "Filings due in 7 days"], ["review", "Submitted"], ["fee", "Fees not final"], ["renew", "Renewals in 60 days"],
] as const;
type Key = (typeof COUNTS)[number][0];

// The partner's first screen: what needs attention across the firm, as five counts. Each count opens its list.
export default async function Overview({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireMe(["partner"]);
  const sp = await searchParams;
  const db = await supabaseServer();
  // Every count is read in full, page by page (the database returns at most 1000 rows per request). Only open and
  // submitted work is needed for the counts, so closed work is not read at all.
  const [subs, projects] = await Promise.all([
    allRows<S>((a, b) => db.from("subprojects")
      .select("id, code, name, due, status, category, doer:profiles!subprojects_doer_id_fkey(full_name), reviewer:profiles!subprojects_reviewer_id_fkey(full_name), project:projects!inner(id, status, client:client_groups(name), team:teams(name))")
      .eq("project.status", "active").neq("approval", "rejected").in("status", ["not_started", "in_progress", "submitted"])
      .order("due").order("id").range(a, b)),
    allRows<P>((a, b) => db.from("projects").select("id, code, name, fee, fee_status, renewal_date, client:client_groups(name)").eq("status", "active").order("code").order("id").range(a, b)),
  ]);
  const today = todayIso(), in7 = isoInDays(7), in60 = isoInDays(60);
  const open = (s: S) => s.status === "not_started" || s.status === "in_progress";
  const filing = (s: S) => s.category === "statutory";
  const sets = {
    late: subs.filter((s) => filing(s) && open(s) && s.due < today),
    soon: subs.filter((s) => filing(s) && open(s) && s.due >= today && s.due <= in7),
    review: subs.filter((s) => s.status === "submitted"),
    fee: projects.filter((p) => p.fee_status !== "Final"),
    renew: projects.filter((p) => p.renewal_date && p.renewal_date <= in60).sort((a, b) => a.renewal_date!.localeCompare(b.renewal_date!)),
  };
  const show: Key = sp.show && sp.show in sets ? (sp.show as Key) : "late";
  const label = COUNTS.find(([k]) => k === show)![1];
  const nLate = sets.late.length;
  const dateLine = new Date(today + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const when = (s: S) => {
    const d = daysBetween(today, s.due);
    if (open(s) && d < 0) return <span className="late">{-d} day{d === -1 ? "" : "s"} late</span>;
    if (open(s) && d === 0) return <span className="today">Today</span>;
    return nearDate(s.due);
  };

  return (
    <>
      <div className="head mb">
        <div>
          <h1>{nLate ? `${nLate} statutory filing${nLate > 1 ? "s are" : " is"} late` : "No statutory filing is late"}</h1>
          <p className="sm" style={{ margin: "4px 0 0" }}>{dateLine}</p>
        </div>
      </div>
      <nav className="cnt" aria-label="Show">
        {COUNTS.map(([k, t]) => (
          <Link key={k} href={k === "late" ? "/overview" : `/overview?show=${k}`} aria-current={show === k ? "true" : undefined} className={show === k ? "on" : ""}>
            <strong className={k === "late" && nLate ? "late" : ""}>{sets[k].length}</strong>{t}
          </Link>
        ))}
      </nav>
      <div className="card tblwrap">
        {show === "fee" || show === "renew" ? (
          sets[show].length === 0 ? <p className="empty">Nothing under &ldquo;{label}&rdquo;.</p> : (
            <table className="tbl">
              <thead><tr><th>Project</th><th>{show === "fee" ? "Fee" : "Renews"}</th></tr></thead>
              <tbody>
                {sets[show].map((p) => (
                  <tr key={p.id}>
                    <td><Link className="pl2" href={`/projects/${p.id}`}>{p.client.name}</Link><div className="sm">{p.name} <span className="num">{p.code}</span></div></td>
                    <td>{show === "fee"
                      ? <>{p.fee_status ?? NONE}{p.fee ? <span className="sm">, {inr(p.fee)} now</span> : null}</>
                      : <>{fd(p.renewal_date!)}<div className="sm">{(() => { const d = daysBetween(today, p.renewal_date!); return d < 0 ? `${-d} days ago` : d === 0 ? "today" : `in ${d} days`; })()}</div></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : sets[show].length === 0 ? <p className="empty">Nothing under &ldquo;{label}&rdquo;.</p> : (
          <table className="tbl">
            <thead><tr><th style={{ width: 130 }}>Due</th><th>Work</th><th className="hide">With</th><th>Status</th></tr></thead>
            <tbody>
              {sets[show].map((s) => (
                <tr key={s.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{when(s)}</td>
                  <td><Link className="pl2" href={`/projects/${s.project.id}`}>{s.name}</Link><div className="sm">{s.project.client.name} <span className="num">{s.code}</span></div></td>
                  <td className="hide">{(s.status === "submitted" ? s.reviewer : s.doer)?.full_name ?? NONE}<div className="sm">{s.project.team.name}</div></td>
                  <td><Tag status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
