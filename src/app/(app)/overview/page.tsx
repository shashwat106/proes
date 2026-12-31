import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { daysBetween, fd, nearDate, NONE, todayIso, money } from "@/lib/utils/labels";
import StatusTag from "@/components/ui/StatusTag";
import { LIST_PAGE_SIZE, OVERVIEW_WINDOWS } from "@/config/business-rules";
import Pager from "@/components/shared/Pager";
import { pageAsked, pageFrom } from "@/lib/utils/page-number";
import { OVERVIEW_KINDS, overviewCounts, overviewProjects, overviewSubs, type OverviewKind as Key, type OverviewSub as S } from "@/features/overview/overview.repository";

const COUNTS: [Key, string][] = [
  ["late", "Late filings"], ["soon", `Filings due in ${OVERVIEW_WINDOWS.filingsSoonDays} days`], ["review", "Submitted"], ["fee", "Fees not final"],
  ["renew", `Renewals in ${OVERVIEW_WINDOWS.renewalsDays} days`],
];

// The partner's first screen: what needs attention across the firm, as five counts. Each count opens its list.
export default async function Overview({ searchParams }: { searchParams: Promise<{ show?: string; p?: string }> }) {
  await requireMe(["partner"]);
  const sp = await searchParams;
  const show: Key = sp.show && (OVERVIEW_KINDS as readonly string[]).includes(sp.show) ? (sp.show as Key) : "late";
  const isProjects = show === "fee" || show === "renew";
  // The database reads only the page shown. The counts say how many pages there are; the list is read along with them,
  // and again only when the address asked for a page past the last one.
  const read = async (n: number) => {
    const from = (n - 1) * LIST_PAGE_SIZE, to = n * LIST_PAGE_SIZE - 1;
    return { subs: isProjects ? [] : await overviewSubs(show, from, to), projects: isProjects ? await overviewProjects(show, from, to) : [] };
  };
  const asked = pageAsked(sp.p);
  const [counts, first] = await Promise.all([overviewCounts(), read(asked)]);
  const page = pageFrom(sp.p, counts[show], LIST_PAGE_SIZE);
  const { subs, projects } = page === asked ? first : await read(page);
  const pageHref = (n: number) => `/overview?${new URLSearchParams({ ...(show !== "late" ? { show } : {}), ...(n > 1 ? { p: String(n) } : {}) })}`;
  const today = todayIso();
  const open = (s: S) => s.status === "not_started" || s.status === "in_progress";
  const label = COUNTS.find(([k]) => k === show)![1];
  const nLate = counts.late;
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
            <strong className={k === "late" && nLate ? "late" : ""}>{counts[k]}</strong>{t}
          </Link>
        ))}
      </nav>
      <div className="card tblwrap">
        {isProjects ? (
          projects.length === 0 ? <p className="empty">Nothing under &ldquo;{label}&rdquo;.</p> : (
            <table className="tbl">
              <thead><tr><th>Project</th><th>{show === "fee" ? "Fee" : "Renews"}</th></tr></thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="pl2" href={`/projects/${p.id}`}>{p.client.name}</Link><div className="sm">{p.name} <span className="num">{p.code}</span></div></td>
                    <td>{show === "fee"
                      ? <>{p.fee_status ?? NONE}{p.fee ? <span className="sm">, {money(p.fee, p.fee_currency)} now</span> : null}</>
                      : <>{fd(p.renewal_date!)}<div className="sm">{(() => { const d = daysBetween(today, p.renewal_date!); return d < 0 ? `${-d} days ago` : d === 0 ? "today" : `in ${d} days`; })()}</div></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ): subs.length === 0 ? <p className="empty">Nothing under &ldquo;{label}&rdquo;.</p> : (
          <table className="tbl">
            <thead><tr><th style={{ width: 130 }}>Due</th><th>Work</th><th className="hide">With</th><th>Status</th></tr></thead>
            <tbody>
              {subs.map((s) => (
                <tr key={s.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{when(s)}</td>
                  <td><Link className="pl2" href={`/projects/${s.project.id}`}>{s.name}</Link><div className="sm">{s.project.client.name} <span className="num">{s.code}</span></div></td>
                  <td className="hide">{(s.status === "submitted" ? s.reviewer : s.doer)?.full_name ?? NONE}<div className="sm">{s.project.team.name}</div></td>
                  <td><StatusTag status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pager page={page} size={LIST_PAGE_SIZE} total={counts[show]} href={pageHref} />
      </div>
    </>
  );
}
