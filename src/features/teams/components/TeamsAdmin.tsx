"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTeam } from "@/features/teams/team.actions";
import { type P, type T, type M, levelName, initials, hasLeft } from "@/features/employees/employee.model";

// The Teams tab of People & teams: one card per team (manager and members; click to edit), and + Create team.
// Partners and admins are in every team, so they are not picked as members. A team member is in one team:
// picking someone from another team moves them, and the picker says so.
export default function TeamsAdmin({ people, teams, members }: { people: P[]; teams: T[]; members: M[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<{ id: string | null; name: string; manager: string; members: string[] } | null>(null);
  const [mq, setMq] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  // Who can lead a team: managers and partners who have not left, whether their access is on or off
  // (save_team accepts the same people). The team's current manager is always listed, so the select never
  // shows someone else's name when the manager's access is off.
  const canLead = (p: P) => (p.role === "manager" || p.role === "partner") && !p.left_at;
  const leadsFor = (currentId: string) => people.filter((p) => canLead(p) || p.id === currentId);
  const leadNote = (p: P) => (hasLeft(p) ? " (has left)" : p.left_at ? " (leaving)" : !p.active ? " (access off)" : "");
  const leads = people.filter(canLead);
  // Members: managers and team members who have not left, access on or off (save_team keeps the same people),
  // so someone whose access is off can still be seen and taken out of a team.
  const pickable = people.filter((p) => (p.role === "manager" || p.role === "member") && !p.left_at);
  const name = (id: string) => people.find((p) => p.id === id)?.full_name ?? "";
  const teamOf = (id: string, not: string | null) => teams.find((t) => t.id !== not && members.some((m) => m.team_id === t.id && m.user_id === id))?.name;

  const openTeam = (t: T | null) => {
    setErr(""); setMq("");
    setEdit(t ? { id: t.id, name: t.name, manager: t.manager_id, members: members.filter((m) => m.team_id === t.id).map((m) => m.user_id) }
      : { id: null, name: "", manager: (leads.find((p) => p.active) ?? leads[0])?.id ?? "", members: [] });
  };
  const save = () =>
    start(async () => {
      if (!edit) return;
      const r = await saveTeam(edit.id, edit.name, edit.manager, edit.members);
      if (!r.ok) return setErr(r.error);
      setMsg(`Saved ${edit.name}.`);
      setEdit(null);
      router.refresh();
    });

  const term = mq.trim().toLowerCase();
  const pickList = edit ? pickable.filter((p) => p.id !== edit.manager && (!term || `${p.full_name} ${p.email}`.toLowerCase().includes(term))) : [];

  return (
    <>
      <div className="sech">
        <h2 className="sr">Teams</h2>
        <button className="btn" onClick={() => openTeam(null)}>+ Create team</button>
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
                {ms.map((n) => <span className="tp" key={n}><span className="av s" aria-hidden="true">{initials(n)}</span>{n}</span>)}
                {ms.length === 0 && <span className="sm">No members yet</span>}
              </span>
            </button>
          );
        })}
      </div>
      <p className="note">Partners and admins are in every team, so they are not listed on the cards.</p>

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
                  {!edit.manager && <option value="">Pick a manager</option>}
                  {leadsFor(edit.manager).map((p) => <option key={p.id} value={p.id}>{p.full_name}{leadNote(p)}</option>)}
                </select></div>
              <fieldset className="mpick">
                <legend className="fl">Members <span className="sm">{edit.members.length} picked</span></legend>
                <label className="search sm2">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
                  <input type="search" aria-label="Find people by name or email" placeholder="Find people" autoComplete="off" value={mq} onChange={(e) => setMq(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                </label>
                <div className="mlist">
                  {pickList.length === 0 && <div className="sm" style={{ padding: "8px 10px" }}>No one matches.</div>}
                  {pickList.map((p) => {
                    const picked = edit.members.includes(p.id);
                    const other = p.role === "member" ? teamOf(p.id, edit.id) : undefined;
                    return (
                      <label key={p.id}>
                        <input type="checkbox" className="ck" checked={picked}
                          onChange={(e) => setEdit({ ...edit, members: e.target.checked ? [...edit.members, p.id] : edit.members.filter((x) => x !== p.id) })} />
                        <span style={{ flex: 1 }}>{p.full_name}</span>
                        <span className="sm">{other ? (picked ? `Moves from ${other}` : `In ${other}`) : levelName(p.role)}{!p.active ? " · access off" : ""}</span>
                      </label>
                    );
                  })}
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
