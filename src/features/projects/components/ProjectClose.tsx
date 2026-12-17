"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { requestClose } from "@/features/projects/project.actions";

// The line at the bottom of a project once every subproject is reviewed and closed.
// Only the team's manager (or a partner) can send it; the database checks this again.
export default function ProjectClose({ id, name, total, waiting, note, canSend, reviewHref }: {
  id: string; name: string; total: number; waiting: boolean; note: string | null; canSend: boolean; reviewHref?: string;
}) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const send = () =>
    start(async () => {
      const r = await requestClose(id);
      if (!r.ok) return setErr(r.error);
      setAsk(false);
      router.refresh();
    });

  if (waiting) {
    // The admin and partners act on it from the close page; the team only waits.
    return (
      <div className="closeln wait">
        <Tick /><span style={{ flex: "1 1 260px" }}>{reviewHref ? "The team has sent this project to close." : "Sent to admin to close. Waiting for the admin to review it."}</span>
        {reviewHref && <Link className="btn s" href={reviewHref}>Review and close</Link>}
      </div>
    );
  }
  return (
    <>
      <div className="closeln">
        <Tick />
        <span style={{ flex: "1 1 260px" }}>
          All {total} subprojects are reviewed and closed. The project is ready to close.
          {note && <span className="sm" style={{ display: "block" }}>Sent back by the admin: {note}</span>}
        </span>
        {canSend && <button className="btn s" onClick={() => setAsk(true)}>Send to admin to close</button>}
      </div>
      {ask && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setAsk(false); }} onKeyDown={(e) => { if (e.key === "Escape") setAsk(false); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="pc-t">
            <div className="hd"><h2 id="pc-t">Send {name} to admin?</h2><button className="x" aria-label="Close" onClick={() => setAsk(false)}>×</button></div>
            <div className="bd stack" style={{ gap: 14 }}>
              <p style={{ margin: 0 }}>All {total} subprojects are reviewed and closed. The admin checks the project and closes it.</p>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="bar">
                <button className="btn" autoFocus disabled={busy} onClick={send}>Send</button>
                <button className="btn o" onClick={() => setAsk(false)}>Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const Tick = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
);
