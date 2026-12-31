"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { FEEDBACK_LIMITS } from "@/config/business-rules";
import { IMPACT, reportNo, type Impact, type Kind } from "../feedback.model";
import { sendFeedback } from "../feedback.send";
import { PICTURE_TYPES, pictureProblem, removeShots, uploadShots } from "../feedback.upload";

type Shot = { file: File; url: string };

// "Report a problem", in the top bar of every page and on the "could not load" screen. The form opens over the page,
// so the page goes with the report. What was typed stays if the form is closed by accident; sending clears it.
export default function ReportButton({ errorRef = null, className, children }: { errorRef?: string | null; className: string; children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("problem");
  const [body, setBody] = useState("");
  const [impact, setImpact] = useState<Impact>("small");
  const [shots, setShots] = useState<Shot[]>([]);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState<number | null>(null);
  const [busy, start] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const words = useRef<HTMLTextAreaElement>(null);

  // After sending, the lists behind the form are read again, but only once the number has been seen.
  const close = () => { if (sent) router.refresh(); setOpen(false); setErr(""); setSent(null); opener.current?.focus(); };
  const add = (files: Iterable<File>) => {
    setErr("");
    const next = [...shots];
    for (const file of files) {
      const bad = next.length >= FEEDBACK_LIMITS.files ? `At most ${FEEDBACK_LIMITS.files} screenshots.` : pictureProblem(file);
      if (bad) { setErr(bad); break; }
      next.push({ file, url: URL.createObjectURL(file) });
    }
    setShots(next);
  };
  const drop = (s: Shot) => { URL.revokeObjectURL(s.url); setShots(shots.filter((x) => x !== s)); };

  // A screenshot can be pasted anywhere while the form is open. Pasting text into the box works as usual.
  const paste = useRef(add);
  useEffect(() => { paste.current = add; });
  useEffect(() => {
    if (!open) return;
    const on = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) { e.preventDefault(); paste.current(files); }
    };
    window.addEventListener("paste", on);
    return () => window.removeEventListener("paste", on);
  }, [open]);

  const send = () =>
    start(async () => {
      setErr("");
      if (!body.trim()) { setErr("Write what happened first."); words.current?.focus(); return; }
      let paths: string[] = [];
      try {
        const up = await uploadShots(shots.map((s) => s.file));
        if (!up.ok) return setErr(up.error);
        paths = up.paths;
        const r = await sendFeedback({
          kind, body, impact, errorRef, paths,
          page: window.location.pathname + window.location.search, screen: `${window.innerWidth} × ${window.innerHeight}`,
        });
        if (!r.ok) { await removeShots(paths); return setErr(r.error); }
        shots.forEach((s) => URL.revokeObjectURL(s.url));
        setBody(""); setShots([]); setKind("problem"); setImpact("small"); setSent(r.data);
      } catch {
        await removeShots(paths).catch(() => {});
        setErr("The report could not be sent. Check your connection and try again.");
      }
    });

  return (
    <>
      <button ref={opener} type="button" className={className} onClick={() => setOpen(true)} aria-label="Report a problem" title="Report a problem">{children}</button>
      {open && createPortal(
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="fb-t">
            <div className="hd">
              <h2 id="fb-t">{sent ? "Thank you" : "Report a problem"}</h2>
              <button type="button" className="x" aria-label="Close" onClick={close}>×</button>
            </div>
            {sent ? (
              <div className="bd stack" style={{ gap: 16 }}>
                <p role="status" style={{ margin: 0 }}>Your report is {reportNo(sent)}.</p>
                <div className="bar"><button type="button" className="btn" autoFocus onClick={close}>Close</button><Link className="btn o" href="/feedback" onClick={close}>See your reports</Link></div>
              </div>
            ) : (
              <form className="bd stack fbf" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <div className="seg" role="group" aria-label="Kind of report">
                  <button type="button" className={kind === "problem" ? "on" : ""} aria-pressed={kind === "problem"} onClick={() => setKind("problem")}>Something is broken</button>
                  <button type="button" className={kind === "suggestion" ? "on" : ""} aria-pressed={kind === "suggestion"} onClick={() => setKind("suggestion")}>Suggestion</button>
                </div>
                <div>
                  <label htmlFor="fb-b">{kind === "problem" ? "What went wrong?" : "What would you change?"}</label>
                  <textarea id="fb-b" ref={words} className="in" rows={3} autoFocus maxLength={FEEDBACK_LIMITS.letters} value={body} onChange={(e) => setBody(e.target.value)}
                    placeholder={kind === "problem" ? "What did you do, and what happened?" : "What would make this easier?"} />
                </div>
                <div>
                  <span className="lb">Screenshots</span>
                  <div className="shots" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}>
                    {shots.map((s, i) => (
                      <span className="shot" key={s.url}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- a picture still on this computer */}
                        <img src={s.url} alt={`Screenshot ${i + 1}`} />
                        <button type="button" aria-label={`Remove screenshot ${i + 1}`} onClick={() => drop(s)}>×</button>
                      </span>
                    ))}
                    {shots.length < FEEDBACK_LIMITS.files && <>
                      <span className="sm">Paste with Ctrl+V, or drop here</span>
                      <button type="button" className="btn o s" onClick={() => picker.current?.click()}>Choose file</button>
                    </>}
                    <input ref={picker} type="file" accept={PICTURE_TYPES} multiple hidden aria-label="Choose screenshots" onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
                  </div>
                </div>
                {kind === "problem" && (
                  <div><label htmlFor="fb-i">Can you still work?</label>
                    <select id="fb-i" className="in" value={impact} onChange={(e) => setImpact(e.target.value as Impact)}>
                      {(Object.keys(IMPACT) as Impact[]).map((k) => <option key={k} value={k}>{IMPACT[k][0]}</option>)}
                    </select></div>
                )}
                <p className="sm" style={{ margin: 0 }}>Your name, this page and your browser are sent with it.</p>
                {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
                <div className="bar"><button className="btn" disabled={busy}>{busy ? "Sending…" : "Send report"}</button><Link className="lnk" href="/feedback" onClick={close}>Your reports</Link></div>
              </form>
            )}
          </div>
        </div>, document.body)}
    </>
  );
}
