"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { editProject } from "@/features/projects/project.actions";
import { FEE_STATUS } from "@/config/statuses";
import GroupCombo from "@/features/client-groups/components/GroupCombo";

type Group = { id: string; code: number; name: string };
type Project = {
  id: string; name: string; client_group_id: string; close_date: string | null; renewal_date: string | null;
  fee: number | null; fee_status: string | null;
};

// "Edit project" on the project page: name, group, close and renewal dates, fee and fee status. The team is not
// changed here (its people are the project's doers and reviewers). The fee is required on every project.
export default function EditProject({ project, groups }: { project: Project; groups: Group[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const initial = () => ({
    name: project.name, group: project.client_group_id, close: project.close_date ?? "", renewal: project.renewal_date ?? "",
    feeStatus: project.fee_status ?? "", fee: project.fee == null ? "" : project.fee.toLocaleString("en-IN", { maximumFractionDigits: 2 }),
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
              <div><label htmlFor="ep-c">Close date</label><input id="ep-c" type="date" className="in datef" value={f.close} onChange={set("close")} />
                <div className="hint">Billing and archive moves with it while it is open</div></div>
              <div><label htmlFor="ep-r">Renewal date</label><input id="ep-r" type="date" className="in datef" value={f.renewal} min={f.close || undefined} onChange={set("renewal")} /></div>
              <div><label htmlFor="ep-f">Fee (INR)</label><input id="ep-f" className="in r" inputMode="decimal" required value={f.fee} onChange={set("fee")} placeholder="For example 50,000" /></div>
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
