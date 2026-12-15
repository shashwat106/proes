"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Sub } from "@/lib/data";
import { fd, isLate } from "@/lib/labels";
import { changeDue } from "@/app/actions";

// The due date, edited in place like a spreadsheet cell: click it, pick a date,
// Enter (or clicking away) saves, Esc puts it back. No pop-up.
export default function DueCell({ sub, canChange, long = false, width }: { sub: Sub; canChange: boolean; long?: boolean; width?: number }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [due, setDue] = useState(sub.due);
  const [err, setErr] = useState("");
  // The saved date, so an open pop-up shows the new date straight away.
  const [saved, setSaved] = useState(sub.due);
  const late = isLate({ ...sub, due: saved });
  const label = late ? (long ? `Overdue, ${fd(saved)}` : "Overdue") : `Due ${fd(saved)}`;

  if (!canChange) return <span className={late ? "red" : "sm"} style={{ width }}>{label}</span>;

  const save = () =>
    start(async () => {
      if (!due || due === saved) { setDue(saved); setEditing(false); return; }
      const r = await changeDue(sub.id, due);
      if (!r.ok) { setErr(r.error); return; }
      setErr(""); setSaved(due); setEditing(false);
      router.refresh();
    });

  if (!editing) {
    return (
      <button className={`duebtn ${late ? "red" : "sm"}`} style={{ width }} aria-label={`${label}, change due date`} title="Change due date"
        onClick={() => { setDue(saved); setErr(""); setEditing(true); }}>{label}</button>
    );
  }
  return (
    <span style={{ width, display: "inline-flex", flexDirection: "column" }}>
      <input type="date" className="duein" aria-label="Due date" autoFocus value={due} disabled={busy}
        onChange={(e) => setDue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); save(); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setDue(saved); setErr(""); setEditing(false); }
        }} />
      {err && <span className="err" role="alert" style={{ fontSize: 12 }}>{err}</span>}
    </span>
  );
}
