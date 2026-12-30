"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createProject } from "@/features/projects/project.actions";
import { dmy, fdy } from "@/lib/utils/labels";
import { DEFAULT_FEE_STATUS, FEE_STATUS } from "@/config/statuses";
import { PEOPLE_HINT, subprojectTemplate, toSubprojectRows, type SubprojectTarget } from "@/features/imports/subproject-rows";
import { readRows } from "@/features/imports/read-file";
import GroupDialog from "@/features/client-groups/components/GroupDialog";
import GroupCombo from "@/features/client-groups/components/GroupCombo";
import type { Currency, Person } from "@/types";
import { showLoading } from "@/components/layout/show-loading";

type Group = { id: string; code: number; name: string };
type Team = { id: string; name: string };

// Create project. The code is automatic, and every project gets "Billing and archive",
// due on the close date (the database adds it). The admin can add the project's
// subprojects from an Excel file here too; they go in right after the project is created.
// Fee status starts at "Likely to change"; there is no fee basis (the user removed it).
export default function ProjectForm({ groups, teams, people, initialGroup = "" }: {
  groups: Group[]; teams: Team[]; people: Record<string, Person[]>; initialGroup?: string;
}) {
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const [newGroup, setNewGroup] = useState<string | null>(null);
  const [f, setF] = useState({
    name: "", group: groups.some((g) => g.id === initialGroup) ? initialGroup : "", team: teams.length === 1 ? teams[0].id : "", close: "", renewal: "",
    feeStatus: DEFAULT_FEE_STATUS, fee: "", currency: "INR" as Currency,
  });
  const [file, setFile] = useState("");
  const [data, setData] = useState<unknown[][] | null>(null);
  const [fileErr, setFileErr] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  // The file's doers and reviewers are looked up in the chosen team, so the rows are checked again when it changes.
  const into = useMemo<SubprojectTarget>(() => ({ code: 0, name: f.name, team: teams.find((t) => t.id === f.team)?.name ?? "the team (pick the team first)", people: people[f.team] ?? [] }),
    [f.name, f.team, teams, people]);
  const subs = useMemo(() => (data ? toSubprojectRows(data, into) : null), [data, into]);
  const good = (subs ?? []).filter((r) => !r.problem);
  const bad = (subs ?? []).filter((r) => r.problem);

  const read = async (file: File) => {
    setFileErr(""); setFile(file.name);
    const r = await readRows(file);
    if ("error" in r) { setData(null); return setFileErr(r.error); }
    if (!toSubprojectRows(r.rows, into).length) { setData(null); return setFileErr("The file has no subprojects."); }
    setData(r.rows);
  };
  const template = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([subprojectTemplate(false, people[f.team])], { type: "text/csv" }));
    a.download = "subprojects-template.csv"; a.click();
    URL.revokeObjectURL(a.href);
  };

  const save = () =>
    start(async () => {
      if (!f.group) return setErr("Pick a group.");
      if (!f.team) return setErr("Pick a team.");
      const r = await createProject(f, good.map((g) => ({ name: g.name, due: g.due, doer: g.doer?.id ?? "", reviewer: g.reviewer?.id ?? "" })));
      if (!r.ok) return setErr(r.error);
      showLoading(`/projects/${r.id}`);
      router.push(`/projects/${r.id}`);
    });

  return (
    <>
      <form className="card form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="full"><label htmlFor="pn">Project name</label>
          <input id="pn" className="in" autoFocus value={f.name} onChange={set("name")} placeholder="For example Tax audit FY 2026-27" /></div>
        <div>
          <div className="lblrow"><label htmlFor="pg">Group name</label>
            <button type="button" className="lnk" style={{ fontSize: 13 }} onClick={() => setNewGroup("")}>+ New group</button></div>
          <GroupCombo id="pg" groups={groups} value={f.group} onChange={(id) => setF((x) => ({ ...x, group: id }))}
            onCreate={(name) => setNewGroup(name)} />
        </div>
        <div>
          <label htmlFor="pt">Team</label>
          <select id="pt" className="in" value={f.team} onChange={set("team")}>
            {teams.length > 1 && <option value="">Pick a team</option>}
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div><label htmlFor="pc">Close date</label><input id="pc" type="date" className="in datef" value={f.close} onChange={set("close")} />
          <div className="hint">The project is due by this date</div></div>
        <div><label htmlFor="pr">Renewal date</label><input id="pr" type="date" className="in datef" value={f.renewal} min={f.close || undefined} onChange={set("renewal")} />
          <div className="hint">When the engagement comes up for renewal</div></div>
        <div className="sec">Fee</div>
        <div><label htmlFor="fe">Fee</label><div className="feerow"><select className="in" aria-label="Currency" value={f.currency} onChange={set("currency")}><option value="INR">INR</option><option value="USD">USD</option></select><input id="fe" className="in r" inputMode="decimal" required value={f.fee} onChange={set("fee")} placeholder="For example 50,000" /></div></div>
        <div><label htmlFor="fs">Fee status</label>
          <select id="fs" className="in" value={f.feeStatus} onChange={set("feeStatus")}>{FEE_STATUS.map((v) => <option key={v}>{v}</option>)}</select></div>

          <div className="sec">Subprojects</div>
          <div className="full">
            <input ref={pick} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) read(x); e.target.value = ""; }} />
            {!subs ? (
              <div className="subimp">
                <button type="button" className="btn o s" onClick={() => pick.current?.click()}>Import subprojects</button>
                <span className="sm">Optional. An Excel file with Subproject name, Due date (DD-MM-YYYY), Doer and Reviewer. {PEOPLE_HINT} <button type="button" className="lnk" onClick={template}>Download template</button></span>
              </div>
            ) : (
              <div className="ipre">
                <div className="lblrow" style={{ padding: "10px 14px", flexWrap: "wrap", gap: 10 }}>
                  <span style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <b>{file}</b>
                    <span className="chip ok">{good.length} ready</span>
                    {bad.length > 0 && <span className="chip no">{bad.length} skipped</span>}
                  </span>
                  <span className="bar" style={{ gap: 14 }}>
                    <button type="button" className="lnk" style={{ fontSize: 13 }} onClick={() => pick.current?.click()}>Choose another file</button>
                    <button type="button" className="lnk" style={{ fontSize: 13 }} onClick={() => { setData(null); setFile(""); }}>Remove</button>
                  </span>
                </div>
                <div className="tblwrap" style={{ maxHeight: 260, overflow: "auto" }}>
                  <table className="tbl">
                    <thead><tr><th>Row</th><th>Subproject</th><th>Due</th><th>Doer</th><th>Reviewer</th><th className="hide" /></tr></thead>
                    <tbody>
                      {subs.map((r) => (
                        <tr key={r.line} className={r.problem ? "bad" : ""}>
                          <td className="sm">{r.line}</td><td>{r.name}</td>
                          <td style={{ whiteSpace: "nowrap" }}>{dmy(r.due)}</td>
                          <td>{r.doer?.full_name ?? (r.doerText || <span className="sm">At random</span>)}</td>
                          <td>{r.reviewer?.full_name ?? (r.reviewerText || <span className="sm">At random</span>)}</td>
                          <td className="hide">{r.problem ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {fileErr && <p className="err" role="alert" style={{ marginTop: 10 }}>{fileErr}</p>}
          </div>

        <div className="full">
          <div className="lab" style={{ marginBottom: 6 }}>Added automatically</div>
          <div className="auto">
            <span style={{ flex: 1 }}><b>Billing and archive</b>
              <span className="sm" style={{ display: "block" }}>Due {f.close ? fdy(f.close) : "on the close date"} · the last step of every project</span></span>
            <span className="tag">Not started</span>
          </div>
        </div>
        {err && <p className="err full" role="alert">{err}</p>}
        <div className="bar full">
          <button className="btn" disabled={busy}>{good.length ? `Create project and ${good.length} subproject${good.length === 1 ? "" : "s"}` : "Create project"}</button>
          <button type="button" className="btn o" onClick={() => router.back()}>Cancel</button>
        </div>
      </form>
      {newGroup !== null && (
        <GroupDialog initialName={newGroup} onClose={() => setNewGroup(null)}
          onCreated={(id) => { setNewGroup(null); setF((x) => ({ ...x, group: id })); router.refresh(); }} />
      )}
    </>
  );
}
