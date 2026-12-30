import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { LIST_PAGE_SIZE } from "@/config/business-rules";
import Pager from "@/components/shared/Pager";
import { TABS, type Tab } from "@/features/feedback/feedback.model";
import { myReports, reports } from "@/features/feedback/feedback.repository";
import DownloadFixFile from "@/features/feedback/components/DownloadFixFile";
import ReportList from "@/features/feedback/components/ReportList";

const LABEL: Record<Tab, [string, string]> = {
  new: ["New", "No new reports."], active: ["Being fixed", "Nothing is being fixed."], done: ["Finished", "No finished reports yet."],
};

// The developers work through every report. The admin sees them all too, to read only. Everyone else sees the ones they
// sent, with the status and any reply.
export default async function Feedback({ searchParams }: { searchParams: Promise<{ tab?: string; p?: string }> }) {
  const me = await requireMe();
  const sp = await searchParams;
  if (me.role !== "admin" && !me.developer) {
    const { rows, total, page } = await myReports(me.id, sp.p);
    return (
      <>
        <h1 className="sr">Your reports</h1>
        <div className="head mb"><h2>Your reports</h2></div>
        <div className="card fblist">
          {rows.length === 0 && <div className="empty">You have not sent any reports. Use the red flag at the top of any page.</div>}
          <ReportList rows={rows} all={false} canHandle={false} />
          <Pager page={page} size={LIST_PAGE_SIZE} total={total} href={(n) => `/feedback?p=${n}`} />
        </div>
      </>
    );
  }
  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "new";
  const { rows, counts, page } = await reports(tab, sp.p);
  return (
    <>
      <h1 className="sr">Feedback</h1>
      <div className="head mb">
        <nav className="wtabs" aria-label="Reports">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <Link key={t} href={`/feedback?tab=${t}`} className={t === tab ? "on" : ""} aria-current={t === tab ? "page" : undefined}>{LABEL[t][0]}<span className="bd">{counts[t]}</span></Link>
          ))}
        </nav>
        {me.developer && <div className="bar tr"><DownloadFixFile /></div>}
      </div>
      <div className="card fblist">
        {rows.length === 0 && <div className="empty">{LABEL[tab][1]}</div>}
        <ReportList rows={rows} all canHandle={me.developer} />
        <Pager page={page} size={LIST_PAGE_SIZE} total={counts[tab]} href={(n) => `/feedback?tab=${tab}&p=${n}`} />
      </div>
    </>
  );
}
