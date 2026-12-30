"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importProjects } from "@/features/imports/import.actions";
import { type ImportProjectRow } from "@/features/imports/import.types";
import { dmy, groupNo, money, NONE } from "@/lib/utils/labels";
import { type Existing, type Group, type Team, toRows } from "@/features/imports/project-rows";
import { readRows } from "@/features/imports/read-file";
import { IMPORT_LIMITS } from "@/config/business-rules";
import { showLoading } from "@/components/layout/show-loading";

// Import projects from Excel (.xlsx or .csv), built like the subproject import.
//  * One group picked at the top: every row is a project for it.
//  * "Several groups": the first column is the group (its name, or its number such as G-001).
//  * "Use our project numbers": one more column, the firm's own number, which the project keeps. Empty = the app gives one.
// Each project goes in as Active with its own code and "Billing and archive", exactly as if it had been
// created by hand. Rows with a problem are shown in red and skipped.
export default function ProjectImportForm({ groups, teams, existing, initialGroup, doneHref }: {
  groups: Group[]; teams: Team[]; existing: Existing[]; initialGroup?: string; doneHref: string;
}) {
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [data, setData] = useState<unknown[][] | null>(null);
  const [target, setTarget] = useState(initialGroup && groups.some((g) => g.id === initialGroup) ? initialGroup : "");
  const [mode, setMode] = useState<"one" | "many">("one");
  const [numbered, setNumbered] = useState(false);
  const eff = mode === "one" ? target : "";
  const ready = mode === "many" || !!target;
  const group = groups.find((g) => g.id === target);
  const rows = useMemo(() => (data && ready ? toRows(data, eff, groups, teams, existing, numbered) : null), [data, ready, eff, groups, teams, existing, numbered]);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const [busy, start] = useTransition();
  const good = (rows ?? []).filter((r) => !r.problem);
  const tooMany = good.length > IMPORT_LIMITS.projects;
  const bad = (rows ?? []).filter((r) => r.problem);

  const read = async (f: File) => {
    setErr(""); setDone(null); setFile(f.name);
    const r = await readRows(f);
    if ("error" in r) { setData(null); return setErr(r.error); }
    setData(r.rows);
  };

  const save = () =>
    start(async () => {
      const out: ImportProjectRow[] = good.map((g) => ({
        group: g.group!.id, code: g.number, name: g.name, team: g.team!.id, close: g.close, renewal: g.renewal,
        fee_basis: "", fee_status: g.feeStatus, fee: g.fee, currency: g.currency,
      }));
      const r = await importProjects(out);
      if (!r.ok) return setErr(r.error);
      setDone(r.added ?? good.length); setData(null);
      router.refresh();
    });

  const cols = [...(mode === "one" ? [] : ["Group"]), ...(numbered ? ["Project number"] : []), "Project name", "Team", "Close date (DD-MM-YYYY)", "Renewal date", "Fee status", "Fee"];
  const template = () => {
    const sample = [...(mode === "one" ? [] : ["ABC Group"]), ...(numbered ? ["3801"] : []), "Tax audit FY 2027-28", teams[0]?.name ?? "Team A", "31-03-2028", "30-04-2028", "Likely to change", "150000"];
    const csv = [cols, sample].map((r) => r.map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\n") + "\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = numbered ? "projects-with-numbers-template.csv" : "projects-template.csv"; a.click();
    URL.revokeObjectURL(a.href);
  };

  if (done != null) {
    return (
      <div className="card" style={{ padding: 28 }}>
        <h2 style={{ margin: "0 0 6px" }}>{done} project{done === 1 ? "" : "s"} added</h2>
        <p className="sm" style={{ margin: "0 0 18px" }}>Each one is Active, has its own number, and starts with Billing and archive. Add their subprojects next.</p>
        <div className="bar"><button className="btn" onClick={() => { showLoading(doneHref); router.push(doneHref); }}>Done</button>
          <button className="btn o" onClick={() => { setDone(null); setFile(""); }}>Import another file</button></div>
      </div>
    );
  }

  const choose = () => { if (ready) pick.current?.click(); };

  return (
    <div className="card imp">
      <section className="isec">
        <div className="ihd"><span className="stepn">1</span><h2>Which group are the projects for?</h2></div>
        <div className="seg" role="radiogroup" aria-label="Import for">
          <button role="radio" aria-checked={mode === "one"} className={mode === "one" ? "on" : ""} onClick={() => setMode("one")}>One group</button>
          <button role="radio" aria-checked={mode === "many"} className={mode === "many" ? "on" : ""} onClick={() => setMode("many")}>Several groups</button>
        </div>
        {mode === "one" ? (
          <div style={{ marginTop: 14 }}>
            <select className="in" aria-label="Group" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Pick a group</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{groupNo(g.code)} · {g.name}</option>)}
            </select>
            <div className="hint">{group ? `Every row becomes a project for ${group.name}.` : "Every row in the file becomes a project for this group."}</div>
          </div>
        ) : (
          <p className="sm" style={{ margin: "12px 0 0" }}>Put each row&apos;s group in the first column: its name, or its number such as G-001.</p>
        )}
      </section>

      <section className="isec">
        <div className="ihd"><span className="stepn">2</span><h2>Do the projects already have a number?</h2></div>
        <div className="seg" role="radiogroup" aria-label="Project numbers">
          <button role="radio" aria-checked={!numbered} className={numbered ? "" : "on"} onClick={() => setNumbered(false)}>No, give new numbers</button>
          <button role="radio" aria-checked={numbered} className={numbered ? "on" : ""} onClick={() => setNumbered(true)}>Yes, use our numbers</button>
        </div>
        <p className="sm" style={{ margin: "12px 0 0" }}>{numbered
          ? "The file has one more column, Project number, just before the project name. Leave it empty for a project that has no number yet, and the app gives one."
          : "Every project gets the next number automatically."}</p>
      </section>

      <section className="isec">
        <div className="ihd"><span className="stepn">3</span><h2>Add the Excel file</h2>
          <button className="lnk" style={{ marginLeft: "auto", fontSize: 13 }} onClick={template}>Download template</button></div>
        <input ref={pick} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ""; }} />
        {!rows && (
          <>
            <button type="button" className={`drop ${over ? "on" : ""}`} disabled={!ready} onClick={choose}
              onDragOver={(e) => { e.preventDefault(); if (ready) setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && ready) read(f); }}>
              <span className="dico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg></span>
              <b>{ready ? "Drop the file here, or click to choose" : "Pick a group first"}</b>
              <span className="sm">.xlsx or .csv · one row per project</span>
            </button>
            <div className="icols"><span className="sm">Columns, in this order</span>
              {cols.map((c, i) => <span key={c} className="chip"><span className="cn">{i + 1}</span>{c}</span>)}</div>
            <p className="sm" style={{ margin: "10px 0 0" }}>Project name, team and close date are needed. Every project needs a fee, in rupees unless it says USD, like 750 USD. Renewal date can be left empty; an empty fee status means Likely to change.</p>
          </>
        )}
        {err && <p className="err" role="alert" style={{ marginTop: 12 }}>{err}</p>}
        {rows && (
          <div className="ipre">
            <div className="lblrow" style={{ padding: "12px 14px", flexWrap: "wrap", gap: 10 }}>
              <span style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <b>{file}</b>
                <span className="chip ok">{good.length} ready</span>
                {bad.length > 0 && <span className="chip no">{bad.length} skipped</span>}
              </span>
              <button className="lnk" style={{ fontSize: 13 }} onClick={choose}>Choose another file</button>
            </div>
            <div className="tblwrap">
              <table className="tbl">
                <thead><tr><th>Row</th>{!eff && <th>Group</th>}{numbered && <th>No.</th>}<th>Project</th><th>Team</th><th>Close</th><th className="r">Fee</th><th className="hide" /></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line} className={r.problem ? "bad" : ""}>
                      <td className="sm">{r.line}</td>
                      {!eff && <td>{r.group?.name ?? r.groupText}</td>}
                      {numbered && <td className="num">{r.number || <span className="sm">New</span>}</td>}
                      <td>{r.name}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{r.team?.name ?? r.teamText}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{dmy(r.close)}</td>
                      <td className="r" style={{ whiteSpace: "nowrap" }}>{r.fee ? money(Number(r.fee), r.currency) : NONE}</td>
                      <td className="hide">{r.problem ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {rows && (
        <div className="ifoot">
          <span className="sm">{bad.length ? `${bad.length} row${bad.length > 1 ? "s" : ""} in red will be skipped. ` : ""}{tooMany ? <span className="err">At most {IMPORT_LIMITS.projects} projects go in at a time. Split the file and import it in parts.</span> : good.length ? `${good.length} go${good.length === 1 ? "es" : ""} in as Active.` : "Nothing can be imported yet."}</span>
          <span className="bar">
            <button className="btn" disabled={busy || !good.length || tooMany} onClick={save}>Import {good.length} project{good.length === 1 ? "" : "s"}</button>
            <button className="btn o" onClick={() => { setData(null); setFile(""); }}>Cancel</button>
          </span>
        </div>
      )}
    </div>
  );
}
