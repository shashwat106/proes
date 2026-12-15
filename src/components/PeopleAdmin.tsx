"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTeam, setUserLevel } from "@/app/actions";
import type { Role } from "@/lib/session";
import TeamCell from "./TeamCell";

type P = { id: string; email: string; full_name: string; role: Role | null; active: boolean };
type T = { id: string; name: string; manager_id: string };
type M = { team_id: string; user_id: string };
const LEVELS: [Role, string][] = [["partner", "Partner"], ["admin", "Admin"], ["manager", "Manager"], ["member", "Team member"]];

export default function PeopleAdmin({ me, people, teams, members }: { me: string; people: P[]; teams: T[]; members: M[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<{ id: string | null; name: string; manager: string; members: string[] } | null>(null);

  const level = (p: P, role: string, active: boolean) =>
    start(async () => {
      const r = await setUserLevel(p.id, (role || null) as Role | null, active);
      setMsg(r.ok ? `Saved ${p.full_name}.` : r.error);
      router.refresh();
    });
  const save = () =>
    start(async () => {
      if (!edit) return;
      const r = await saveTeam(edit.id, edit.name, edit.manager, edit.members);
      setMsg(r.ok ? `Saved ${edit.name}.` : r.error);
      if (r.ok) setEdit(null);
      router.refresh();
    });
  const leads = people.filter((p) => p.active && (p.role === "manager" || p.role === "partner"));
  const workers = people.filter((p) => p.active && p.role && p.role !== "admin");

  const name = (id: string) => people.find((p) => p.id === id)?.full_name ?? "";
  const initials = (n: string) => n.split(" ").map((w) => w[0]).slice(0, 2).join("");
  // Which teams each person is in, as manager or member.
  const teamsOf = (id: string) => teams.filter((t) => t.manager_id === id || members.some((m) => m.team_id === t.id && m.user_id === id)).map((t) => t.name);
  const openTeam = (t: T) => setEdit({ id: t.id, name: t.name, manager: t.manager_id, members: members.filter((m) => m.team_id === t.id).map((m) => m.user_id) });

  return (
    <div className="stack" style={{ gap: 28 }}>
      {msg && <div className="toast" role="status"><span>{msg}</span><button className="lnk" onClick={() => setMsg("")}>Close</button></div>}
      <section>
        <div className="colhd" style={{ marginBottom: 12 }}><h2>Teams</h2><button className="btn s" onClick={() => setEdit({ id: null, name: "", manager: leads[0]?.id ?? "", members: [] })}>+ Team</button></div>
        <div className="tgrid">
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
      </section>
      <section>
        <h2 style={{ marginBottom: 12 }}>People</h2>
        <div className="card tblwrap">
          <table className="tbl">
            <thead><tr><th>Name</th><th>Email</th><th>Team</th><th style={{ width: 180 }}>Level</th><th style={{ width: 90 }}>Access</th></tr></thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id} style={p.active ? undefined : { color: "var(--mut)" }}>
                  <td style={{ fontWeight: 600, whiteSpace: "nowrap" }}>{p.full_name}</td>
                  <td className="sm">{p.email}</td>
                  <td>{p.active && p.role && p.role !== "admin"
                    ? <TeamCell person={p} teams={teams} members={members} onMsg={setMsg} />
                    : <span className="sm">{teamsOf(p.id).join(", ") || "None"}</span>}</td>
                  <td>
                    <select className="in" style={{ height: 36, fontSize: 14 }} aria-label={`Level for ${p.full_name}`} value={p.role ?? ""} disabled={busy || p.id === me}
                      onChange={(e) => level(p, e.target.value, p.active)}>
                      <option value="">No access</option>
                      {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </td>
                  <td>
                    <button role="switch" aria-checked={p.active} aria-label={`Access for ${p.full_name}`} className={`sw ${p.active ? "on" : ""}`}
                      disabled={busy || p.id === me} onClick={() => level(p, p.role ?? "", !p.active)}><span /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {edit && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setEdit(null); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="tm-t">
            <div className="hd"><h2 id="tm-t">{edit.id ? "Edit team" : "New team"}</h2><button className="x" aria-label="Close" onClick={() => setEdit(null)}>×</button></div>
            <div className="bd stack" style={{ gap: 14 }}>
              <div><label htmlFor="tn">Team name</label><input id="tn" className="in" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div><label htmlFor="tmg">Manager</label>
                <select id="tmg" className="in" value={edit.manager} onChange={(e) => setEdit({ ...edit, manager: e.target.value })}>{leads.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="fl">Members</legend>
                <div className="stack" style={{ gap: 8 }}>
                  {workers.filter((p) => p.id !== edit.manager).map((p) => (
                    <label key={p.id} style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: 500, margin: 0 }}>
                      <input type="checkbox" className="ck" checked={edit.members.includes(p.id)}
                        onChange={(e) => setEdit({ ...edit, members: e.target.checked ? [...edit.members, p.id] : edit.members.filter((x) => x !== p.id) })} />
                      {p.full_name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="bar"><button className="btn" disabled={busy} onClick={save}>Save team</button></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
