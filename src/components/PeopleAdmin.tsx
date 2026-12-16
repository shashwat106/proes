"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setLeft, setUserLevel } from "@/app/actions";
import type { Role } from "@/lib/session";
import { fdy } from "@/lib/labels";
import { type P, type T, type M, LEVELS, levelName, teamsOf } from "./people";
import TeamCell from "./TeamCell";

type Show = "active" | "left";

// The People tab of People & teams. Two views: Active (everyone still at the firm) and Left (people who have gone,
// kept for the record). One tool line: the views, filters by team and level, and a search by name or email.
// Rows edit where they are shown: team and level in place, access by the switch, and the last column moves
// someone to Left after a confirm. A new sign-in is a team member with no team, shown as "Unassigned".
export default function PeopleAdmin({ me, people, teams, members, openWork }: {
  me: string; people: P[]; teams: T[]; members: M[]; openWork: Record<string, number>;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [show, setShow] = useState<Show>("active");
  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  const [lvl, setLvl] = useState("");
  const [msg, setMsg] = useState("");
  const [leaving, setLeaving] = useState<P | null>(null);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  const level = (p: P, role: Role | null, active: boolean) =>
    start(async () => {
      const r = await setUserLevel(p.id, role, active);
      setMsg(r.ok ? `Saved ${p.full_name}.` : r.error);
      router.refresh();
    });
  const move = (p: P, left: boolean) =>
    start(async () => {
      const r = await setLeft(p.id, left);
      setMsg(r.ok ? (left ? `${p.full_name} moved to Left.` : `${p.full_name} is back, with no team yet.`) : r.error);
      setLeaving(null);
      router.refresh();
    });

  const active = people.filter((p) => !p.left_at);
  const left = people.filter((p) => p.left_at);
  const term = q.trim().toLowerCase();
  const inTeam = (p: P) =>
    !team ? true
    : team === "none" ? p.role === "member" && teamsOf(p, teams, members).length === 0
    : teamsOf(p, teams, members).some((t) => t.id === team);
  const list = (show === "active" ? active : left)
    .filter((p) => !term || `${p.full_name} ${p.email}`.toLowerCase().includes(term))
    .filter((p) => !lvl || p.role === lvl)
    .filter((p) => show === "left" || inTeam(p))
    .sort((a, b) => (show === "left"
      ? (b.left_at ?? "").localeCompare(a.left_at ?? "")
      : Number(!!a.role) - Number(!!b.role) || a.full_name.localeCompare(b.full_name)));
  const filtered = !!(term || lvl || (show === "active" && team));
  const clear = () => { setQ(""); setTeam(""); setLvl(""); };
  const led = (p: P) => teams.filter((t) => t.manager_id === p.id).map((t) => t.name);

  return (
    <>
      <div className="ptools">
        <div className="seg" role="tablist" aria-label="Show people">
          {([["active", "Active", active.length], ["left", "Left", left.length]] as const).map(([k, l, n]) => (
            <button key={k} role="tab" aria-selected={show === k} className={show === k ? "on" : ""} onClick={() => setShow(k)}>
              {l} <span className="segn">{n}</span>
            </button>
          ))}
        </div>
        {/* Filters and search sit together on the right, so Active / Left keeps its space. */}
        <div className="pfil">
          {show === "active" && (
            <select className="fsel" aria-label="Filter by team" value={team} onChange={(e) => setTeam(e.target.value)}>
              <option value="">All teams</option>
              <option value="none">Unassigned</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
          <select className="fsel" aria-label="Filter by level" value={lvl} onChange={(e) => setLvl(e.target.value)}>
            <option value="">All levels</option>
            {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <label className="search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
            <input type="search" aria-label="Search people by name or email" placeholder="Search name or email"
              autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }} />
          </label>
        </div>
      </div>

      <div className="card">
        {list.length === 0 ? (
          <div className="empty">
            {filtered ? <>No one matches. <button className="lnk" onClick={clear}>Clear search and filters</button></>
              : show === "left" ? "No one has left." : "No people yet."}
          </div>
        ) : show === "active" ? (
          <div className="tblwrap">
            <table className="tbl">
              <thead><tr>
                <th>Name</th><th style={{ width: "28%" }}>Team</th><th style={{ width: "18%" }}>Level</th><th style={{ width: 88 }}>Access</th>
                <th style={{ width: 64 }}><span className="sr">Move to Left</span></th>
              </tr></thead>
              <tbody>
                {list.map((p) => {
                  const self = p.id === me;
                  return (
                    <tr key={p.id} className={p.active ? "" : "off"}>
                      <td><b className="pn">{p.full_name}</b>{self && <span className="you">You</span>}<span className="reg">{p.email}</span></td>
                      <td><TeamCell person={p} teams={teams} members={members} disabled={!p.active || busy} onMsg={setMsg} /></td>
                      <td><LevelCell person={p} disabled={busy || self} onPick={(r) => level(p, r, p.active)} /></td>
                      <td>{p.role
                        ? <button role="switch" aria-checked={p.active} aria-label={`Access for ${p.full_name}`} title={p.active ? "Switch off access" : "Switch on access"}
                            className={`sw ${p.active ? "on" : ""}`} disabled={busy || self} onClick={() => level(p, p.role, !p.active)}><span /></button>
                        : <span className="sm">None yet</span>}</td>
                      <td>{!self && (
                        <button className="ib" aria-label={`Move ${p.full_name} to Left`} title="Move to Left" disabled={busy} onClick={() => setLeaving(p)}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 11h6" />
                          </svg>
                        </button>
                      )}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="tblwrap">
            <table className="tbl">
              <thead><tr><th>Name</th><th style={{ width: "22%" }}>Level when they left</th><th style={{ width: "18%" }}>Left on</th><th style={{ width: 130 }}><span className="sr">Bring back</span></th></tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="off">
                    <td><b className="pn">{p.full_name}</b><span className="reg">{p.email}</span></td>
                    <td>{levelName(p.role) || "Not set"}</td>
                    <td>{fdy(p.left_at!.slice(0, 10))}</td>
                    <td><button className="btn o s" disabled={busy} onClick={() => move(p, false)}>Bring back</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {msg && <div className="toast fl" role="status"><span>{msg}</span><button className="lnk" onClick={() => setMsg("")}>Close</button></div>}

      {leaving && (() => {
        const lead = led(leaving);
        const work = openWork[leaving.id] ?? 0;
        const team = teamsOf(leaving, teams, members).map((t) => t.name).join(", ");
        return (
          <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setLeaving(null); }} onKeyDown={(e) => { if (e.key === "Escape") setLeaving(null); }}>
            <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="lv-t">
              <div className="hd"><h2 id="lv-t">Move {leaving.full_name} to Left?</h2><button type="button" className="x" aria-label="Close" onClick={() => setLeaving(null)}>×</button></div>
              <div className="bd stack" style={{ gap: 14 }}>
                {lead.length > 0 ? (
                  <p style={{ margin: 0 }}>{leaving.full_name} manages {lead.join(", ")}. Pick a new manager on the Teams tab first.</p>
                ) : (
                  <>
                    <p style={{ margin: 0 }}>They lose access{team && leaving.role !== "partner" ? <> and leave {team}</> : null}. You can bring them back from Left.</p>
                    {work > 0 && <p className="wnote" style={{ padding: 0 }}>{work} open {work === 1 ? "subproject stays" : "subprojects stay"} assigned to them until someone reassigns {work === 1 ? "it" : "them"}.</p>}
                  </>
                )}
                <div className="bar">
                  {lead.length === 0 && <button className="btn" autoFocus disabled={busy} onClick={() => move(leaving, true)}>Move to Left</button>}
                  <button className="btn o" autoFocus={lead.length > 0} onClick={() => setLeaving(null)}>{lead.length > 0 ? "Close" : "Cancel"}</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}

// Level, edited where it is shown: the word, and a click turns it into the picker. A pick saves at once.
// "No access" is not offered: switching access off is the Access switch's job, and leaving is Left's.
function LevelCell({ person, disabled, onPick }: { person: P; disabled: boolean; onPick: (r: Role) => void }) {
  const [editing, setEditing] = useState(false);
  const label = levelName(person.role);
  if (disabled) return <span className={label ? "" : "sm"}>{label || "Not set"}</span>;
  if (!editing) {
    return (
      <button className={`tcell ${label ? "" : "need"}`} aria-label={`Level for ${person.full_name}: ${label || "not set"}, change`} onClick={() => setEditing(true)}>
        <span>{label || "Pick a level"}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
    );
  }
  return (
    <select className="ein" autoFocus aria-label={`Level for ${person.full_name}`} defaultValue={person.role ?? ""}
      onBlur={() => setEditing(false)} onKeyDown={(e) => { if (e.key === "Escape" || e.key === "Enter") setEditing(false); }}
      onChange={(e) => { if (e.target.value) { onPick(e.target.value as Role); setEditing(false); } }}>
      {!person.role && <option value="">Pick a level</option>}
      {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
