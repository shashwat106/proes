"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setLeft, setUserLevel } from "@/features/employees/employee.actions";
import type { Role } from "@/types";
import { fd, fdy, firmDate, NONE } from "@/lib/utils/labels";
import { type P, type T, type M, LEVELS, hasLeft, levelName, teamsOf } from "@/features/employees/employee.model";
import TeamCell from "@/features/employees/components/TeamCell";
import Handover from "@/features/handover/components/Handover";

type Show = "active" | "left";

// The People tab of People & teams. Two views: Active (everyone still at the firm) and Left (people who have gone,
// kept for the record). One tool line: the views, filters by team and level, and a search by name or email.
// Rows edit where they are shown: team and level in place, access by the switch, and the last column opens the
// handover that moves someone to Left (Handover.tsx). A new sign-in is a team member with no team, shown as "Unassigned".
// The people who build the app (developer) come last in Active, tagged and lightly tinted; their level still applies.
// Someone whose last working day is still ahead stays in Active, marked "Last day", until that day is over.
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
      setMsg(r.ok ? `${p.full_name} is back, with no team yet. Work already handed over stays where it went.` : r.error);
      router.refresh();
    });

  const active = people.filter((p) => !hasLeft(p));
  const left = people.filter(hasLeft);
  const term = q.trim().toLowerCase();
  const inTeam = (p: P) =>
    !team ? true
    : team === "none" ? p.role !== "admin" && teamsOf(p, teams, members).length === 0
    : teamsOf(p, teams, members).some((t) => t.id === team);
  const list = (show === "active" ? active : left)
    .filter((p) => !term || `${p.full_name} ${p.email}`.toLowerCase().includes(term))
    .filter((p) => !lvl || p.role === lvl)
    .filter((p) => show === "left" || inTeam(p))
    .sort((a, b) => (show === "left"
      ? (b.left_at ?? "").localeCompare(a.left_at ?? "")
      : Number(a.developer) - Number(b.developer) || Number(!!a.role) - Number(!!b.role) || a.full_name.localeCompare(b.full_name)));
  const filtered = !!(term || lvl || (show === "active" && team));
  const clear = () => { setQ(""); setTeam(""); setLvl(""); };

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
                  const going = !!p.left_at; // leaving: work handed over, access until their last day
                  return (
                    <tr key={p.id} className={`${p.active ? "" : "off"} ${p.developer ? "dev" : ""}`.trim() || undefined}>
                      <td><b className="pn">{p.full_name}</b>{self && <span className="you">You</span>}{p.developer && <span className="tag p lday">Developer</span>}{going && p.last_day && <span className="tag s lday">Last day {fd(p.last_day)}</span>}<span className="reg">{p.email}</span></td>
                      <td>{going ? <span className="sm">{NONE}</span> : <TeamCell person={p} teams={teams} members={members} disabled={!p.active || busy} onMsg={setMsg} />}</td>
                      <td><LevelCell person={p} disabled={busy || self || going} onPick={(r) => level(p, r, p.active)} /></td>
                      <td>{p.role
                        ? <button role="switch" aria-checked={p.active} aria-label={`Access for ${p.full_name}`} title={going ? "Access ends after their last day" : p.active ? "Switch off access" : "Switch on access"}
                            className={`sw ${p.active ? "on" : ""}`} disabled={busy || self || going} onClick={() => level(p, p.role, !p.active)}><span /></button>
                        : <span className="sm">{NONE}</span>}</td>
                      <td>{going ? (
                        <button className="lnk" disabled={busy} title="Keep them at the firm. Work already handed over stays where it went." onClick={() => move(p, false)}>Undo</button>
                      ) : !self && (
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
              <thead><tr><th>Name</th><th style={{ width: "22%" }}>Level when they left</th><th style={{ width: "18%" }}>Last working day</th><th style={{ width: 130 }}><span className="sr">Bring back</span></th></tr></thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} className="off">
                    <td><b className="pn">{p.full_name}</b><span className="reg">{p.email}</span></td>
                    <td>{levelName(p.role) || NONE}</td>
                    <td>{fdy(p.last_day ?? firmDate(p.left_at!))}</td>
                    <td><button className="btn o s" disabled={busy} onClick={() => move(p, false)}>Bring back</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {msg && <div className="toast fl" role="status"><span>{msg}</span><button className="lnk" onClick={() => setMsg("")}>Close</button></div>}

      {leaving && (
        <Handover person={leaving} people={people} teams={teams} members={members} openWork={openWork}
          onClose={() => setLeaving(null)} onDone={(m) => { setLeaving(null); setMsg(m); router.refresh(); }} />
      )}
    </>
  );
}

// Level, edited where it is shown: the word, and a click turns it into the picker. A pick saves at once.
// "No access" is not offered: switching access off is the Access switch's job, and leaving is Left's.
function LevelCell({ person, disabled, onPick }: { person: P; disabled: boolean; onPick: (r: Role) => void }) {
  const [editing, setEditing] = useState(false);
  const label = levelName(person.role);
  // Developers show as Developer and cannot be changed here; nobody can be given it from the app. Their access is their level's.
  if (person.developer) return <span title={label ? `Has ${label.toLowerCase()} access` : undefined}>Developer</span>;
  if (disabled) return <span className={label ? "" : "sm"}>{label || NONE}</span>;
  if (!editing) {
    return (
      <button className={`tcell lv ${label ? "" : "need"}`} aria-label={`Level for ${person.full_name}: ${label || "not set"}, change`} onClick={() => setEditing(true)}>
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
