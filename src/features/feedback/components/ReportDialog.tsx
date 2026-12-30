"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deviceLabel } from "@/lib/utils/device";
import { IMPACT, pageLabel, reportNo, statusLabels, type FeedbackStatus, type Report } from "../feedback.model";
import { handleFeedback } from "../feedback.actions";
import { shotLinks } from "../feedback.upload";

// One report. The person who sent it and the admin read it, with its status and reply. Only the developers change it:
// status, reply, and what goes in the fix file (a text without client details, and each screenshot on its own).
export default function ReportDialog({ report: r, all, canHandle, when, onClose }: { report: Report; all: boolean; canHandle: boolean; when: string; onClose: () => void }) {
  const router = useRouter();
  const [links, setLinks] = useState<Record<string, string> | "error" | null>(null);
  const [status, setStatus] = useState<FeedbackStatus>(r.status);
  const [reply, setReply] = useState(r.reply ?? "");
  const [ready, setReady] = useState(r.ready);
  const [devText, setDevText] = useState(r.dev_text ?? r.body);
  const [cleared, setCleared] = useState(() => r.files.filter((f) => f.cleared).map((f) => f.id));
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  useEffect(() => { shotLinks(r.files.map((f) => f.storage_path)).then(setLinks, () => setLinks("error")); }, [r.files]);

  const save = () =>
    start(async () => {
      setErr("");
      const res = await handleFeedback(r.id, { status, reply, ready, devText, cleared });
      if (!res.ok) return setErr(res.error);
      router.refresh();
      onClose();
    });
  const labels = statusLabels(r.kind);
  const facts = [r.kind === "suggestion" ? "Suggestion" : r.impact && IMPACT[r.impact][1], pageLabel(r.page), r.project && `Project ${r.project}`,
    deviceLabel(r.device), r.screen, r.error_ref && `Error ${r.error_ref}`].filter(Boolean).join(" · ");

  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="dlg fbd" role="dialog" aria-modal="true" aria-labelledby="fr-t">
        <div className="hd">
          <div><h2 id="fr-t">{reportNo(r.id)}</h2><div className="sm">{all ? `${r.person?.full_name ?? "Unknown"}, ` : ""}{when}</div></div>
          <button type="button" className="x" aria-label="Close" autoFocus onClick={onClose}>×</button>
        </div>
        <form className="bd stack fbf" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <p className="fbody">{r.body}</p>
          {r.files.length > 0 && (
            <div className="shots big">
              {links === "error" && <span className="err">The screenshots could not load. Close this and try again.</span>}
              {r.files.map((f, i) => {
                const url = links && links !== "error" ? links[f.storage_path] : undefined;
                return (
                  <span className="shotc" key={f.id}>
                    {url
                      // eslint-disable-next-line @next/next/no-img-element -- a private picture behind a short-lived link
                      ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Screenshot ${i + 1}, opens full size`} /></a>
                      : links !== "error" && <span className="ph" aria-hidden="true" />}
                    {canHandle && <label className="ckl"><input type="checkbox" checked={cleared.includes(f.id)}
                      onChange={(e) => setCleared(e.target.checked ? [...cleared, f.id] : cleared.filter((x) => x !== f.id))} />No client details</label>}
                  </span>
                );
              })}
            </div>
          )}
          <p className="sm" style={{ margin: 0 }}>{facts}</p>
          {canHandle ? <>
            <div><label htmlFor="fr-s">Status</label>
              <select id="fr-s" className="in" value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus)}>
                {(Object.keys(labels) as FeedbackStatus[]).map((s) => <option key={s} value={s}>{labels[s]}</option>)}
              </select></div>
            <div><label htmlFor="fr-r">Reply to {r.person?.full_name ?? "the reporter"}</label>
              <textarea id="fr-r" className="in" rows={2} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} /></div>
            <div><label htmlFor="fr-d">Text for the fix file, without client names or fees</label>
              <textarea id="fr-d" className="in" rows={4} maxLength={4000} value={devText} onChange={(e) => setDevText(e.target.value)} />
              <label className="ckl" style={{ marginTop: 8 }}><input type="checkbox" checked={ready} onChange={(e) => setReady(e.target.checked)} />Checked: ready for the fix file</label></div>
            {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
            <div className="bar"><button className="btn" disabled={busy}>Save</button><button type="button" className="btn o" onClick={onClose}>Cancel</button></div>
          </> : <>
            <p style={{ margin: 0 }}><strong>{labels[r.status]}</strong></p>
            {r.reply && <div className="lc"><p style={{ whiteSpace: "pre-wrap" }}>{r.reply}</p></div>}
          </>}
        </form>
      </div>
    </div>
  );
}
