"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTeam } from "@/app/actions";

type T = { id: string; name: string; manager_id: string };
type M = { team_id: string; user_id: string };

// The Team cell of the people table: tick the teams a person belongs to. Each change saves that team at once.
// A team they manage stays ticked; the manager is changed from the team card.
export default function TeamCell({ person, teams, members, onMsg }: {
  person: { id: string; full_name: string }; teams: T[]; members: M[]; onMsg: (m: string) => void;
}) {
  const router = useRouter();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [busy, start] = useTransition();
  const isIn = (t: T) => members.some((m) => m.team_id === t.id && m.user_id === person.id);
  const label = teams.filter((t) => t.manager_id === person.id || isIn(t)).map((t) => t.name).join(", ");
  const toggle = (t: T, on: boolean) =>
    start(async () => {
      const now = members.filter((m) => m.team_id === t.id).map((m) => m.user_id).filter((u) => u !== person.id);
      const r = await saveTeam(t.id, t.name, t.manager_id, on ? [...now, person.id] : now);
      onMsg(r.ok ? `${person.full_name} ${on ? "added to" : "removed from"} ${t.name}.` : r.error);
      router.refresh();
    });

  return (
    <>
      <button className="tcell" aria-haspopup="true" aria-expanded={!!at} aria-label={`Teams for ${person.full_name}`}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(at ? null : { top: r.bottom + 4, left: r.left }); }}>
        <span className={label ? "" : "sm"}>{label || "None"}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {at && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 25 }} onMouseDown={() => setAt(null)} onWheel={() => setAt(null)} />
          <div className="menu" role="group" aria-label={`Teams for ${person.full_name}`} style={{ position: "fixed", top: at.top, left: at.left, right: "auto", zIndex: 26 }}
            onKeyDown={(e) => { if (e.key === "Escape") setAt(null); }}>
            {teams.map((t) => {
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
