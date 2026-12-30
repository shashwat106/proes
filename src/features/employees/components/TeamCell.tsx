"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setInTeam } from "@/features/employees/employee.actions";
import { type P, type T, type M, teamsOf } from "@/features/employees/employee.model";

// The Team cell of the people table, edited where it is shown:
// - admin: "All teams", not editable (admins are in every team);
// - everyone else (team member, senior, partner): any number of teams, ticked one by one; each tick saves.
// The list always fits the screen (it scrolls inside itself) and closes when the page scrolls, so it can never
// be left standing under someone else's row. It also carries the person's name.
export default function TeamCell({ person, teams, members, disabled, onMsg }: {
  person: P; teams: T[]; members: M[]; disabled: boolean; onMsg: (m: string) => void;
}) {
  const router = useRouter();
  const [at, setAt] = useState<React.CSSProperties | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [busy, start] = useTransition();
  const mine = teamsOf(person, teams, members);
  useEffect(() => {
    if (!at) return;
    const close = (e: Event) => { if (!(e.target instanceof Node && menu.current?.contains(e.target))) setAt(null); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [at]);
  // Below the button, or above it (clear of the top bar) when there is more room there. Near the right edge of a
  // small screen it lines up with that edge instead of the button.
  const place = (button: HTMLElement): React.CSSProperties => {
    const r = button.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 16;
    const above = r.top - 64;
    const side = window.innerWidth - r.left < 420 ? { left: "auto", right: 8 } : { left: r.left };
    return below < 280 && above > below
      ? { top: "auto", bottom: window.innerHeight - r.top + 4, ...side, maxHeight: above }
      : { top: r.bottom + 4, ...side, maxHeight: below };
  };

  if (person.role === "admin") return <span className="sm">All teams</span>;
  const label = mine.map((t) => t.name).join(", ");
  if (disabled || !person.role) return <span className={label ? "" : "sm"}>{label || "Unassigned"}</span>;

  const isIn = (t: T) => members.some((m) => m.team_id === t.id && m.user_id === person.id);
  const toggle = (t: T, on: boolean) =>
    start(async () => {
      const r = await setInTeam(person.id, t.id, on);
      onMsg(r.ok ? `${person.full_name} ${on ? "added to" : "removed from"} ${t.name}.` : r.error);
      router.refresh();
    });

  return (
    <>
      <button className={`tcell ${label ? "" : "need"}`} aria-haspopup="true" aria-expanded={!!at}
        aria-label={`Team for ${person.full_name}: ${label || "unassigned"}, change`}
        title={label || undefined} onClick={(e) => setAt(at ? null : place(e.currentTarget))}>
        <span>{label || "Unassigned"}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {at && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 25 }} onMouseDown={() => setAt(null)} />
          <div ref={menu} className="menu" role="group" aria-label={`Team for ${person.full_name}`} style={{ position: "fixed", right: "auto", maxWidth: "calc(100vw - 16px)", zIndex: 26, overflowY: "auto", overscrollBehavior: "contain", ...at }}
            onKeyDown={(e) => { if (e.key === "Escape") setAt(null); }}>
            <p className="mwho">{person.full_name}</p>
            {teams.map((t, i) => (
              <label key={t.id}>
                <input type="checkbox" className="ck" checked={isIn(t)} disabled={busy} autoFocus={i === 0} onChange={(e) => toggle(t, e.target.checked)} />
                <span style={{ flex: 1 }}>{t.name}</span>
              </label>
            ))}
            {teams.length === 0 && <p className="mnote">No teams yet.</p>}
          </div>
        </>
      )}
    </>
  );
}
