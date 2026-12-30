"use client";
import { useEffect, useRef } from "react";

// The filter button on a project's band and its menu (Subprojects and My work). Opening it brings the whole menu
// into view; a click elsewhere, Escape, or opening another project's filter closes it.
export default function FilterMenu({ text, on, children }: { text: string; on: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    const away = (e: Event) => { const d = box.current; if (d?.open && !d.contains(e.target as Node)) d.open = false; };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("focusin", away); };
  }, []);
  return (
    <details className="fmenu" ref={box}
      onToggle={(e) => { if (e.currentTarget.open) menu.current?.scrollIntoView({ block: "nearest" }); }}
      onKeyDown={(e) => { const d = box.current; if (e.key === "Escape" && d?.open) { d.open = false; d.querySelector("summary")?.focus(); } }}>
      <summary className={`fbtn ${on ? "on" : ""}`} aria-label={`Filter subprojects${on ? `: ${text}` : ""}`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        {text}
      </summary>
      <nav className="menu" aria-label="Show subprojects" ref={menu}>{children}</nav>
    </details>
  );
}
