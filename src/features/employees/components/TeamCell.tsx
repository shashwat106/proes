"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setInTeam } from "@/features/employees/employee.actions";
import { type P, type T, type M, teamsOf } from "@/features/employees/employee.model";

// The Team cell of the people table, edited where it is shown:
// - admin: "All teams", not editable (admins are in every team);
// - everyone else (team member, senior, partner): any number of teams, ticked one by one; each tick saves.
export default function TeamCell({ person, teams, members, disabled, onMsg }: {
  person: P; teams: T[]; members: M[]; disabled: boolean; onMsg: (m: string) => void;
}) {
  const router = useRouter();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [busy, start] = useTransition();
  const mine = teamsOf(person, teams, members);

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
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(at ? null : { top: r.bottom + 4, left: r.left }); }}>
        <span>{label || "Unassigned"}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {at && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 25 }} onMouseDown={() => setAt(null)} onWheel={() => setAt(null)} />
          <div className="menu" role="group" aria-label={`Team for ${person.full_name}`} style={{ position: "fixed", top: at.top, left: at.left, right: "auto", zIndex: 26 }}
            onKeyDown={(e) => { if (e.key === "Escape") setAt(null); }}>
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
