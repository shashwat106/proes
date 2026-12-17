"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { handOverAndLeave, handoverItems } from "@/features/handover/handover.actions";
import { type HandoverItem } from "@/features/handover/handover.types";
import { fd, fdy, todayIso } from "@/lib/utils/labels";
import { type P, type T, type M, levelName } from "@/features/employees/employee.model";

// Move someone to Left, with a handover (decision 0020, from the brief's Employee Exit Handover):
// 1. the last working day (access ends when it is over);
// 2. every open subproject they do or review, by project, and every team they manage;
// 3. one person takes everything (the default), or the work is spread over each project's team by how much open work each has;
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
  const myTeam = teams.find((t) => members.some((m) => m.team_id === t.id && m.user_id === person.id));
  // The team's manager is the default only if they can take work (not leaving, access on).
  const [successor, setSuccessor] = useState(() => myTeam && myTeam.manager_id !== person.id
    && people.some((p) => p.id === myTeam.manager_id && p.active && !p.left_at) ? myTeam.manager_id : "");
  const [rowTo, setRowTo] = useState<Record<string, string>>({});
  const led = teams.filter((t) => t.manager_id === person.id);
  const [newMgr, setNewMgr] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");

  useEffect(() => { handoverItems(person.id).then(setItems); }, [person.id]);

  const staying = people.filter((p) => p.id !== person.id && p.active && !p.left_at && (p.role === "partner" || p.role === "manager" || p.role === "member"));
  const leads = staying.filter((p) => p.role === "manager" || p.role === "partner");
  const name = (id: string) => people.find((p) => p.id === id)?.full_name ?? "";
  // A project's team: its manager and members who are staying.
  const teamPeople = (teamId: string) => {
    const t = teams.find((x) => x.id === teamId);
    const ids = new Set([t?.manager_id, ...members.filter((m) => m.team_id === teamId).map((m) => m.user_id)]);
    return staying.filter((p) => ids.has(p.id) && p.role !== "partner");
  };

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
      const whole = pool.find((p) => group.every((s) => s.other !== p.id));
      for (const s of group) {
        // No one can take the whole project: each row goes to whoever is least busy at that point.
        const to = whole ?? [...pool].sort((a, b) => (load[a.id] ?? 0) - (load[b.id] ?? 0) || a.full_name.localeCompare(b.full_name)).find((p) => p.id !== s.other);
        if (to) { plan[s.id] = to.id; load[to.id] = (load[to.id] ?? 0) + 1; }
      }
    }
    return plan;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, openWork]);

  const target = (s: HandoverItem) => rowTo[s.id] ?? (mode === "one" ? successor : spread[s.id] ?? "");
  const clash = (s: HandoverItem) => !!target(s) && target(s) === s.other;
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
    : led.some((t) => !newMgr[t.id]) ? `Pick a new manager for ${led.filter((t) => !newMgr[t.id]).map((t) => t.name).join(", ")}.`
    : "";
  const past = lastDay && lastDay < todayIso();
  const submit = () =>
    start(async () => {
      setErr("");
      const r = await handOverAndLeave(person.id, lastDay,
        (items ?? []).map((s) => ({ sub: s.id, to: target(s) })),
        led.map((t) => ({ team: t.id, manager: newMgr[t.id] })));
      if (!r.ok) return setErr(r.error);
      const n = items?.length ?? 0;
      onDone(`${person.full_name} moved to Left${n ? `; ${n} subproject${n === 1 ? "" : "s"} handed over` : ""}.`);
    });

  const picker = (value: string, onChange: (v: string) => void, label: string, projectTeam?: string, invalid?: boolean) => {
    const near = projectTeam ? teamPeople(projectTeam) : [];
    const rest = staying.filter((p) => !near.includes(p));
    const opt = (p: P) => <option key={p.id} value={p.id}>{p.full_name} · {levelName(p.role)}{openWork[p.id] ? `, ${openWork[p.id]} open` : ""}</option>;
    return (
      <select className={`fsel hsel ${invalid ? "bad" : ""}`} aria-label={label} aria-invalid={invalid || undefined} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Pick a person</option>
        {near.length > 0 ? <><optgroup label="In this project's team">{near.map(opt)}</optgroup><optgroup label="Everyone else">{rest.map(opt)}</optgroup></> : rest.map(opt)}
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

          {led.length > 0 && (
            <section className="stack" style={{ gap: 10 }}>
              <h3 className="hh">Teams they manage</h3>
              {led.map((t) => (
                <div key={t.id} className="hrow">
                  <span style={{ minWidth: 120, fontWeight: 600 }}>{t.name}</span>
                  <select className="fsel hsel" aria-label={`New manager for ${t.name}`} value={newMgr[t.id] ?? ""} onChange={(e) => setNewMgr({ ...newMgr, [t.id]: e.target.value })}>
                    <option value="">Pick the new manager</option>
                    {leads.map((p) => <option key={p.id} value={p.id}>{p.full_name} · {levelName(p.role)}</option>)}
                  </select>
                </div>
              ))}
            </section>
          )}

          <section className="stack" style={{ gap: 10 }}>
            <h3 className="hh">Open work {items && <span className="sm">{items.length} subproject{items.length === 1 ? "" : "s"}</span>}</h3>
            {!items ? <p className="note">Loading their work…</p> : items.length === 0 ? <p className="note">No open subprojects. Completed work keeps their name.</p> : (
              <>
                <div className="hrow">
                  <div className="seg" role="radiogroup" aria-label="How to hand over">
                    <button type="button" role="radio" aria-checked={mode === "one"} className={mode === "one" ? "on" : ""} onClick={() => { setMode("one"); setRowTo({}); }}>One person takes everything</button>
                    <button type="button" role="radio" aria-checked={mode === "spread"} className={mode === "spread" ? "on" : ""} onClick={() => { setMode("spread"); setRowTo({}); }}>Spread over each project&apos;s team</button>
                  </div>
                  {mode === "one" && picker(successor, (v) => { setSuccessor(v); setRowTo({}); }, "Who takes everything", myTeam?.id)}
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
                              {picker(target(s), (v) => setRowTo({ ...rowTo, [s.id]: v }), `Who takes ${s.code} ${s.name}`, g.project.team_id, clash(s))}
                              {clash(s) && <span className="err" style={{ display: "block", marginTop: 4 }}>{name(s.other)} already {s.role === "doer" ? "reviews" : "does"} this.</span>}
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
