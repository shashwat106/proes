"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTeam } from "@/features/teams/team.actions";
import { type P, type T, type M, levelName, hasLeft } from "@/features/employees/employee.model";
import { initials } from "@/lib/utils/labels";

// The Teams tab of People & teams: one card per team (its people; click to edit), and + Create team.
// Teams have no manager (2026-12-21). Anyone but an admin can be in several teams; admins are in every team,
// so they are not picked.
export default function TeamsAdmin({ people, teams, members }: { people: P[]; teams: T[]; members: M[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<{ id: string | null; name: string; members: string[] } | null>(null);
  const [mq, setMq] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  // People: team members, seniors and partners who have not left, access on or off (save_team keeps the same
  // people), so someone whose access is off can still be seen and taken out of a team.
  const pickable = people.filter((p) => (p.role === "partner" || p.role === "senior" || p.role === "member") && !p.left_at);
  // On a card: partners first, then seniors, then team members, each by name.
  const ORDER = { partner: 0, senior: 1, member: 2, admin: 3 } as const;
  const teamPeople = (t: T) => members.filter((m) => m.team_id === t.id).map((m) => people.find((p) => p.id === m.user_id))
    .filter((p): p is P => !!p && !hasLeft(p))
    .sort((a, b) => (ORDER[a.role ?? "member"] - ORDER[b.role ?? "member"]) || a.full_name.localeCompare(b.full_name));
  const otherTeams = (id: string, not: string | null) => teams.filter((t) => t.id !== not && members.some((m) => m.team_id === t.id && m.user_id === id)).map((t) => t.name);

  const openTeam = (t: T | null) => {
    setErr(""); setMq("");
    setEdit(t ? { id: t.id, name: t.name, members: members.filter((m) => m.team_id === t.id).map((m) => m.user_id) }
      : { id: null, name: "", members: [] });
  };
  const save = () =>
    start(async () => {
      if (!edit) return;
      const r = await saveTeam(edit.id, edit.name, edit.members);
      if (!r.ok) return setErr(r.error);
      setMsg(`Saved ${edit.name}.`);
      setEdit(null);
      router.refresh();
    });

  const term = mq.trim().toLowerCase();
  const pickList = edit ? pickable.filter((p) => !term || `${p.full_name} ${p.email}`.toLowerCase().includes(term)) : [];

  return (
    <>
      <div className="sech">
        <h2 className="sr">Teams</h2>
        <button className="btn" onClick={() => openTeam(null)}>+ Create team</button>
      </div>
      <div className="tgrid">
        {teams.length === 0 && <div className="card empty">No teams yet.</div>}
        {teams.map((t) => {
          const ms = teamPeople(t);
          return (
            <button key={t.id} className="tcard" onClick={() => openTeam(t)} aria-label={`Edit ${t.name}`}>
              <span className="tname">{t.name}<span className="sm">{ms.length} {ms.length === 1 ? "person" : "people"}</span></span>
              <span className="tlist">
                {ms.map((p) => (
                  <span className="tp" key={p.id}><span className="av s" aria-hidden="true">{initials(p.full_name)}</span>{p.full_name}
                    {p.role !== "member" && <span className="tmgr">{levelName(p.role)}</span>}</span>
                ))}
                {ms.length === 0 && <span className="sm">No one yet</span>}
              </span>
            </button>
          );
        })}
      </div>
      <p className="note">Admins are in every team, so they are not listed on the cards.</p>

      {msg && <div className="toast fl" role="status"><span>{msg}</span><button className="lnk" onClick={() => setMsg("")}>Close</button></div>}

      {edit && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setEdit(null); }} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }}>
          <form className="dlg" role="dialog" aria-modal="true" aria-labelledby="tm-t" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="hd"><h2 id="tm-t">{edit.id ? edit.name || "Team" : "Create team"}</h2><button type="button" className="x" aria-label="Close" onClick={() => setEdit(null)}>×</button></div>
            <div className="bd stack" style={{ gap: 14 }}>
              <div><label htmlFor="tn">Team name</label><input id="tn" className="in" autoFocus={!edit.id} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <fieldset className="mpick">
                <legend className="fl">People <span className="sm">{edit.members.length} picked</span></legend>
                <label className="search sm2">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
                  <input type="search" aria-label="Find people by name or email" placeholder="Find people" autoComplete="off" value={mq} onChange={(e) => setMq(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                </label>
                <div className="mlist">
                  {pickList.length === 0 && <div className="sm" style={{ padding: "8px 10px" }}>No one matches.</div>}
                  {pickList.map((p) => {
                    const picked = edit.members.includes(p.id);
                    const other = otherTeams(p.id, edit.id);
                    return (
                      <label key={p.id}>
                        <input type="checkbox" className="ck" checked={picked}
                          onChange={(e) => setEdit({ ...edit, members: e.target.checked ? [...edit.members, p.id] : edit.members.filter((x) => x !== p.id) })} />
                        <span style={{ flex: 1 }}>{p.full_name}</span>
                        <span className="sm">{levelName(p.role)}{other.length ? ` · ${picked ? "also in" : "in"} ${other.join(", ")}` : ""}{!p.active ? " · access off" : ""}</span>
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
