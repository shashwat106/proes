"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTeam, setUserLevel } from "@/app/actions";
import type { Role } from "@/lib/session";
import TeamCell from "./TeamCell";

type P = { id: string; email: string; full_name: string; role: Role | null; active: boolean };
type T = { id: string; name: string; manager_id: string };
type M = { team_id: string; user_id: string };
const LEVELS: [Role, string][] = [["partner", "Partner"], ["admin", "Admin"], ["manager", "Manager"], ["member", "Team member"]];
const levelName = (r: Role | null) => LEVELS.find(([v]) => v === r)?.[1] ?? "";

// People & teams: team cards on top (manager and every member; click one to edit it), then the people table
// with its search. Everything edits where it is shown: team and level in the row, access by the switch.
// A new sign-in has no level yet; those people sort to the top so the admin sees them first.
export default function PeopleAdmin({ me, people, teams, members }: {
  me: string; people: P[]; teams: T[]; members: M[];
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<{ id: string | null; name: string; manager: string; members: string[] } | null>(null);
  const [mq, setMq] = useState("");
  const [err, setErr] = useState("");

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
  const save = () =>
    start(async () => {
      if (!edit) return;
      const r = await saveTeam(edit.id, edit.name, edit.manager, edit.members);
      if (!r.ok) return setErr(r.error);
      setMsg(`Saved ${edit.name}.`);
      setEdit(null);
      router.refresh();
    });
  const leads = people.filter((p) => p.active && (p.role === "manager" || p.role === "partner"));
  const workers = people.filter((p) => p.active && p.role && p.role !== "admin");
  const name = (id: string) => people.find((p) => p.id === id)?.full_name ?? "";
  const teamsOf = (id: string) => teams.filter((t) => t.manager_id === id || members.some((m) => m.team_id === t.id && m.user_id === id)).map((t) => t.name);
  const openTeam = (t: T | null) => {
    setErr(""); setMq("");
    setEdit(t ? { id: t.id, name: t.name, manager: t.manager_id, members: members.filter((m) => m.team_id === t.id).map((m) => m.user_id) }
      : { id: null, name: "", manager: leads[0]?.id ?? "", members: [] });
  };

  const term = q.trim().toLowerCase();
  const shownPeople = [...people]
    .sort((a, b) => Number(!!a.role) - Number(!!b.role) || a.full_name.localeCompare(b.full_name))
    .filter((p) => !term || `${p.full_name} ${p.email} ${teamsOf(p.id).join(" ")} ${levelName(p.role)}`.toLowerCase().includes(term));
  const initials = (n: string) => n.split(" ").map((w) => w[0]).slice(0, 2).join("");
  const pending = people.filter((p) => !p.role).length;
  const pickList = edit ? workers.filter((p) => p.id !== edit.manager && (!mq.trim() || p.full_name.toLowerCase().includes(mq.trim().toLowerCase()))) : [];

  return (
    <>
      <div className="head mb">
        <h1>People &amp; teams</h1>
        <div className="bar">
          <label className="search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
            <input type="search" aria-label="Search people" placeholder="Search people"
              autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }} />
          </label>
          <button className="btn" onClick={() => openTeam(null)}>+ Create team</button>
        </div>
      </div>
      <div className="tgrid">
        {teams.length === 0 && <div className="card empty">No teams yet.</div>}
        {teams.map((t) => {
          const ms = members.filter((m) => m.team_id === t.id).map((m) => name(m.user_id)).filter(Boolean);
          return (
            <button key={t.id} className="tcard" onClick={() => openTeam(t)} aria-label={`Edit ${t.name}`}>
              <span className="tname">{t.name}<span className="sm">{ms.length + 1} people</span></span>
              <span className="tlist">
                <span className="tp"><span className="av s" aria-hidden="true">{initials(name(t.manager_id))}</span>{name(t.manager_id)}<span className="tmgr">Manager</span></span>
                {ms.map((n) => <span className="tp" key={n}><span className="av s" aria-hidden="true">{initials(n!)}</span>{n}</span>)}
                {ms.length === 0 && <span className="sm">No members yet</span>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="sech"><h2>People</h2>{pending > 0 && <span className="wnote" style={{ padding: 0 }}>{pending} new {pending === 1 ? "person needs" : "people need"} a level</span>}</div>
      {(
        <div className="card">
          {shownPeople.length === 0 ? <div className="empty">No one matches &quot;{q}&quot;.</div> : (
            <div className="tblwrap">
              <table className="tbl">
                <thead><tr><th>Name</th><th style={{ width: "30%" }}>Team</th><th style={{ width: "20%" }}>Level</th><th style={{ width: 96 }}>Access</th></tr></thead>
                <tbody>
                  {shownPeople.map((p) => {
                    const self = p.id === me;
                    return (
                      <tr key={p.id} className={p.active ? "" : "off"}>
                        <td><b className="pn">{p.full_name}</b>{self && <span className="you">You</span>}<span className="reg">{p.email}</span></td>
                        <td>{p.active && p.role && p.role !== "admin"
                          ? <TeamCell person={p} teams={teams} members={members} onMsg={setMsg} />
                          : <span className="sm">{teamsOf(p.id).join(", ") || "None"}</span>}</td>
                        <td><LevelCell person={p} disabled={busy || self} onPick={(r) => level(p, r, p.active)} /></td>
                        <td>{p.role
                          ? <button role="switch" aria-checked={p.active} aria-label={`Access for ${p.full_name}`} title={p.active ? "Switch off access" : "Switch on access"}
                              className={`sw ${p.active ? "on" : ""}`} disabled={busy || self} onClick={() => level(p, p.role, !p.active)}><span /></button>
                          : <span className="sm">None yet</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {msg && <div className="toast fl" role="status"><span>{msg}</span><button className="lnk" onClick={() => setMsg("")}>Close</button></div>}

      {edit && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setEdit(null); }} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }}>
          <form className="dlg" role="dialog" aria-modal="true" aria-labelledby="tm-t" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="hd"><h2 id="tm-t">{edit.id ? edit.name || "Team" : "Create team"}</h2><button type="button" className="x" aria-label="Close" onClick={() => setEdit(null)}>×</button></div>
            <div className="bd stack" style={{ gap: 14 }}>
              <div><label htmlFor="tn">Team name</label><input id="tn" className="in" autoFocus={!edit.id} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div><label htmlFor="tmg">Manager</label>
                <select id="tmg" className="in" value={edit.manager}
                  onChange={(e) => setEdit({ ...edit, manager: e.target.value, members: edit.members.filter((x) => x !== e.target.value) })}>
                  {leads.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select></div>
              <fieldset className="mpick">
                <legend className="fl">Members <span className="sm">{edit.members.length} picked</span></legend>
                <label className="search sm2">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
                  <input type="search" aria-label="Find people" placeholder="Find people" autoComplete="off" value={mq} onChange={(e) => setMq(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                </label>
                <div className="mlist">
                  {pickList.length === 0 && <div className="sm" style={{ padding: "8px 10px" }}>No one matches.</div>}
                  {pickList.map((p) => (
                    <label key={p.id}>
                      <input type="checkbox" className="ck" checked={edit.members.includes(p.id)}
                        onChange={(e) => setEdit({ ...edit, members: e.target.checked ? [...edit.members, p.id] : edit.members.filter((x) => x !== p.id) })} />
                      <span style={{ flex: 1 }}>{p.full_name}</span><span className="sm">{levelName(p.role)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="bar">
                <button className="btn" disabled={busy}>{edit.id ? "Save team" : "Create team"}</button>
                <button type="button" className="btn o" onClick={() => setEdit(null)}>Cancel</button>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

// Level, edited where it is shown: the word, and a click turns it into the picker. A pick saves at once.
// "No access" is not offered: switching access off is the Access switch's job.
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
