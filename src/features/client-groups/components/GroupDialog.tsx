"use client";
import { useState, useTransition } from "react";
import { createGroup } from "@/features/client-groups/group.actions";
import { CLIENT_CATEGORIES } from "@/config/statuses";

// The "New group" pop-up: the number is automatic, so only a name and a client category.
export default function GroupDialog({ onClose, onCreated, initialName = "" }: {
  onClose: () => void; onCreated: (id: string) => void; initialName?: string;
}) {
  const [name, setName] = useState(initialName);
  const [cat, setCat] = useState("Private limited company");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await createGroup(name, cat);
      if (!r.ok) return setErr(r.error);
      onCreated(r.id!);
    });
  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="ng-t">
        <div className="hd">
          <div><h2 id="ng-t">New group</h2><div className="sm">The group number is given automatically</div></div>
          <button className="x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form className="bd stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div><label htmlFor="gn">Group name</label><input id="gn" className="in" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="For example Kaveri Foods" /></div>
          <div><label htmlFor="gc">Client category</label>
            <select id="gc" className="in" value={cat} onChange={(e) => setCat(e.target.value)}>{CLIENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="bar"><button className="btn" disabled={busy}>Create group</button><button type="button" className="btn o" onClick={onClose}>Cancel</button></div>
        </form>
      </div>
    </div>
  );
}
