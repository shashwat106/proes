"use client";
import { useEffect, useState } from "react";
import { projectLog, type LogLine } from "@/features/activity-log/activity-log.actions";
import LogLines from "@/features/activity-log/components/LogLines";

// "Activity log" on a project (its page, and its band on Subprojects): two tabs, Project log and Subproject log.
export default function ProjectLogButton({ id, code, name, small }: { id: string; code: number | string; name: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"project" | "subs">("project");
  const [data, setData] = useState<{ project: LogLine[]; subs: LogLine[]; more: boolean } | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  const show = () => {
    setOpen(true); setErr(""); setData(null);
    projectLog(id).then(setData, () => setErr("The log could not be read. Try again."));
  };
  const list = data ? (tab === "project" ? data.project : data.subs) : [];
  return (
    <>
      <button type="button" className={small ? "lnk logb" : "btn o"} onClick={show} aria-label={small ? `Activity log of ${name}` : undefined}>Activity log</button>
      {open && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="dlg wide" role="dialog" aria-modal="true" aria-labelledby={`lg-${id}`}>
            <div className="hd">
              <div><h2 id={`lg-${id}`}>Activity log</h2><div className="sm"><span className="code">{code}</span> {name}</div></div>
              <button className="x" aria-label="Close" onClick={() => setOpen(false)}>×</button>
            </div>
            <div className="bd stack" style={{ gap: 12 }}>
              <nav className="wtabs" aria-label="Which log">
                {([["project", "Project log"], ["subs", "Subproject log"]] as const).map(([k, label]) => (
                  <a key={k} href="#" className={tab === k ? "on" : ""} aria-current={tab === k ? "page" : undefined}
                    onClick={(e) => { e.preventDefault(); setTab(k); }}>
                    {label} {data && <span className="bd">{(k === "project" ? data.project : data.subs).length}</span>}
                  </a>
                ))}
              </nav>
              {err ? <p className="err" role="alert">{err}</p>
                : !data ? <p className="sm">Loading…</p>
                : <LogLines lines={list} empty={tab === "project" ? "No changes to the project yet." : "No changes to its subprojects yet."} />}
              {data?.more && <p className="note">Showing the latest changes only. Older ones are kept.</p>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
