"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Person, Sub } from "@/lib/data";
import { fd, isLate } from "@/lib/labels";
import { actOnSubproject, changeDue, reassignSubproject, recordAttachment, subprojectDetail } from "@/app/actions";
import { supabaseBrowser } from "@/lib/supabase/client";

type Detail = Awaited<ReturnType<typeof subprojectDetail>>;
const AUTO = ["Started", "Submitted for review", "Approved", "Reopened"];

const toDisp = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const todayDisp = () => {
  const d = new Date();
  return toDisp(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10));
};
// Accepts DD-MM-YYYY, D/M/YY and similar; anything else is kept as typed (for example "Not applicable").
const tidyDate = (t: string) => {
  const m = t.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (!m) return t.trim();
  const y = m[3].length === 2 ? "20" + m[3] : m[3];
  return `${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}-${y}`;
};

export default function SubDialog({
  sub, me, boss, people, editing = false, onClose,
}: { sub: Sub; me: string; boss: boolean; people: Person[]; editing?: boolean; onClose: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const isDoer = sub.doer.id === me;
  const isRev = sub.reviewer.id === me;
  const editable = isDoer && ["not_started", "in_progress", "sent_back"].includes(sub.status);
  const reviewing = isRev && sub.status === "submitted";
  const closed = ["closed", "not_applicable"].includes(sub.status);
  const canAssign = !closed && (isDoer || isRev || boss);
  // Date filed starts as today for the doer; it can be changed or cleared.
  const [filed, setFiled] = useState(sub.date_filed ?? (editable ? todayDisp() : ""));
  const [ack, setAck] = useState(sub.ack_no ?? "");
  const [cm, setCm] = useState("");
  const [assign, setAssign] = useState(editing);
  const [doer, setDoer] = useState(sub.doer.id);
  const [rev, setRev] = useState(sub.reviewer.id);
  const [due, setDue] = useState(sub.due);
  const pick = useRef<HTMLInputElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const primaryBtn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    subprojectDetail(sub.id).then(setDetail);
    box.current?.querySelector<HTMLInputElement>("input.in:not([disabled])")?.focus();
  }, [sub.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const run = (action: string) =>
    start(async () => {
      setErr("");
      const r = await actOnSubproject(sub.id, action, ack, tidyDate(filed), cm);
      if (!r.ok) return setErr(r.error);
      router.refresh();
      if (action === "comment") { setCm(""); setDetail(await subprojectDetail(sub.id)); } else onClose();
    });

  const saveAssign = () =>
    start(async () => {
      setErr("");
      if (due !== sub.due) {
        const d = await changeDue(sub.id, due);
        if (!d.ok) return setErr(d.error);
      }
      if (doer !== sub.doer.id || rev !== sub.reviewer.id) {
        const r = await reassignSubproject(sub.id, doer, rev);
        if (!r.ok) return setErr(r.error);
      }
      router.refresh();
      onClose();
    });

  const upload = (files: FileList | null) =>
    start(async () => {
      if (!files?.length) return;
      setErr("");
      const db = supabaseBrowser();
      for (const f of Array.from(files)) {
        if (f.size > 25 * 1024 * 1024) { setErr(`${f.name} is over 25 MB.`); return; }
        const path = `${sub.id}/${Date.now()}-${f.name.replace(/[^\w.\- ]/g, "_")}`;
        const up = await db.storage.from("proof").upload(path, f);
        if (up.error) { setErr("Could not upload " + f.name + "."); return; }
        const r = await recordAttachment(sub.id, f.name, path);
        if (!r.ok) { setErr(r.error); return; }
      }
      setDetail(await subprojectDetail(sub.id));
      if (fileIn.current) fileIn.current.value = "";
      // Uploaded: the next Enter submits.
      primaryBtn.current?.focus();
    });

  const primary = editable ? "submit" : reviewing ? "approve" : null;
  const onEnter = (e: React.KeyboardEvent) => {
    // Enter in a text field runs the main action. On a button (the paperclip included) Enter presses that button.
    const t = e.target as HTMLInputElement;
    // Enter in the due date field saves the date, not the filing.
    if (e.key === "Enter" && t.id === "sdue") { e.preventDefault(); saveAssign(); return; }
    if (e.key === "Enter" && primary && t.tagName === "INPUT" && t.type !== "file") { e.preventDefault(); run(primary); }
  };
  const note = detail?.comments.filter((c) => !AUTO.includes(c.body)).pop();
  const late = isLate(sub);

  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t" ref={box} onKeyDown={onEnter}>
        <div className="hd">
          <div>
            <h2 id="dlg-t">{sub.name}</h2>
            <div className="sm">
              <span style={{ color: "var(--blue)" }}>{sub.code}</span> ·{" "}
              <span className={late ? "red" : ""}>{late ? "Overdue, " : "Due "}{fd(sub.due)}</span>
              {canAssign && !assign && <> · <button className="lnk" onClick={() => setAssign(true)}>Change date</button></>}
            </div>
            <div className="who2">
              Doer {sub.doer.full_name} · Reviewer {sub.reviewer.full_name}
              {canAssign && !assign && <> · <button className="lnk" onClick={() => setAssign(true)}>Change</button></>}
            </div>
          </div>
          <button className="x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="bd stack" style={{ gap: 14 }}>
          {assign && (
            <div className="grid" style={{ gap: 12 }}>
              <div><label htmlFor="sdue">Due date</label>
                <input id="sdue" type="date" className="in" value={due} onChange={(e) => setDue(e.target.value)} /></div>
              <div><label htmlFor="sd">Doer</label>
                <select id="sd" className="in" value={doer} onChange={(e) => setDoer(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
              <div><label htmlFor="sr">Reviewer</label>
                <select id="sr" className="in" value={rev} onChange={(e) => setRev(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
              <div className="bar"><button className="btn s" disabled={busy} onClick={saveAssign}>Save</button><button className="btn q s" onClick={() => setAssign(false)}>Cancel</button></div>
            </div>
          )}
          {note && <div style={{ background: "var(--soft)", borderRadius: 10, padding: "10px 12px", fontSize: 14 }}><strong>{note.who.split(" ")[0]}:</strong> {note.body}</div>}
          <div className="grid" style={{ gap: 12 }}>
            <div>
              <label htmlFor="fil">Date filed</label>
              <div className="datebox">
                <input id="fil" className="in" autoComplete="off" placeholder="DD-MM-YYYY" value={filed} disabled={!editable} onChange={(e) => setFiled(e.target.value)} />
                {editable && (
                  <>
                    <button className="cal" tabIndex={-1} aria-label="Pick from calendar" onClick={() => pick.current?.showPicker()}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
                    </button>
                    <input ref={pick} type="date" className="picker" tabIndex={-1} aria-hidden="true" onChange={(e) => e.target.value && setFiled(toDisp(e.target.value))} />
                  </>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="ack">Ack. no.</label>
              <input id="ack" className="in" autoComplete="off" value={ack} disabled={!editable} onChange={(e) => setAck(e.target.value)} />
            </div>
          </div>
          {detail && detail.files.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              {detail.files.map((f) => (
                <div key={f.id} className="file">📎 {f.url ? <a className="nm" href={f.url} target="_blank" rel="noreferrer">{f.name}</a> : <span className="nm">{f.name}</span>}</div>
              ))}
            </div>
          )}
          <div className="cmbox">
            <input className="in" aria-label="Comment" placeholder="Add a comment" autoComplete="off" value={cm} onChange={(e) => setCm(e.target.value)} />
            <button type="button" className="clip" title="Attach files" aria-label="Attach files" disabled={busy} onClick={() => fileIn.current?.click()}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l8.6-8.6a3.7 3.7 0 015.2 5.2l-8.6 8.6a1.8 1.8 0 01-2.6-2.6l7.9-7.9" /></svg>
            </button>
            <input ref={fileIn} type="file" multiple hidden tabIndex={-1} onChange={(e) => upload(e.target.files)} />
          </div>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="bar" style={{ gap: 18 }}>
            {editable && <button ref={primaryBtn} className="btn" disabled={busy} onClick={() => run("submit")}>Submit</button>}
            {isDoer && sub.status === "not_started" && <button className="btn o" disabled={busy} onClick={() => run("start")}>Start work</button>}
            {(editable || (boss && !closed)) && <button className="btn q" disabled={busy} onClick={() => run("not_applicable")}>Not applicable</button>}
            {reviewing && <button ref={primaryBtn} className="btn" disabled={busy} onClick={() => run("approve")}>Approve</button>}
            {reviewing && <button className="btn o" disabled={busy} onClick={() => run("send_back")}>Send back</button>}
            {closed && (isRev || boss) && <button className="btn o" disabled={busy} onClick={() => run("reopen")}>Reopen</button>}
            {!editable && !reviewing && <button className="btn o" disabled={busy} onClick={() => run("comment")}>Add comment</button>}
            {primary && <span className="kbd">Tab to move · Enter to {primary}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
