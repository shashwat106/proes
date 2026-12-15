"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createProject } from "@/app/actions";
import { FEE_BASIS, FEE_STATUS, dmy } from "@/lib/labels";
import GroupDialog from "./GroupDialog";

type Group = { id: string; code: number; name: string };
type Team = { id: string; name: string; manager: string };

// Create project. The code is automatic, and every project gets "Billing and archive",
// due on the close date (the database adds it).
export default function ProjectForm({ groups, teams, canAddGroup, initialGroup = "" }: {
  groups: Group[]; teams: Team[]; canAddGroup: boolean; initialGroup?: string;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const [newGroup, setNewGroup] = useState(false);
  const [f, setF] = useState({
    name: "", group: groups.some((g) => g.id === initialGroup) ? initialGroup : "", team: teams.length === 1 ? teams[0].id : "", close: "", renewal: "",
    feeBasis: "", feeStatus: "", fee: "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const team = teams.find((t) => t.id === f.team);
  const save = () =>
    start(async () => {
      if (!f.group) return setErr("Pick a group.");
      if (!f.team) return setErr("Pick a team.");
      const r = await createProject(f);
      if (!r.ok) return setErr(r.error);
      router.push(`/projects/${r.id}`);
    });

  return (
    <>
      <form className="card form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="full"><label htmlFor="pn">Project name</label>
          <input id="pn" className="in" autoFocus value={f.name} onChange={set("name")} placeholder="For example Tax audit FY 2026-27" /></div>
        <div>
          <div className="lblrow"><label htmlFor="pg">Group name</label>
            {canAddGroup && <button type="button" className="lnk" style={{ fontSize: 13 }} onClick={() => setNewGroup(true)}>+ New group</button>}</div>
          <select id="pg" className="in" value={f.group} onChange={set("group")}>
            <option value="">Pick a group</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pt">Team</label>
          <select id="pt" className="in" value={f.team} onChange={set("team")}>
            {teams.length > 1 && <option value="">Pick a team</option>}
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {team && <div className="hint">Manager: {team.manager}</div>}
        </div>
        <div><label htmlFor="pc">Close date</label><input id="pc" type="date" className="in" value={f.close} onChange={set("close")} />
          <div className="hint">The project is due by this date</div></div>
        <div><label htmlFor="pr">Renewal date</label><input id="pr" type="date" className="in" value={f.renewal} min={f.close || undefined} onChange={set("renewal")} />
          <div className="hint">When the engagement comes up for renewal</div></div>
        <div className="sec">Fee</div>
        <div><label htmlFor="fb">Fee basis</label>
          <select id="fb" className="in" value={f.feeBasis} onChange={set("feeBasis")}><option value="">Pick one</option>{FEE_BASIS.map((v) => <option key={v}>{v}</option>)}</select></div>
        <div><label htmlFor="fs">Fee status</label>
          <select id="fs" className="in" value={f.feeStatus} onChange={set("feeStatus")}><option value="">Pick one</option>{FEE_STATUS.map((v) => <option key={v}>{v}</option>)}</select></div>
        <div><label htmlFor="fe">Fee (INR)</label><input id="fe" className="in" inputMode="decimal" value={f.fee} onChange={set("fee")} placeholder="0" /></div>
        <div className="full">
          <div className="lab" style={{ marginBottom: 6 }}>Added automatically</div>
          <div className="auto">
            <span style={{ flex: 1 }}><b>Billing and archive</b>
              <span className="sm" style={{ display: "block" }}>Due {f.close ? dmy(f.close) : "on the close date"} · the last step of every project</span></span>
            <span className="tag">Not started</span>
          </div>
        </div>
        {err && <p className="err full" role="alert">{err}</p>}
        <div className="bar full" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn o" onClick={() => router.back()}>Cancel</button>
          <button className="btn" disabled={busy}>Create project</button>
        </div>
      </form>
      {newGroup && (
        <GroupDialog onClose={() => setNewGroup(false)}
          onCreated={(id) => { setNewGroup(false); setF((x) => ({ ...x, group: id })); router.refresh(); }} />
      )}
    </>
  );
}
