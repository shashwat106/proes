"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTeam } from "@/features/teams/team.actions";
import { setMemberTeam } from "@/features/employees/employee.actions";
import { type P, type T, type M, teamsOf } from "@/features/employees/employee.model";

// The Team cell of the people table, edited where it is shown. What it offers follows the person's level:
// - partner or admin: "All teams", not editable (they are in every team);
// - team member: one team or Unassigned, picked from a list;
// - manager: any number of teams, ticked one by one. A team they lead stays ticked; its manager is changed on the Teams tab.
export default function TeamCell({ person, teams, members, disabled, onMsg }: {
  person: P; teams: T[]; members: M[]; disabled: boolean; onMsg: (m: string) => void;
}) {
  const router = useRouter();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [busy, start] = useTransition();
  const mine = teamsOf(person, teams, members);

  if (person.role === "partner" || person.role === "admin") return <span className="sm">All teams</span>;
  const label = mine.map((t) => t.name).join(", ");
  if (disabled || !person.role) return <span className={label ? "" : "sm"}>{label || "Unassigned"}</span>;

  const isIn = (t: T) => members.some((m) => m.team_id === t.id && m.user_id === person.id);
  const toggle = (t: T, on: boolean) =>
    start(async () => {
      const now = members.filter((m) => m.team_id === t.id).map((m) => m.user_id).filter((u) => u !== person.id);
      const r = await saveTeam(t.id, t.name, t.manager_id, on ? [...now, person.id] : now);
      onMsg(r.ok ? `${person.full_name} ${on ? "added to" : "removed from"} ${t.name}.` : r.error);
      router.refresh();
    });
  const pick = (t: T | null) =>
    start(async () => {
      setAt(null);
      const r = await setMemberTeam(person.id, t?.id ?? null);
      onMsg(r.ok ? (t ? `${person.full_name} is now in ${t.name}.` : `${person.full_name} is now unassigned.`) : r.error);
      router.refresh();
    });
  const single = person.role === "member";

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
            {single ? (
              <>
                {[null, ...teams].map((t) => (
                  <label key={t?.id ?? "none"}>
                    <input type="radio" name={`team-${person.id}`} checked={t ? isIn(t) : mine.length === 0} disabled={busy}
                      autoFocus={t ? isIn(t) : mine.length === 0} onChange={() => pick(t)} />
                    <span style={{ flex: 1 }}>{t?.name ?? "Unassigned"}</span>
                  </label>
                ))}
                <p className="mnote">A team member is in one team.</p>
              </>
            ) : teams.map((t) => {
              const mgr = t.manager_id === person.id;
              return (
                <label key={t.id} style={mgr ? { cursor: "default" } : undefined}>
                  <input type="checkbox" className="ck" checked={mgr || isIn(t)} disabled={mgr || busy} onChange={(e) => toggle(t, e.target.checked)} />
                  <span style={{ flex: 1 }}>{t.name}</span>
                  {mgr && <span className="tmgr">Manager</span>}
                </label>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
