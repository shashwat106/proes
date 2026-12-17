"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createProject } from "@/features/projects/project.actions";
import { dmy, fdy } from "@/lib/utils/labels";
import { DEFAULT_FEE_STATUS, FEE_STATUS } from "@/config/statuses";
import { isHeaderRow, parseCsv, subprojectRoom, toIso } from "@/lib/utils/sheet";
import GroupDialog from "@/features/client-groups/components/GroupDialog";
import GroupCombo from "@/features/client-groups/components/GroupCombo";

type Group = { id: string; code: number; name: string };
type Team = { id: string; name: string; manager: string };
type SubRow = { line: number; name: string; due: string; problem?: string };

// Create project. The code is automatic, and every project gets "Billing and archive",
// due on the close date (the database adds it). The admin and partners can add the project's
// subprojects from an Excel file here too; they go in right after the project is created.
// Fee status starts at "Likely to change"; there is no fee basis (the user removed it).
export default function ProjectForm({ groups, teams, canAddGroup, canImport = false, initialGroup = "" }: {
  groups: Group[]; teams: Team[]; canAddGroup: boolean; canImport?: boolean; initialGroup?: string;
}) {
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const [newGroup, setNewGroup] = useState<string | null>(null);
  const [f, setF] = useState({
    name: "", group: groups.some((g) => g.id === initialGroup) ? initialGroup : "", team: teams.length === 1 ? teams[0].id : "", close: "", renewal: "",
    feeStatus: DEFAULT_FEE_STATUS, fee: "",
  });
  const [file, setFile] = useState("");
  const [subs, setSubs] = useState<SubRow[] | null>(null);
  const [fileErr, setFileErr] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const team = teams.find((t) => t.id === f.team);
  const good = (subs ?? []).filter((r) => !r.problem);
  const bad = (subs ?? []).filter((r) => r.problem);

  const read = async (file: File) => {
    setFileErr(""); setFile(file.name);
    try {
      let raw: unknown[][];
      if (/\.csv$/i.test(file.name)) raw = parseCsv(await file.text());
      else if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        raw = (await readSheet(file)) as unknown[][];
      } else { setSubs(null); return setFileErr("Choose an .xlsx or .csv file."); }
      const rows = toSubRows(raw);
      if (!rows.length) { setSubs(null); return setFileErr("The file has no subprojects."); }
      setSubs(rows);
    } catch {
      setSubs(null); setFileErr("This file could not be read. Save it as .xlsx or .csv and try again.");
    }
  };
  const template = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["Subproject name,Due date (DD-MM-YYYY)\nGSTR-1 July,11-08-2027\n"], { type: "text/csv" }));
    a.download = "subprojects-template.csv"; a.click();
    URL.revokeObjectURL(a.href);
  };

  const save = () =>
    start(async () => {
      if (!f.group) return setErr("Pick a group.");
      if (!f.team) return setErr("Pick a team.");
      const r = await createProject(f, good.map((g) => ({ name: g.name, due: g.due })));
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
            {canAddGroup && <button type="button" className="lnk" style={{ fontSize: 13 }} onClick={() => setNewGroup("")}>+ New group</button>}</div>
          <GroupCombo id="pg" groups={groups} value={f.group} onChange={(id) => setF((x) => ({ ...x, group: id }))}
            onCreate={canAddGroup ? (name) => setNewGroup(name) : undefined} />
        </div>
        <div>
          <label htmlFor="pt">Team</label>
          <select id="pt" className="in" value={f.team} onChange={set("team")}>
            {teams.length > 1 && <option value="">Pick a team</option>}
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {team && <div className="hint">Manager: {team.manager}</div>}
        </div>
        <div><label htmlFor="pc">Close date</label><input id="pc" type="date" className="in datef" value={f.close} onChange={set("close")} />
          <div className="hint">The project is due by this date</div></div>
        <div><label htmlFor="pr">Renewal date</label><input id="pr" type="date" className="in datef" value={f.renewal} min={f.close || undefined} onChange={set("renewal")} />
          <div className="hint">When the engagement comes up for renewal</div></div>
        <div className="sec">Fee</div>
        <div><label htmlFor="fe">Fee (INR)</label><input id="fe" className="in r" inputMode="decimal" value={f.fee} onChange={set("fee")} placeholder="0" /></div>
        <div><label htmlFor="fs">Fee status</label>
          <select id="fs" className="in" value={f.feeStatus} onChange={set("feeStatus")}>{FEE_STATUS.map((v) => <option key={v}>{v}</option>)}</select></div>

        {canImport && (
          <>
            <div className="sec">Subprojects</div>
            <div className="full">
              <input ref={pick} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) read(x); e.target.value = ""; }} />
              {!subs ? (
                <div className="subimp">
                  <button type="button" className="btn o s" onClick={() => pick.current?.click()}>Import subprojects</button>
                  <span className="sm">Optional. An Excel file with Subproject name and Due date (DD-MM-YYYY). <button type="button" className="lnk" onClick={template}>Download template</button></span>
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
                      <button type="button" className="lnk" style={{ fontSize: 13 }} onClick={() => { setSubs(null); setFile(""); }}>Remove</button>
                    </span>
                  </div>
                  <div className="tblwrap" style={{ maxHeight: 260, overflow: "auto" }}>
                    <table className="tbl">
                      <thead><tr><th>Row</th><th>Subproject</th><th>Due</th><th className="hide" /></tr></thead>
                      <tbody>
                        {subs.map((r) => (
                          <tr key={r.line} className={r.problem ? "bad" : ""}>
                            <td className="sm">{r.line}</td><td>{r.name}</td>
                            <td style={{ whiteSpace: "nowrap" }}>{dmy(r.due)}</td>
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
          </>
        )}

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

// Rows of the subprojects file: name, due date. A heading row (column names) is skipped; a leading project-code
// column is ignored. A new project has numbers 101 to 999, so room for 899 subprojects.
function toSubRows(data: unknown[][]): SubRow[] {
  const out: SubRow[] = [];
  const room = subprojectRoom(null);
  let first = true, good = 0;
  data.forEach((raw, i) => {
    const cells = raw.map((v) => (v instanceof Date ? v : String(v ?? "").trim()));
    if (!cells.some((v) => v)) return;
    const heading = first && isHeaderRow(cells);
    first = false;
    if (heading) return;
    const [n, d] = cells.length >= 3 && /^\d+$/.test(String(cells[0])) && cells[2] ? [cells[1], cells[2]] : [cells[0], cells[1]];
    const due = toIso(d);
    const name = String(n ?? "");
    let problem = !name ? "No subproject name" : !due ? "Due date must be DD-MM-YYYY" : undefined;
    if (!problem && ++good > room) problem = `A project has room for ${room} subprojects (numbers 101 to 999)`;
    out.push({ line: i + 1, name, due, problem });
  });
  return out;
}
