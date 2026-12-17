"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Person } from "@/types";
import { todayIso } from "@/lib/utils/labels";
import { createSubproject } from "@/features/subprojects/subproject.actions";

// Add subprojects like rows in a sheet. It opens at the top of a project from "+ Add subproject"
// in the project's tool line. Type the name, Tab across, Enter adds. The due date is the browser's
// date field, starting at today (one click opens its calendar). Doer and reviewer carry down.
// Esc clears a half-typed row; on an empty row it closes.
export default function AddRow({ me, projectId, people, manager, onClose }: {
  me: string; projectId: string; people: Person[]; manager: string; onClose: () => void;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const doer0 = me !== manager && people.some((p) => p.id === me) ? me : people.find((p) => p.id !== manager)?.id ?? "";
  const rev0 = people.some((p) => p.id === manager) && manager !== doer0 ? manager : people.find((p) => p.id !== doer0)?.id ?? "";
  const [f, setF] = useState({ name: "", due: todayIso(), doer: doer0, reviewer: rev0 });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const add = () => {
    if (busy) return;
    if (!f.name.trim()) { setMsg({ ok: false, text: "Type a name first." }); nameRef.current?.focus(); return; }
    if (!f.due) { setMsg({ ok: false, text: "Pick a due date." }); return; }
    if (!f.doer || !f.reviewer) { setMsg({ ok: false, text: "Pick a doer and a reviewer." }); return; }
    if (f.doer === f.reviewer) { setMsg({ ok: false, text: "The doer and reviewer must be different people." }); return; }
    start(async () => {
      const r = await createSubproject(projectId, f.name, "statutory", f.due, f.doer, f.reviewer);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setMsg({ ok: true, text: `Added ${f.name.trim()}.` });
      setF({ ...f, name: "" });
      router.refresh();
      nameRef.current?.focus();
    });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); add(); }
    if (e.key === "Escape") { if (f.name) { setF({ ...f, name: "" }); setMsg(null); } else onClose(); }
  };

  return (
    <div className="addrow" onKeyDown={onKey}>
      <div className="cells">
        <input ref={nameRef} autoFocus className="cell" aria-label="New subproject name" placeholder="New subproject" autoComplete="off" value={f.name} onChange={set("name")} />
        <input type="date" className="cell datef" aria-label="Due date" value={f.due} onChange={set("due")} />
        <select className="cell" aria-label="Doer" value={f.doer} onChange={set("doer")}>{!f.doer && <option value="">Pick a doer</option>}{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
        <select className="cell" aria-label="Reviewer" value={f.reviewer} onChange={set("reviewer")}>{!f.reviewer && <option value="">Pick a reviewer</option>}{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
        <button className="cell add" onClick={add} disabled={busy}>Add</button>
        <button className="cell x2" onClick={onClose} aria-label="Close the new row" title="Close">&times;</button>
      </div>
      {msg && (
        <div className={msg.ok ? "sm" : "err"} role={msg.ok ? "status" : "alert"} style={{ padding: "6px 14px 8px", fontSize: 13 }}>{msg.text}</div>
      )}
    </div>
  );
}
