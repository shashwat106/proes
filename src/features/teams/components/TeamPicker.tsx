"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TEAMS_COOKIE } from "@/config/application";
import { showLoading } from "@/components/layout/show-loading";

// Remember the choice on this computer, so Teams opens the same way next time.
// Only team ids are stored; the server checks them against the teams this person may see.
export function remember(ids: string[]) {
  document.cookie = `${TEAMS_COOKIE.name}=${ids.join(",")}; path=/; max-age=${TEAMS_COOKIE.maxAgeSeconds}; samesite=lax`;
}

// Dropdown to choose which teams to look at. Up to three are shown side by side.
export default function TeamPicker({ teams, selected }: { teams: { id: string; name: string }[]; selected: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(selected);
  // The teams shown can also change from outside (a pick in the search at the top): follow them.
  const [was, setWas] = useState(selected.join(","));
  if (selected.join(",") !== was) { setWas(selected.join(",")); setSel(selected); }
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const go = (ids: string[]) => {
    setSel(ids);
    remember(ids);
    // Keep Open | Closed and the filter; the rest belongs to the teams being left.
    const keep = new URLSearchParams(window.location.search);
    const next = new URLSearchParams({ t: ids.join(",") });
    ["view", "show", "mine"].forEach((k) => { const v = keep.get(k); if (v) next.set(k, v); });
    showLoading(`/teams?${next}`);
    router.push(`/teams?${next}`);
  };
  const toggle = (id: string) => {
    const next = sel.includes(id) ? sel.filter((x) => x !== id) : sel.length < 3 ? [...sel, id] : sel;
    if (next.length) go(next);
  };
  const label = teams.filter((t) => sel.includes(t.id)).map((t) => t.name).join(", ") || "Choose teams";
  return (
    <div className="picker2" ref={ref}>
      <button className="btn o" aria-expanded={open} aria-haspopup="true" title={label} onClick={() => setOpen(!open)}>
        <span className="pktxt">{label}</span> <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="menu" role="group" aria-label="Teams">
          {teams.map((t) => (
            <div key={t.id} className="mrow">
              <label title={!sel.includes(t.id) && sel.length >= 3 ? "Up to 3 teams at once" : undefined}>
                <input type="checkbox" checked={sel.includes(t.id)} disabled={!sel.includes(t.id) && sel.length >= 3} onChange={() => toggle(t.id)} />
                {t.name}
              </label>
              <button className="only" onClick={() => { go([t.id]); setOpen(false); }} aria-label={`Show only ${t.name}`}>Only</button>
            </div>
          ))}
          <div className="sm" style={{ padding: "6px 10px" }}>Pick up to 3 to see side by side.</div>
        </div>
      )}
    </div>
  );
}
