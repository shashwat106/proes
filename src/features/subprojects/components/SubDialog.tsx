"use client";
import { forThisHost } from "@/lib/database/host";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Person, Sub } from "@/types";
import { doers, reviewers } from "@/lib/utils/positions";
import { actOnSubproject, reassignSubproject, subprojectDetail } from "@/features/subprojects/subproject.actions";
import { firstName, fd, whenDue, todayIso, firmDate, NONE } from "@/lib/utils/labels";
import DueCell from "@/features/subprojects/components/DueCell";
import StatusTag from "@/components/ui/StatusTag";
import { uploadProof } from "@/features/attachments/attachment.upload";
import { checkSendBack } from "@/features/subprojects/subproject.validation";
import { subprojectLog, type LogLine } from "@/features/activity-log/activity-log.actions";
import LogLines from "@/features/activity-log/components/LogLines";

type Detail = Awaited<ReturnType<typeof subprojectDetail>>;
const AUTO = ["Started", "Submitted for review", "Approved", "Reopened"];

// Date filed is kept as DD-MM-YYYY text (or "NA"); the field is the browser's own date picker.
const toDisp = (iso: string) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : "");
const toIso = (d: string) => {
  const m = d.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};
const Person = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
);
const Check = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="8" r="4" /><path d="M2 21a8 8 0 0 1 13.5-5.8" /><path d="m16 19 2 2 4-4" /></svg>
);

// The current doer or reviewer may not be in the pick list (access off, leaving, another team). They are still
// shown as they are, as a choice that cannot be picked again, so the box never shows someone else by mistake.
const withCurrent = (people: Person[], cur: Person | null) =>
  cur && !people.some((p) => p.id === cur.id) ? [{ ...cur, off: true }, ...people] : people;

export default function SubDialog({
  sub, me, boss, people, onClose, viewOnly = false, waiting = false,
}: { sub: Sub; me: string; boss: boolean; people: Person[]; onClose: () => void; viewOnly?: boolean; waiting?: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const isDoer = sub.doer?.id === me;
  const isRev = sub.reviewer?.id === me;
  const editable = isDoer && ["not_started", "in_progress"].includes(sub.status);
  const reviewing = isRev && sub.status === "submitted";
  const closed = sub.status === "closed";
  // Anyone in the team can change open work (decision 0011); the database checks it again.
  const canAssign = !viewOnly && !waiting && !closed;
  // The doer list is the team's members and seniors, the reviewer list its seniors and partners.
  const doerOpts = withCurrent(doers(people), sub.doer);
  const revOpts = withCurrent(reviewers(people), sub.reviewer);
  // Date filed starts as today for the doer; it can be changed or cleared.
  const [filed, setFiled] = useState(sub.date_filed ?? (editable ? toDisp(todayIso()) : ""));
  const [ack, setAck] = useState(sub.ack_no ?? "");
  const [cm, setCm] = useState("");
  const [doer, setDoer] = useState(sub.doer?.id ?? "");
  const [rev, setRev] = useState(sub.reviewer?.id ?? "");
  const fileIn = useRef<HTMLInputElement>(null);
  const primaryBtn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // This subproject's own Activity log (review P1-19), read when asked for.
  const [log, setLog] = useState<LogLine[] | null | "error">(null);
  const [logOpen, setLogOpen] = useState(false);
  const toggleLog = () => {
    if (logOpen) return setLogOpen(false);
    setLogOpen(true); setLog(null);
    subprojectLog(sub.id).then(setLog, () => setLog("error"));
  };

  // Where the cursor starts, fixed when the pop-up opens: the doer → Ack. no.;
  // the reviewer → the main button; anyone else → the comment box.
  const [startAt] = useState(() => editable ? "#ack" : reviewing ? null : "input[aria-label='Comment']");
  useEffect(() => {
    subprojectDetail(sub.id).then(setDetail);
    if (startAt) box.current?.querySelector<HTMLInputElement>(startAt)?.focus();
    else primaryBtn.current?.focus();
  }, [sub.id, startAt]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const run = (action: string) =>
    start(async () => {
      setErr("");
      if (action === "send_back") { const bad = checkSendBack(cm); if (bad) { setErr(bad); box.current?.querySelector<HTMLInputElement>("input[aria-label='Comment']")?.focus(); return; } }
      const r = await actOnSubproject(sub.id, action, ack, filed, cm);
      if (!r.ok) return setErr(r.error);
      router.refresh();
      if (action === "comment") { setCm(""); setDetail(await subprojectDetail(sub.id)); } else onClose();
    });

  // Each pick saves at once; a refused pick goes back to what it was.
  const pickPerson = (role: "doer" | "reviewer", id: string) =>
    start(async () => {
      if (!id) return;
      setErr("");
      const was = role === "doer" ? doer : rev;
      if (role === "doer") setDoer(id); else setRev(id);
      const r = await reassignSubproject(sub.id, role === "doer" ? id : null, role === "reviewer" ? id : null);
      if (!r.ok) { setErr(r.error); if (role === "doer") setDoer(was); else setRev(was); return; }
      router.refresh();
    });

  const upload = (files: FileList | null) =>
    start(async () => {
      if (!files?.length) return;
      setErr("");
      const picked = Array.from(files);
      if (fileIn.current) fileIn.current.value = ""; // so the same file can be picked again after a problem
      const { saved, error } = await uploadProof(sub.id, picked);
      if (error) setErr(error);
      if (!saved) return;
      // Uploading proof is the start of the work: Not started becomes In progress.
      if (isDoer && sub.status === "not_started") {
        const s2 = await actOnSubproject(sub.id, "start", ack, filed, "");
        if (s2.ok) router.refresh();
      }
      setDetail(await subprojectDetail(sub.id));
      // Uploaded: the next Enter submits.
      if (!error) primaryBtn.current?.focus();
    });

  const primary = editable ? "submit" : reviewing ? "approve" : null;
  const onEnter = (e: React.KeyboardEvent) => {
    // Enter in a text field runs the main action. On a button (the paperclip included) Enter presses that button.
    const t = e.target as HTMLInputElement;
    if (e.key === "Enter" && primary && t.tagName === "INPUT" && t.type !== "file") { e.preventDefault(); run(primary); }
  };
  // Only the latest comment shows; hovering or focusing it shows the whole history (decision 0012).
  const notes = detail?.comments.filter((c) => !AUTO.includes(c.body)) ?? [];
  const note = notes[notes.length - 1];
  // Work back in progress whose latest comment is the reviewer's was sent back: show it in the warning colour.
  const sentBack = !!note && sub.status === "in_progress" && !!sub.reviewer && note.who === sub.reviewer.full_name;
  const w = whenDue(sub.due, sub.status);
  const nameOf = (id: string) => people.find((p) => p.id === id)?.full_name ?? (id === sub.doer?.id ? sub.doer?.full_name : sub.reviewer?.full_name) ?? NONE;

  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t" ref={box} onKeyDown={onEnter}>
        <div className="hd">
          <div>
            <h2 id="dlg-t">{sub.name}</h2>
            <div className="sm"><span>{sub.project.client.name}</span><span>{sub.code}</span></div>
            <div className="chips2">
              <StatusTag status={sub.status} />
              <span className={`chip2 ${w.tone === "late" ? "late" : w.tone === "today" ? "tdy" : ""}`}>
                <span style={{ marginRight: "0.3em" }}>Due</span>
                {canAssign ? <DueCell key={sub.due} sub={sub} canChange /> : w.text}
                {w.note && `, ${w.note.toLowerCase()}`}
              </span>
            </div>
          </div>
          <button className="x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="bd stack" style={{ gap: 14 }}>
          <div className="pp">
            <label className="pi" title="Doer"><Person /><span className="sr">Doer</span>
              {canAssign
                ? <select value={doer} disabled={busy} onChange={(e) => pickPerson("doer", e.target.value)}>{!doer && <option value="">Pick a doer</option>}{doerOpts.map((p) => <option key={p.id} value={p.id} disabled={"off" in p}>{p.full_name}{"off" in p ? " (can't be given work)" : ""}</option>)}</select>
                : <b>{nameOf(doer)}</b>}
            </label>
            <span aria-hidden="true" style={{ color: "var(--mut)" }}>→</span>
            <label className="pi" title="Reviewer"><Check /><span className="sr">Reviewer</span>
              {canAssign
                ? <select value={rev} disabled={busy} onChange={(e) => pickPerson("reviewer", e.target.value)}>{!rev && <option value="">Pick a reviewer</option>}{revOpts.map((p) => <option key={p.id} value={p.id} disabled={"off" in p}>{p.full_name}{"off" in p ? " (can't be given work)" : ""}</option>)}</select>
                : <b>{nameOf(rev)}</b>}
            </label>
          </div>
          {note && (
            <div className={`lc ${sentBack ? "bk" : ""}`} tabIndex={notes.length > 1 ? 0 : undefined} aria-label={notes.length > 1 ? `Latest of ${notes.length} comments. Focus to see all.` : undefined}>
              <p><strong>{firstName(note.who)}</strong> <span className="sm">{fd(firmDate(note.at))}</span></p>
              <p>{note.body}</p>
              {notes.length > 1 && (
                <>
                  <span className="hi" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 12a9 9 0 103-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg>{notes.length}
                  </span>
                  <div className="pop" role="list">
                    {[...notes].reverse().map((c, k) => (
                      <div key={k} role="listitem"><strong>{firstName(c.who)}</strong> <span className="sm">{fd(firmDate(c.at))}</span><br />{c.body}</div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          <div className="grid" style={{ gap: 12 }}>
            <div>
              <label htmlFor="fil">Date filed</label>
              {filed === "NA" || !editable
                ? <input id="fil" className="in" value={filed} disabled readOnly />
                : <input id="fil" type="date" className="in datef" value={toIso(filed)} max={todayIso()} onChange={(e) => setFiled(toDisp(e.target.value))} />}
            </div>
            <div>
              <label htmlFor="ack">Ack. no.</label>
              <input id="ack" className="in" autoComplete="off" value={ack} disabled={!editable} onChange={(e) => setAck(e.target.value)} />
            </div>
          </div>
          {detail && detail.files.length > 0 && (
            <div className="stack" style={{ gap: 6 }}>
              {detail.files.map((f) => (
                <div key={f.id} className="file"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11.5-8.8 8.8a5.6 5.6 0 0 1-7.9-7.9l8.8-8.8a3.7 3.7 0 0 1 5.3 5.3l-8.9 8.8a1.9 1.9 0 0 1-2.6-2.6l8.1-8.2" /></svg>{f.url ? <a className="nm" href={forThisHost(f.url)} target="_blank" rel="noreferrer">{f.name}</a> : <span className="nm">{f.name}</span>}</div>
              ))}
            </div>
          )}
          {!viewOnly && <div className="cmbox">
            <input className="in" aria-label="Comment" placeholder={reviewing ? "Comment, or why you send it back" : "Add a comment"} autoComplete="off" value={cm} onChange={(e) => setCm(e.target.value)} />
            <button type="button" className="clip" title="Attach files" aria-label="Attach files" disabled={busy} onClick={() => fileIn.current?.click()}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l8.6-8.6a3.7 3.7 0 015.2 5.2l-8.6 8.6a1.8 1.8 0 01-2.6-2.6l7.9-7.9" /></svg>
            </button>
            <input ref={fileIn} type="file" multiple hidden tabIndex={-1} onChange={(e) => upload(e.target.files)} />
          </div>}
          <div><button type="button" className="lnk logb" aria-expanded={logOpen} onClick={toggleLog}>{logOpen ? "Hide activity log" : "Activity log"}</button></div>
          {logOpen && (log === "error" ? <p className="err" role="alert">The log could not be read. Try again.</p>
            : log === null ? <p className="sm">Loading…</p> : <LogLines lines={log} empty="No changes yet." compact />)}
          {err && <p className="err" role="alert">{err}</p>}
          {!viewOnly && <div className="bar" style={{ gap: 18 }}>
            {editable && <button ref={primaryBtn} className="btn" disabled={busy} onClick={() => run("submit")}>Submit for review</button>}
            {(editable || (boss && !closed)) && <button className="btn q" disabled={busy} onClick={() => run("not_applicable")}>Not applicable</button>}
            {reviewing && <button ref={primaryBtn} className="btn" disabled={busy} onClick={() => run("approve")}>Reviewed, close</button>}
            {reviewing && <button className="btn o" disabled={busy} onClick={() => run("send_back")}>Send back</button>}
            {closed && !waiting && (isRev || boss) && <button className="btn o" disabled={busy} onClick={() => run("reopen")}>Reopen</button>}
            {!editable && !reviewing && <button className="btn o" disabled={busy} onClick={() => run("comment")}>Add comment</button>}
          </div>}
        </div>
      </div>
    </div>
  );
}
