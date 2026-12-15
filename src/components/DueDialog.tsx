"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Sub } from "@/lib/data";
import { changeDue } from "@/app/actions";

// A small pop-up that only changes the due date. Enter saves, Esc closes.
export default function DueDialog({ sub, onClose }: { sub: Sub; onClose: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [due, setDue] = useState(sub.due);
  const [err, setErr] = useState("");

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const save = () =>
    start(async () => {
      if (due === sub.due) return onClose();
      const r = await changeDue(sub.id, due);
      if (!r.ok) return setErr(r.error);
      router.refresh();
      onClose();
    });

  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dlg sm-dlg" role="dialog" aria-modal="true" aria-labelledby="due-t">
        <div className="hd">
          <div>
            <h2 id="due-t">Due date</h2>
            <div className="sm">{sub.name} · {sub.code}</div>
          </div>
          <button className="x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="bd stack" style={{ gap: 14 }}>
          <input type="date" className="in" aria-label="Due date" autoFocus value={due}
            onChange={(e) => setDue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />
          {err && <p className="err" role="alert">{err}</p>}
          <div className="bar"><button className="btn" disabled={busy || !due} onClick={save}>Save</button><button className="btn q" onClick={onClose}>Cancel</button></div>
        </div>
      </div>
    </div>
  );
}
