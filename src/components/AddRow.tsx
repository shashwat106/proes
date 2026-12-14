"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Person } from "@/lib/data";
import { createSubproject } from "@/app/actions";

// Add subprojects like rows in a sheet: type in the blank row under a project, Tab across,
// Enter adds it. Type, doer and reviewer carry down to the next row; name and due clear.
// Team members only see their own team in the lists (the database checks this too).

// Due accepts 20-1, 20/01, 20.1.27 or 20-01-2027. With no year, the next such date from today.
const parseDue = (t: string): string | null => {
  const m = t.trim().match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/);
  if (!m) return null;
  const d = +m[1], mo = +m[2];
  const now = new Date();
  let y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : now.getFullYear();
  if (!m[3] && new Date(y, mo - 1, d) < new Date(now.getFullYear(), now.getMonth(), now.getDate())) y += 1;
  const dt = new Date(y, mo - 1, d);
  if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

// Starts with you as doer and the team's manager as reviewer; a manager starts with a member as doer.
export default function AddRow({ me, projectId, people, manager }: { me: string; projectId: string; people: Person[]; manager: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const doer0 = me !== manager && people.some((p) => p.id === me) ? me : people.find((p) => p.id !== manager)?.id ?? "";
  const rev0 = people.some((p) => p.id === manager) && manager !== doer0 ? manager : people.find((p) => p.id !== doer0)?.id ?? "";
  const [f, setF] = useState({ name: "", due: "", category: "statutory", doer: doer0, reviewer: rev0 });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const plusRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); setF({ ...f, name: "", due: "" }); setMsg(null); setTimeout(() => plusRef.current?.focus()); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const add = () => {
    if (busy) return;
    if (!f.name.trim()) { setMsg({ ok: false, text: "Type a name first." }); nameRef.current?.focus(); return; }
    const due = parseDue(f.due);
    if (!due) { setMsg({ ok: false, text: "Type the due date as DD-MM or DD-MM-YYYY." }); return; }
    start(async () => {
      const r = await createSubproject(projectId, f.name, f.category, due, f.doer, f.reviewer);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setMsg({ ok: true, text: `Added ${f.name.trim()}.` });
      setF({ ...f, name: "", due: "" });
      router.refresh();
      // Back to the name cell for the next row.
      nameRef.current?.focus();
    });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); add(); }
    // Esc clears a half-typed row; on an empty row it closes the entry row.
    if (e.key === "Escape") { if (f.name || f.due) { setF({ ...f, name: "", due: "" }); setMsg(null); } else close(); }
  };

  if (!open) {
    return (
      <button ref={plusRef} className="addbtn" onClick={() => setOpen(true)}>
        <span className="plus" aria-hidden="true">+</span> Add subproject
      </button>
    );
  }

  return (
    <div className="addrow" onKeyDown={onKey}>
      <div className="cells">
        <input ref={nameRef} autoFocus className="cell" aria-label="New subproject name" placeholder="+ New subproject" autoComplete="off" value={f.name} onChange={set("name")} />
        <input className="cell" aria-label="Due date" placeholder="Due DD-MM" autoComplete="off" inputMode="numeric" value={f.due} onChange={set("due")} />
        <select className="cell" aria-label="Type" value={f.category} onChange={set("category")}>
          <option value="statutory">Statutory</option><option value="non_statutory">Non-statutory</option><option value="meeting">Meeting</option>
        </select>
        <select className="cell" aria-label="Doer" value={f.doer} onChange={set("doer")}>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
        <select className="cell" aria-label="Reviewer" value={f.reviewer} onChange={set("reviewer")}>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
        <button className="cell add" onClick={add} disabled={busy}>Add</button>
        <button className="cell x2" onClick={close} aria-label="Close the new row" title="Close">&times;</button>
      </div>
      {(msg || f.name) && (
        <div className={msg && !msg.ok ? "err" : "sm"} role={msg && !msg.ok ? "alert" : "status"} style={{ padding: "6px 14px 8px", fontSize: 13 }}>
          {msg?.text ?? "Tab to move · Enter to add · Esc to clear"}
        </div>
      )}
    </div>
  );
}
