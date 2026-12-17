"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { renameSubproject } from "@/features/subprojects/subproject.actions";

// The subproject's name, renamed in place: click, type, Enter or clicking away saves, Esc puts it back.
// Anyone in the team can rename open work (the database checks it); otherwise the name opens the work.
export default function NameCell({ id, name, canChange, onOpen }: { id: string; name: string; canChange: boolean; onOpen: () => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(name);
  const [v, setV] = useState(name);
  const [err, setErr] = useState("");

  if (!canChange) return <button className="ecell nm" onClick={onOpen}>{saved}</button>;
  if (!editing) return <button className="ecell nm" title="Rename" onClick={() => { setV(saved); setErr(""); setEditing(true); }}>{saved}</button>;

  const save = () =>
    start(async () => {
      const n = v.trim();
      if (!n || n === saved) { setEditing(false); return; }
      const r = await renameSubproject(id, n);
      if (!r.ok) { setErr(r.error); return; }
      setSaved(n); setEditing(false);
      router.refresh();
    });

  return (
    <span style={{ display: "block" }}>
      <input className="ein" aria-label="Subproject name" autoFocus value={v} disabled={busy}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setV(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); save(); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEditing(false); }
        }} />
      {err && <span className="err" role="alert" style={{ fontSize: 12 }}>{err}</span>}
    </span>
  );
}
