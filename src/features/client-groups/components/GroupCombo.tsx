"use client";
import { useId, useState } from "react";
import { groupNo } from "@/lib/utils/labels";

type Group = { id: string; code: number; name: string };

// A group picker you can type into: the list narrows by name or number (G-001) as you type.
// Arrow keys and Enter pick; Escape closes. With nothing matching, it offers to create the group.
export default function GroupCombo({ groups, value, onChange, onCreate, id }: {
  groups: Group[]; value: string; onChange: (id: string) => void; onCreate?: (name: string) => void; id?: string;
}) {
  const listId = useId();
  const picked = groups.find((g) => g.id === value);
  const [text, setText] = useState(picked?.name ?? "");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const q = text.trim().toLowerCase();
  const shown = !q || (picked && picked.name.toLowerCase() === q)
    ? groups
    : groups.filter((g) => g.name.toLowerCase().includes(q) || groupNo(g.code).toLowerCase().includes(q));
  const exact = groups.find((g) => g.name.toLowerCase() === q);
  const offerNew = !!onCreate && !!q && !exact;
  const total = shown.length + (offerNew ? 1 : 0);

  // Keep the shown text in step when a group is set from outside, e.g. one just created, whose name
  // arrives when the list refreshes. Typing clears the value, and that never wipes what was typed.
  const key = value ? `${value}|${picked?.name ?? ""}` : "";
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) { setLastKey(key); if (value) setText(picked?.name ?? ""); }

  const choose = (g: Group) => { onChange(g.id); setText(g.name); setOpen(false); };
  const act = (i: number) => {
    if (i < shown.length) choose(shown[i]);
    else if (offerNew) { setOpen(false); onCreate!(text.trim()); }
  };

  return (
    <div className="combo">
      <input id={id} className="in" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        autoComplete="off" placeholder="Type or pick a group" value={text}
        onFocus={(e) => { setOpen(true); e.target.select(); }}
        onChange={(e) => { setText(e.target.value); setOpen(true); setHi(0); if (value) onChange(""); }}
        onBlur={() => setTimeout(() => {
          setOpen(false);
          // Typed a group's exact name without picking it from the list: take it.
          if (!value && exact) choose(exact);
        }, 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, total - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter" && open && total) { e.preventDefault(); act(hi); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      <svg className="combo-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      {open && total > 0 && (
        <ul id={listId} role="listbox" className="combo-list">
          {shown.map((g, i) => (
            <li key={g.id} role="option" aria-selected={g.id === value} className={i === hi ? "hi" : ""}
              onMouseDown={(e) => { e.preventDefault(); choose(g); }} onMouseEnter={() => setHi(i)}>
              <span>{g.name}</span><span className="sm">{groupNo(g.code)}</span>
            </li>
          ))}
          {offerNew && (
            <li role="option" aria-selected={false} className={`new ${hi === shown.length ? "hi" : ""}`}
              onMouseDown={(e) => { e.preventDefault(); act(shown.length); }} onMouseEnter={() => setHi(shown.length)}>
              + Create group &ldquo;{text.trim()}&rdquo;
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
