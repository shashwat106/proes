"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { requestClose } from "@/features/projects/project.actions";
import { FINAL_FEE_STATUS } from "@/config/statuses";

// The line at the bottom of a project for sending it to the admin to close. Anyone in the project's team (or a
// partner) can send it; the button works only once every subproject is reviewed and closed (done === total).
// The fee must be Final, and the sender types the acknowledgement number (2026-12-30).
// The database checks all of it again.
export default function ProjectClose({ id, name, total, done = total, waiting, note, canSend, reviewHref, feeStatus, ackNo }: {
  id: string; name: string; total: number; done?: number; waiting: boolean; note: string | null; canSend: boolean; reviewHref?: string;
  feeStatus: string | null; ackNo: string | null;
}) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [ack, setAck] = useState("");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const send = () =>
    start(async () => {
      const r = await requestClose(id, ack);
      if (!r.ok) return setErr(r.error);
      setAsk(false);
      router.refresh();
    });

  if (waiting) {
    // Only the admin acts on it, from the close page; the team, partners included, waits.
    return (
      <div className="closeln wait">
        <Tick /><span style={{ flex: "1 1 260px" }}>{reviewHref ? "The team has sent this project to close." : "Sent to admin to close. Waiting for the admin to review it."}
          {ackNo && <span className="sm" style={{ display: "block" }}>Acknowledgement number: {ackNo}</span>}</span>
        {reviewHref && <Link className="btn s" href={reviewHref}>Review and close</Link>}
      </div>
    );
  }
  if (total === 0 || done < total) {
    // Not ready yet: the button is there, switched off, with how far along the work is.
    const left = total - done;
    return (
      <div className="closeln off">
        <span style={{ flex: "1 1 260px" }}>
          {total === 0 ? "No subprojects yet." : `${done} of ${total} subprojects reviewed and closed.`} The project can go to the admin to close once all are closed.
        </span>
        {canSend && (
          <button className="btn s" disabled title={total === 0 ? "Add subprojects first" : `${left} still open`}>Send to admin to close</button>
        )}
      </div>
    );
  }
  if (feeStatus !== FINAL_FEE_STATUS) {
    return (
      <div className="closeln off">
        <span style={{ flex: "1 1 260px" }}>
          All {total} subprojects are reviewed and closed, but the fee is not final. A senior, a partner or the admin can set it to Final in Edit project, then this can go to the admin to close.
        </span>
        {canSend && <button className="btn s" disabled title="The fee must be Final first">Send to admin to close</button>}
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
        {canSend && <button className="btn s" onClick={() => { setAck(ackNo ?? ""); setErr(""); setAsk(true); }}>Send to admin to close</button>}
      </div>
      {ask && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setAsk(false); }} onKeyDown={(e) => { if (e.key === "Escape") setAsk(false); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="pc-t">
            <div className="hd"><h2 id="pc-t">Send {name} to admin?</h2><button className="x" aria-label="Close" onClick={() => setAsk(false)}>×</button></div>
            <form className="bd stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); send(); }}>
              <p style={{ margin: 0 }}>All {total} subprojects are reviewed and closed. The admin checks the project and closes it.</p>
              <div><label htmlFor="pc-a">Acknowledgement number</label>
                <input id="pc-a" className="in" autoFocus autoComplete="off" maxLength={100} value={ack} onChange={(e) => setAck(e.target.value)} /></div>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="bar">
                <button className="btn" disabled={busy || !ack.trim()}>Send</button>
                <button type="button" className="btn o" onClick={() => setAsk(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

const Tick = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
);
