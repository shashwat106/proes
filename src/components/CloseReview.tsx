"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { decideClose } from "@/app/actions";
import { dmy, inr } from "@/lib/labels";

export type Waiting = {
  id: string; code: number; name: string; group: string; team: string; close_date: string | null;
  renewal_date: string | null; fee: number | null; fee_basis: string | null; sentBy: string; sentAt: string; subs: number;
};

// Projects the teams have sent to close. The admin checks one, then closes it or sends it back with a note.
export default function CloseReview({ list }: { list: Waiting[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<Waiting | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const decide = (close: boolean) =>
    start(async () => {
      if (!open) return;
      const r = await decideClose(open.id, close, note);
      if (!r.ok) return setErr(r.error);
      setOpen(null); setNote(""); setErr("");
      router.refresh();
    });

  if (!list.length) return <div className="card empty">Nothing waiting. Projects show here when a team sends them to close.</div>;
  return (
    <>
      <div className="card tblwrap">
        <table className="tbl">
          <thead><tr><th>Project</th><th className="hide">Team</th><th className="hide">Close date</th><th>Sent by</th><th /></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td><Link className="pl2" href={`/projects/${p.id}`}>{p.name}</Link><div className="sm">{p.group} · {p.code}</div></td>
                <td className="hide">{p.team}</td>
                <td className="hide">{dmy(p.close_date)}</td>
                <td>{p.sentBy}<div className="sm">{dmy(p.sentAt)}</div></td>
                <td className="r"><button className="btn s" onClick={() => { setOpen(p); setErr(""); setNote(""); }}>Review</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="cr-t">
            <div className="hd">
              <div><h2 id="cr-t">{open.name}</h2>
                <div className="sm">{open.code} · {open.group} · {open.team}{open.fee != null ? ` · ${open.fee_basis ? open.fee_basis + " fee " : ""}${inr(open.fee)}` : ""}</div></div>
              <button className="x" aria-label="Close" onClick={() => setOpen(null)}>×</button>
            </div>
            <div className="bd stack" style={{ gap: 14 }}>
              <div className="closeln" style={{ margin: 0 }}>All {open.subs} subprojects reviewed and closed</div>
              <div className="sm">Sent by {open.sentBy}, {dmy(open.sentAt)}{open.renewal_date ? ` · Renewal date ${dmy(open.renewal_date)}` : ""}</div>
              <div><label htmlFor="cn">Note <span className="sm" style={{ fontWeight: 400 }}>(needed to send back)</span></label>
                <textarea id="cn" className="in" style={{ height: 80, padding: 10 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs fixing" /></div>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="bar" style={{ justifyContent: "flex-end" }}>
                <button className="btn o" disabled={busy} onClick={() => decide(false)}>Send back</button>
                <button className="btn" disabled={busy} onClick={() => decide(true)}>Close project</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
