"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

// Dropdown to choose which teams to look at. Up to three are shown side by side.
export default function TeamPicker({ teams, selected }: { teams: { id: string; name: string }[]; selected: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(selected);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const go = (ids: string[]) => { setSel(ids); router.push(`/teams?t=${ids.join(",")}`); };
  const toggle = (id: string) => {
    const next = sel.includes(id) ? sel.filter((x) => x !== id) : sel.length < 3 ? [...sel, id] : sel;
    if (next.length) go(next);
  };
  const label = teams.filter((t) => sel.includes(t.id)).map((t) => t.name).join(", ") || "Choose teams";
  return (
    <div className="picker2" ref={ref}>
      <button className="btn o" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>
        {label} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="menu" role="group" aria-label="Teams">
          {teams.map((t) => (
            <label key={t.id} title={!sel.includes(t.id) && sel.length >= 3 ? "Up to 3 teams at once" : undefined}>
              <input type="checkbox" checked={sel.includes(t.id)} disabled={!sel.includes(t.id) && sel.length >= 3} onChange={() => toggle(t.id)} />
              {t.name}
            </label>
          ))}
          <div className="sm" style={{ padding: "6px 10px" }}>Pick up to 3 to see side by side.</div>
        </div>
      )}
    </div>
  );
}
