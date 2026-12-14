"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Person } from "@/lib/data";
import { createSubproject } from "@/app/actions";

// Add a subproject to a project. For a team member it becomes a request the manager approves;
// for the manager or a partner it is added straight away. The database decides which.
export default function RequestSub({
  me, projects, people, peopleByTeam, fixedProject, label = "+ Request subproject",
}: {
  me: string; projects: { id: string; code: number; name: string; team_id?: string }[]; people: Person[];
  peopleByTeam?: Record<string, Person[]>; fixedProject?: string; label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  // A team member picks only from the chosen project's team.
  const optionsFor = (projectId: string) => {
    const team = projects.find((p) => p.id === projectId)?.team_id;
    return peopleByTeam && team ? peopleByTeam[team] ?? [] : people;
  };
  const defaults = (projectId: string) => {
    const opts = optionsFor(projectId);
    const doer = opts.some((p) => p.id === me) ? me : opts[0]?.id ?? "";
    return { doer, reviewer: opts.find((p) => p.id !== doer)?.id ?? "" };
  };
  const first = fixedProject ?? projects[0]?.id ?? "";
  const [f, setF] = useState({ project: first, name: "", category: "statutory", due: "", ...defaults(first) });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF(k === "project" ? { ...f, project: e.target.value, ...defaults(e.target.value) } : { ...f, [k]: e.target.value });
  const opts = optionsFor(f.project);

  const save = () =>
    start(async () => {
      const r = await createSubproject(f.project, f.name, f.category, f.due, f.doer, f.reviewer);
      if (!r.ok) return setErr(r.error);
      setOpen(false); setErr(""); setF({ ...f, name: "", due: "" });
      router.refresh();
    });

  return (
    <>
      <button className={fixedProject ? "btn o s" : "btn"} onClick={() => setOpen(true)} aria-label={fixedProject ? "Add subproject" : undefined}>{label}</button>
      {open && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="rq-t">
            <div className="hd"><h2 id="rq-t">{fixedProject ? "Add subproject" : "Request a subproject"}</h2><button className="x" aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
            <div className="bd stack" style={{ gap: 14 }}>
              {!fixedProject && (
                <div><label htmlFor="rp">Project</label>
                  <select id="rp" className="in" value={f.project} onChange={set("project")}>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></div>
              )}
              <div><label htmlFor="rn">Name</label><input id="rn" className="in" value={f.name} onChange={set("name")} placeholder="For example GSTR-3B, July" autoFocus /></div>
              <div className="grid" style={{ gap: 12 }}>
                <div><label htmlFor="rd">Due</label><input id="rd" type="date" className="in" value={f.due} onChange={set("due")} /></div>
                <div><label htmlFor="rc">Category</label>
                  <select id="rc" className="in" value={f.category} onChange={set("category")}>
                    <option value="statutory">Statutory</option><option value="non_statutory">Non-statutory</option><option value="meeting">Meeting action</option>
                  </select></div>
                <div><label htmlFor="rdo">Doer</label><select id="rdo" className="in" value={f.doer} onChange={set("doer")}>{opts.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
                <div><label htmlFor="rre">Reviewer</label><select id="rre" className="in" value={f.reviewer} onChange={set("reviewer")}>{opts.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></div>
              </div>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="bar"><button className="btn" disabled={busy} onClick={save}>{fixedProject ? "Add" : "Send for approval"}</button></div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
