"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { editProject } from "@/features/projects/project.actions";
import type { Currency } from "@/types";
import { FEE_STATUS } from "@/config/statuses";
import GroupCombo from "@/features/client-groups/components/GroupCombo";

type Group = { id: string; code: number; name: string };
type Team = { id: string; name: string };
type Project = {
  id: string; name: string; client_group_id: string; team_id: string; close_date: string | null; renewal_date: string | null;
  fee: number | null; fee_currency: Currency; fee_status: string | null;
};

// "Edit project" on the project page: name, group, team, close and renewal dates, fee and fee status. The fee is
// required on every project. Teams offered: every team for the admin, a senior's or partner's own teams. Moving to
// another team keeps open work's doer and reviewer where they are in the new team; the rest are picked at random
// from it by the database (question 48, 2026-12-22).
export default function EditProject({ project, groups, teams }: { project: Project; groups: Group[]; teams: Team[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const initial = () => ({
    name: project.name, group: project.client_group_id, team: project.team_id, close: project.close_date ?? "", renewal: project.renewal_date ?? "",
    feeStatus: project.fee_status ?? "", fee: project.fee == null ? "" : project.fee.toLocaleString(project.fee_currency === "USD" ? "en-US" : "en-IN", { maximumFractionDigits: 2 }),
    currency: project.fee_currency,
  });
  const [f, setF] = useState(initial);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const close = () => { setOpen(false); setErr(""); };
  const save = () =>
    start(async () => {
      const r = await editProject(project.id, f);
      if (!r.ok) return setErr(r.error);
      close();
      router.refresh();
    });

  return (
    <>
      <button type="button" className="btn o" onClick={() => { setF(initial()); setOpen(true); }}>Edit project</button>
      {open && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="ep-t">
            <div className="hd">
              <div><h2 id="ep-t">Edit project</h2><div className="sm">Every change goes to the activity log</div></div>
              <button className="x" aria-label="Close" onClick={close}>×</button>
            </div>
            <form className="bd stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
              <div><label htmlFor="ep-n">Project name</label><input id="ep-n" className="in" autoFocus value={f.name} onChange={set("name")} /></div>
              <div><label htmlFor="ep-g">Group name</label>
                <GroupCombo id="ep-g" groups={groups} value={f.group} onChange={(id) => setF((x) => ({ ...x, group: id }))} /></div>
              <div><label htmlFor="ep-t2">Team</label>
                <select id="ep-t2" className="in" value={f.team} onChange={set("team")}>
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {f.team !== project.team_id && <div className="hint">Open work keeps its doer and reviewer if they are in the new team; anyone who is not is replaced at random from it</div>}</div>
              <div><label htmlFor="ep-c">Close date</label><input id="ep-c" type="date" className="in datef" value={f.close} onChange={set("close")} />
                <div className="hint">Billing and archive moves with it while it is open</div></div>
              <div><label htmlFor="ep-r">Renewal date</label><input id="ep-r" type="date" className="in datef" value={f.renewal} min={f.close || undefined} onChange={set("renewal")} /></div>
              <div><label htmlFor="ep-f">Fee</label><div className="feerow"><select className="in" aria-label="Currency" value={f.currency} onChange={set("currency")}><option value="INR">INR</option><option value="USD">USD</option></select><input id="ep-f" className="in r" inputMode="decimal" required value={f.fee} onChange={set("fee")} placeholder="For example 50,000" /></div></div>
              <div><label htmlFor="ep-s">Fee status</label>
                <select id="ep-s" className="in" value={f.feeStatus} onChange={set("feeStatus")}>
                  {!f.feeStatus && <option value="">Pick a fee status</option>}
                  {FEE_STATUS.map((v) => <option key={v}>{v}</option>)}
                </select></div>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="bar"><button className="btn" disabled={busy}>Save changes</button><button type="button" className="btn o" onClick={close}>Cancel</button></div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
