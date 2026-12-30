"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { handOverAndLeave, handoverItems } from "@/features/handover/handover.actions";
import { type HandoverItem } from "@/features/handover/handover.types";
import { fd, fdy, todayIso } from "@/lib/utils/labels";
import { type P, type T, type M, levelName } from "@/features/employees/employee.model";
import { canDoLevel, canReviewLevel } from "@/lib/utils/positions";

// Move someone to Left, with a handover (decision 0020, from the brief's Employee Exit Handover):
// 1. the last working day (access ends when it is over);
// 2. every open subproject they do or review, by project;
// 3. one person takes everything (the default), or the work is spread over each project's team by how much open work each has;
//    work stays in the project's team, a doer row goes to a team member, senior or partner, a reviewer row to a senior or partner;
// 4. any row can go to someone else;
// 5. one confirm moves it all and logs it, or nothing moves. Completed work keeps their name.
export default function Handover({ person, people, teams, members, openWork, onClose, onDone }: {
  person: P; people: P[]; teams: T[]; members: M[]; openWork: Record<string, number>;
  onClose: () => void; onDone: (msg: string) => void;
}) {
  const [busy, start] = useTransition();
  const [items, setItems] = useState<HandoverItem[] | null>(null);
  const [lastDay, setLastDay] = useState(todayIso());
  const [mode, setMode] = useState<"one" | "spread">("one");
  const inTeam = (u: string, teamId: string) => members.some((m) => m.team_id === teamId && m.user_id === u);
  const myTeams = teams.filter((t) => inTeam(person.id, t.id)).map((t) => t.id);
  const staying = people.filter((p) => p.id !== person.id && p.active && !p.left_at && (p.role === "partner" || p.role === "senior" || p.role === "member"));
  // A senior can take both doer and reviewer rows, so the default for "one person" is the least busy senior in their teams.
  const [successor, setSuccessor] = useState(() => staying
    .filter((p) => p.role === "senior" && myTeams.some((t) => inTeam(p.id, t)))
    .sort((a, b) => (openWork[a.id] ?? 0) - (openWork[b.id] ?? 0) || a.full_name.localeCompare(b.full_name))[0]?.id ?? "");
  const [rowTo, setRowTo] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");

  useEffect(() => { handoverItems(person.id).then(setItems); }, [person.id]);

  const name = (id: string) => people.find((p) => p.id === id)?.full_name ?? "";
  // Who may take a row: someone staying, in the project's team, who may hold that position.
  const fitsRole = (p: P, s: HandoverItem) => (s.role === "doer" ? canDoLevel(p.role) : canReviewLevel(p.role));
  const fits = (p: P, s: HandoverItem) => inTeam(p.id, s.project.team_id) && fitsRole(p, s);
  const teamPeople = (teamId: string) => staying.filter((p) => inTeam(p.id, teamId));

  // Spread: whole projects go to the person in that project's team with the least open work, unless that person
  // already holds the other role on a row; then that row goes to the next least busy.
  const spread = useMemo(() => {
    const plan: Record<string, string> = {};
    if (!items) return plan;
    const load: Record<string, number> = { ...openWork };
    const byProject = Object.values(items.reduce<Record<string, HandoverItem[]>>((a, s) => ((a[s.project.id] ??= []).push(s), a), {}))
      .sort((a, b) => b.length - a.length);
    for (const group of byProject) {
      const pool = teamPeople(group[0].project.team_id).sort((a, b) => (load[a.id] ?? 0) - (load[b.id] ?? 0) || a.full_name.localeCompare(b.full_name));
      const whole = pool.find((p) => group.every((s) => s.other !== p.id && fitsRole(p, s)));
      for (const s of group) {
        // No one can take the whole project: each row goes to whoever is least busy at that point and may hold it.
        const to = whole ?? [...pool].sort((a, b) => (load[a.id] ?? 0) - (load[b.id] ?? 0) || a.full_name.localeCompare(b.full_name)).find((p) => p.id !== s.other && fitsRole(p, s));
        if (to) { plan[s.id] = to.id; load[to.id] = (load[to.id] ?? 0) + 1; }
      }
    }
    return plan;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, openWork]);

  const target = (s: HandoverItem) => rowTo[s.id] ?? (mode === "one" ? successor : spread[s.id] ?? "");
  const clash = (s: HandoverItem) => !!target(s) && target(s) === s.other;
  // The person picked cannot hold this row: not in the project's team, or the wrong level for the position.
  const misfit = (s: HandoverItem) => {
    const p = staying.find((x) => x.id === target(s));
    return !!p && !clash(s) && !fits(p, s);
  };
  const why = (s: HandoverItem) => {
    const p = staying.find((x) => x.id === target(s));
    if (!p) return "";
    if (!inTeam(p.id, s.project.team_id)) return `${p.full_name} is not in this project's team.`;
    return s.role === "doer" ? `${p.full_name} cannot be the doer (a team member, senior or partner can).` : `${p.full_name} cannot be the reviewer (a senior or partner can).`;
  };
  const groups = useMemo(() => {
    const g: { project: HandoverItem["project"]; rows: HandoverItem[] }[] = [];
    for (const s of items ?? []) {
      const last = g.find((x) => x.project.id === s.project.id);
      if (last) last.rows.push(s); else g.push({ project: s.project, rows: [s] });
    }
    return g;
  }, [items]);
  const receivers = new Set((items ?? []).map(target).filter(Boolean));

  const problem = !lastDay ? "Pick the last working day."
    : !items ? "Loading their work…"
    : items.some((s) => !target(s)) ? (mode === "one" ? "Pick who takes their work." : "Some rows have no one in that project's team. Pick someone for them.")
    : items.some(clash) ? "Some rows would give one person both roles. Pick someone else for them."
    : items.some(misfit) ? "Some rows went to someone who cannot hold them. Pick someone else for them."
    : "";
  const past = lastDay && lastDay < todayIso();
  const submit = () =>
    start(async () => {
      setErr("");
      const r = await handOverAndLeave(person.id, lastDay, (items ?? []).map((s) => ({ sub: s.id, to: target(s) })));
      if (!r.ok) return setErr(r.error);
      const n = items?.length ?? 0;
      onDone(`${person.full_name} moved to Left${n ? `; ${n} subproject${n === 1 ? "" : "s"} handed over` : ""}.`);
    });

  // A row's picker offers only who may take it; the "one person" picker offers everyone staying, their teams first.
  const picker = (value: string, onChange: (v: string) => void, label: string, row?: HandoverItem, invalid?: boolean) => {
    const near = row ? staying.filter((p) => fits(p, row) || p.id === value) : staying.filter((p) => myTeams.some((t) => inTeam(p.id, t)));
    const rest = row ? [] : staying.filter((p) => !near.includes(p));
    const opt = (p: P) => <option key={p.id} value={p.id}>{p.full_name} · {levelName(p.role)}{openWork[p.id] ? `, ${openWork[p.id]} open` : ""}</option>;
    return (
      <select className={`fsel hsel ${invalid ? "bad" : ""}`} aria-label={label} aria-invalid={invalid || undefined} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Pick a person</option>
        {row ? near.map(opt) : near.length > 0 ? <><optgroup label="In their teams">{near.map(opt)}</optgroup>{rest.length > 0 && <optgroup label="Everyone else">{rest.map(opt)}</optgroup>}</> : rest.map(opt)}
      </select>
    );
  };

  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <form className="dlg wide" role="dialog" aria-modal="true" aria-labelledby="ho-t" onSubmit={(e) => { e.preventDefault(); if (!problem) submit(); }}>
        <div className="hd"><h2 id="ho-t">Move {person.full_name} to Left</h2><button type="button" className="x" aria-label="Close" onClick={onClose}>×</button></div>
        <div className="bd stack" style={{ gap: 18 }}>
          <div className="hrow">
            <div>
              <label htmlFor="ho-day">Last working day</label>
              <input id="ho-day" type="date" className="in datef" style={{ width: 200 }} value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
            </div>
            <p className="note" style={{ margin: 0 }}>
              {past ? "That day has passed, so access ends now." : `Access ends when ${lastDay === todayIso() ? "today" : fdy(lastDay)} is over.`} Their work moves as soon as you confirm.
            </p>
          </div>

          <section className="stack" style={{ gap: 10 }}>
            <h3 className="hh">Open work {items && <span className="sm">{items.length} subproject{items.length === 1 ? "" : "s"}</span>}</h3>
            {!items ? <p className="note">Loading their work…</p> : items.length === 0 ? <p className="note">No open subprojects. Completed work keeps their name.</p> : (
              <>
                <div className="hrow">
                  <div className="seg" role="radiogroup" aria-label="How to hand over">
                    <button type="button" role="radio" aria-checked={mode === "one"} className={mode === "one" ? "on" : ""} onClick={() => { setMode("one"); setRowTo({}); }}>One person takes everything</button>
                    <button type="button" role="radio" aria-checked={mode === "spread"} className={mode === "spread" ? "on" : ""} onClick={() => { setMode("spread"); setRowTo({}); }}>Spread over each project&apos;s team</button>
                  </div>
                  {mode === "one" && picker(successor, (v) => { setSuccessor(v); setRowTo({}); }, "Who takes everything")}
                </div>
                {mode === "spread" && <p className="note" style={{ margin: 0 }}>Each project stays with one person where it can: whoever in its team has the least open work. {receivers.size > 0 && `Goes to ${receivers.size} ${receivers.size === 1 ? "person" : "people"}.`}</p>}
                <div className="hlist">
                  <table className="tbl">
                    <thead><tr><th>Subproject</th><th style={{ width: 92 }}>Their role</th><th style={{ width: 80 }}>Due</th><th style={{ width: "38%" }}>Goes to</th></tr></thead>
                    {groups.map((g) => (
                      <tbody key={g.project.id}>
                        <tr className="hgrp"><td colSpan={4}><b>{g.project.code}</b> {g.project.name} <span className="sm">· {teams.find((t) => t.id === g.project.team_id)?.name}</span></td></tr>
                        {g.rows.map((s) => (
                          <tr key={s.id}>
                            <td><span className="sm">{s.code}</span> {s.name}</td>
                            <td>{s.role === "doer" ? "Doer" : "Reviewer"}</td>
                            <td>{fd(s.due)}</td>
                            <td>
                              {picker(target(s), (v) => setRowTo({ ...rowTo, [s.id]: v }), `Who takes ${s.code} ${s.name}`, s, clash(s) || misfit(s))}
                              {clash(s) && <span className="err" style={{ display: "block", marginTop: 4 }}>{name(s.other)} already {s.role === "doer" ? "reviews" : "does"} this.</span>}
                              {misfit(s) && <span className="err" style={{ display: "block", marginTop: 4 }}>{why(s)}</span>}
                              {!staying.some((p) => fits(p, s)) && (
                                <span className="sm" style={{ display: "block", marginTop: 4 }}>
                                  Nobody in {teams.find((t) => t.id === s.project.team_id)?.name ?? "this team"} can {s.role === "doer" ? "do" : "review"} this.
                                  Put a {s.role === "doer" ? "team member, senior or partner" : "senior or partner"} in the team first.
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    ))}
                  </table>
                </div>
              </>
            )}
          </section>

          {err && <p className="err" role="alert">{err}</p>}
          <div className="hfoot">
            <div className="bar">
              <button className="btn" disabled={busy || !!problem}>Hand over and move to Left</button>
              <button type="button" className="btn o" onClick={onClose}>Cancel</button>
            </div>
            {problem && items && <span className="note">{problem}</span>}
          </div>
        </div>
      </form>
    </div>
  );
}
