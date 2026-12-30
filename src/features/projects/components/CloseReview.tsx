"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { decideClose } from "@/features/projects/project.actions";
import { fdy, money } from "@/lib/utils/labels";

export type Waiting = {
  id: string; code: number; name: string; group: string; team: string; close_date: string | null;
  renewal_date: string | null; fee: number | null; fee_currency: string; fee_basis: string | null; fee_status: string | null; close_ack_no: string | null; sentBy: string; sentAt: string; subs: number;
};

// Projects the teams have sent to close. The admin checks one, then closes it, or sends it back with a note.
// The note box appears only for Send back, so closing never asks for text it ignores.
export default function CloseReview({ list }: { list: Waiting[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<Waiting | null>(null);
  const [back, setBack] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const show = (p: Waiting | null) => { setOpen(p); setBack(false); setNote(""); setErr(""); };
  const decide = (close: boolean) =>
    start(async () => {
      if (!open) return;
      const r = await decideClose(open.id, close, close ? "" : note);
      if (!r.ok) return setErr(r.error);
      show(null);
      router.refresh();
    });

  if (!list.length) return <div className="card"><div className="empty">Nothing waiting. Projects show here when a team sends them to close.</div></div>;
  return (
    <>
      <div className="card tblwrap">
        <table className="tbl">
          <thead><tr><th style={{ width: 84 }}>Code</th><th>Project</th><th className="hide">Team</th><th className="hide">Close date</th><th>Sent by</th><th /></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="num">{p.code}</td>
                <td><Link className="pl2" href={`/projects/${p.id}`}>{p.name}</Link><span className="reg">{p.group}</span></td>
                <td className="hide">{p.team}</td>
                <td className="hide">{fdy(p.close_date)}</td>
                <td>{p.sentBy}<span className="reg">{fdy(p.sentAt)}</span></td>
                <td className="r"><button className="btn s" onClick={() => show(p)}>Review</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) show(null); }}
          onKeyDown={(e) => { if (e.key === "Escape") show(null); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="cr-t">
            <div className="hd">
              <div><h2 id="cr-t">{open.name}</h2><div className="sm">{open.group} | {open.code}</div></div>
              <button className="x" aria-label="Close" onClick={() => show(null)}>×</button>
            </div>
            <div className="bd stack" style={{ gap: 14 }}>
              <div className="closeln" style={{ margin: 0 }}>All {open.subs} subprojects reviewed and closed</div>
              <div className="kvl">
                <div className="kv"><span>Team</span>{open.team}</div>
                <div className="kv"><span>Sent by</span>{open.sentBy}, {fdy(open.sentAt)}</div>
                <div className="kv"><span>Acknowledgement number</span>{open.close_ack_no ?? "Not given (sent before it was asked for)"}</div>
                {open.close_date && <div className="kv"><span>Close date</span>{fdy(open.close_date)}</div>}
                {open.renewal_date && <div className="kv"><span>Renewal</span>{fdy(open.renewal_date)}</div>}
                {open.fee != null && <div className="kv"><span>Fee</span>{money(open.fee, open.fee_currency)}{open.fee_basis ? `, ${open.fee_basis.toLowerCase()}` : ""}{open.fee_status ? ` (${open.fee_status.toLowerCase()})` : ""}</div>}
              </div>
              {back && (
                <div><label htmlFor="cn">What needs fixing</label>
                  <textarea id="cn" className="in" rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} /></div>
              )}
              {err && <p className="err" role="alert">{err}</p>}
              <div className="bar">
                {!back ? <>
                  <button className="btn" autoFocus disabled={busy} onClick={() => decide(true)}>Close project</button>
                  <button className="btn o" disabled={busy} onClick={() => setBack(true)}>Send back</button>
                </> : <>
                  <button className="btn" disabled={busy || !note.trim()} onClick={() => decide(false)}>Send back to the team</button>
                  <button className="btn o" disabled={busy} onClick={() => { setBack(false); setNote(""); }}>Cancel</button>
                </>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
