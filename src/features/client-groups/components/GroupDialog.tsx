"use client";
import { useState, useTransition } from "react";
import { createGroup, editGroup } from "@/features/client-groups/group.actions";
import { CLIENT_CATEGORIES, isCurrentCategory } from "@/config/statuses";

// The group pop-up. New: the number is automatic, so only a name and a client category.
// Edit: the same two fields; the number never changes. A group with an old category must pick a new one.
export default function GroupDialog({ onClose, onCreated, initialName = "", group }: {
  onClose: () => void; onCreated: (id: string) => void; initialName?: string;
  group?: { id: string; code: string; name: string; category: string };
}) {
  const [name, setName] = useState(group?.name ?? initialName);
  const [cat, setCat] = useState(group && isCurrentCategory(group.category) ? group.category : "");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const save = () =>
    start(async () => {
      if (group) {
        const r = await editGroup(group.id, name, cat);
        if (!r.ok) return setErr(r.error);
        onCreated(group.id);
      } else {
        const r = await createGroup(name, cat);
        if (!r.ok) return setErr(r.error);
        onCreated(r.id!);
      }
    });
  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="ng-t">
        <div className="hd">
          <div><h2 id="ng-t">{group ? "Edit group" : "New group"}</h2>
            <div className="sm">{group ? `Group ${group.code}. The number does not change.` : "The group number is given automatically"}</div></div>
          <button className="x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form className="bd stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div><label htmlFor="gn">Group name</label><input id="gn" className="in" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="For example Kaveri Foods" required /></div>
          <div><label htmlFor="gc">Client category</label>
            <select id="gc" className="in" value={cat} onChange={(e) => setCat(e.target.value)} required>
              <option value="" disabled>Pick a category</option>
              {CLIENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            {group && !isCurrentCategory(group.category) && <p className="sm" style={{ marginTop: 6 }}>Now: {group.category}. Pick one of the new categories.</p>}
          </div>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="bar"><button className="btn" disabled={busy}>{group ? "Save" : "Create group"}</button><button type="button" className="btn o" onClick={onClose}>Cancel</button></div>
        </form>
      </div>
    </div>
  );
}
