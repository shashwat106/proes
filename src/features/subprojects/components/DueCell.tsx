"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Sub } from "@/types";
import { whenDue } from "@/lib/utils/labels";
import { changeDue } from "@/features/subprojects/subproject.actions";

// The due date, edited in place. The browser's own date field lies invisibly over the text,
// so one click opens its calendar (a page inside a frame may not open it from its own button).
// Picking a date saves it.
export default function DueCell({ sub, canChange }: { sub: Sub; canChange: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [saved, setSaved] = useState(sub.due);
  const [err, setErr] = useState("");
  const w = whenDue(saved, sub.status);
  const text = <span className={w.tone === "late" ? "red" : w.tone === "today" ? "today" : undefined} title={w.note || undefined} style={{ whiteSpace: "nowrap" }}>{w.text}</span>;
  if (!canChange) return text;

  const save = (due: string) =>
    start(async () => {
      if (!due || due === saved) return;
      const r = await changeDue(sub.id, due);
      if (!r.ok) { setErr(r.error); return; }
      setErr(""); setSaved(due);
      router.refresh();
    });

  return (
    <span>
      <label className="dwrap" title="Change due date">
        {text}
        <input type="date" className="dpick" value={saved} disabled={busy} aria-label={`Due ${w.text}${w.note ? `, ${w.note.toLowerCase()}` : ""}, change due date`}
          onChange={(e) => save(e.target.value)} />
      </label>
      {err && <span className="err" role="alert" style={{ display: "block", fontSize: 12 }}>{err}</span>}
    </span>
  );
}
