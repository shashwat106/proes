"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createProject } from "@/app/actions";

export default function NewProject({ teams, groups }: { teams: { id: string; name: string }[]; groups: { id: string; code: number; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const [f, setF] = useState({ name: "", group: groups[0]?.id ?? "", team: teams[0]?.id ?? "" });
  const save = () =>
    start(async () => {
      const r = await createProject(f.name, f.group, f.team);
      if (!r.ok) return setErr(r.error);
      setOpen(false); setErr(""); setF({ ...f, name: "" });
      router.refresh();
    });
  if (!teams.length) return null;
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>+ Create project</button>
      {open && (
        <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="np-t">
            <div className="hd"><h2 id="np-t">Create project</h2><button className="x" aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
            <div className="bd stack" style={{ gap: 14 }}>
              <div><label htmlFor="pn">Project name</label><input id="pn" className="in" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="For example GST compliance FY 2027-28" /></div>
              <div><label htmlFor="pg">Client group</label>
                <select id="pg" className="in" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })}>{groups.map((g) => <option key={g.id} value={g.id}>{g.code} · {g.name}</option>)}</select></div>
              {teams.length > 1 && (
                <div><label htmlFor="pt">Team</label>
                  <select id="pt" className="in" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
              )}
              <p className="sm">A manager&apos;s project waits for a partner to approve it. A partner&apos;s project starts straight away.</p>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="bar"><button className="btn" disabled={busy} onClick={save}>Create</button></div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
