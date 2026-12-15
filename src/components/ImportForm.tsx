"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importSubprojects } from "@/app/actions";
import { dmy } from "@/lib/labels";

type Proj = { code: number; name: string; team: string };
type Row = { line: number; code: string; name: string; due: string; proj?: Proj; problem?: string };

// Import subprojects from Excel (.xlsx or .csv).
//  * A project picked at the top: every row goes into it. Columns: subproject name, due date (DD-MM-YYYY).
//  * "From the file": the first column is the project code, so one file can fill several projects.
// Bad rows are shown in red and skipped; the rest go in as Not started, to the team the project was given.
// The team then sets doer and reviewer with Select all.
export default function ImportForm({ projects, initial, doneHref = "/projects" }: { projects: Proj[]; initial?: string; doneHref?: string }) {
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [data, setData] = useState<unknown[][] | null>(null);
  const [target, setTarget] = useState(initial && projects.some((p) => String(p.code) === initial) ? initial : "");
  // One project (picked here) or several (project code in the file's first column).
  const [mode, setMode] = useState<"one" | "many">("one");
  const eff = mode === "one" ? target : "";
  const ready = mode === "many" || !!target;
  const proj = projects.find((p) => String(p.code) === target);
  const rows = useMemo(() => (data && ready ? toRows(data, eff, projects) : null), [data, ready, eff, projects]);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const [busy, start] = useTransition();
  const good = (rows ?? []).filter((r) => !r.problem);
  const bad = (rows ?? []).filter((r) => r.problem);

  const read = async (f: File) => {
    setErr(""); setDone(null); setFile(f.name);
    try {
      let raw: unknown[][];
      if (/\.csv$/i.test(f.name)) raw = parseCsv(await f.text());
      else if (/\.xlsx$/i.test(f.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        raw = (await readSheet(f)) as unknown[][];
      } else { setData(null); return setErr("Choose an .xlsx or .csv file."); }
      if (!raw.some((r) => r.some((v) => String(v ?? "").trim()))) { setData(null); return setErr("The file has no rows."); }
      setData(raw);
    } catch {
      setData(null); setErr("This file could not be read. Save it as .xlsx or .csv and try again.");
    }
  };

  const save = () =>
    start(async () => {
      const r = await importSubprojects(good.map((g) => ({ code: Number(g.code), name: g.name, due: g.due })));
      if (!r.ok) return setErr(r.error);
      setDone(r.added ?? good.length); setData(null);
      router.refresh();
    });

  const template = () => {
    const csv = mode === "one"
      ? "Subproject name,Due date (DD-MM-YYYY)\nGSTR-1 July,11-08-2027\n"
      : "Project code,Subproject name,Due date (DD-MM-YYYY)\n20015,GSTR-1 July,11-08-2027\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "subprojects-template.csv"; a.click();
    URL.revokeObjectURL(a.href);
  };

  const teams = [...new Set(good.map((g) => g.proj!.team))];

  if (done != null) {
    return (
      <div className="card" style={{ padding: 28 }}>
        <h2 style={{ margin: "0 0 6px" }}>{done} subproject{done === 1 ? "" : "s"} added</h2>
        <p className="sm" style={{ margin: "0 0 18px" }}>They show in each project as Not started. The team sets doer and reviewer with Select all.</p>
        <div className="bar"><button className="btn" onClick={() => router.push(doneHref)}>Done</button>
          <button className="btn o" onClick={() => { setDone(null); setFile(""); }}>Import another file</button></div>
      </div>
    );
  }

  const cols = [...(mode === "one" ? [] : ["Project code"]), "Subproject name", "Due date (DD-MM-YYYY)"];
  const choose = () => { if (ready) pick.current?.click(); };

  return (
    <div className="card imp">
      <section className="isec">
        <div className="ihd"><span className="stepn">1</span><h2>Where do the subprojects go?</h2></div>
        <div className="seg" role="radiogroup" aria-label="Import into">
          <button role="radio" aria-checked={mode === "one"} className={mode === "one" ? "on" : ""} onClick={() => setMode("one")}>One project</button>
          <button role="radio" aria-checked={mode === "many"} className={mode === "many" ? "on" : ""} onClick={() => setMode("many")}>Several projects</button>
        </div>
        {mode === "one" ? (
          <div style={{ marginTop: 14 }}>
            <select className="in" aria-label="Project" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Pick a project</option>
              {projects.map((p) => <option key={p.code} value={String(p.code)}>{p.code} · {p.name}</option>)}
            </select>
            <div className="hint">{proj ? `Goes to ${proj.team}, the team this project was given.` : "Every row in the file goes into this project."}</div>
          </div>
        ) : (
          <p className="sm" style={{ margin: "12px 0 0" }}>Put each row&apos;s project code in the first column. Each subproject goes to its project&apos;s team.</p>
        )}
      </section>

      <section className="isec">
        <div className="ihd"><span className="stepn">2</span><h2>Add the Excel file</h2>
          <button className="lnk" style={{ marginLeft: "auto", fontSize: 13 }} onClick={template}>Download template</button></div>
        <input ref={pick} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ""; }} />
        {!rows && (
          <>
            <button type="button" className={`drop ${over ? "on" : ""}`} disabled={!ready} onClick={choose}
              onDragOver={(e) => { e.preventDefault(); if (ready) setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && ready) read(f); }}>
              <span className="dico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg></span>
              <b>{ready ? "Drop the file here, or click to choose" : "Pick a project first"}</b>
              <span className="sm">.xlsx or .csv · one row per subproject</span>
            </button>
            <div className="icols"><span className="sm">Columns, in this order</span>
              {cols.map((c, i) => <span key={c} className="chip"><span className="cn">{i + 1}</span>{c}</span>)}</div>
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
                <thead><tr><th>Row</th>{!eff && <th>Project</th>}<th>Subproject</th><th>Due</th>{!eff && <th className="hide">Team</th>}{eff && <th className="hide" />}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line} className={r.problem ? "bad" : ""}>
                      <td className="sm">{r.line}</td>
                      {!eff && <td><span className="num" style={r.problem ? { color: "inherit" } : undefined}>{r.code}</span>{r.proj && <span className="sm"> · {r.proj.name}</span>}</td>}
                      <td>{r.name}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{r.due ? dmy(r.due) : ""}</td>
                      <td className="hide">{r.problem ?? (eff ? "" : r.proj!.team)}</td>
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
          <span className="sm">{bad.length ? `${bad.length} row${bad.length > 1 ? "s" : ""} in red will be skipped. ` : ""}{good.length ? `${good.length} go${good.length === 1 ? "es" : ""} in as Not started${teams.length === 1 ? ` for ${teams[0]}` : ""}.` : "Nothing to import."}</span>
          <span className="bar">
            <button className="btn" disabled={busy || !good.length} onClick={save}>Import {good.length} subproject{good.length === 1 ? "" : "s"}</button>
            <button className="btn o" onClick={() => { setData(null); setFile(""); }}>Cancel</button>
          </span>
        </div>
      )}
    </div>
  );
}

// Turn sheet rows into checked rows. With a project picked, columns are name and due date
// (a leading project-code column is ignored if present); otherwise code, name, due date.
function toRows(data: unknown[][], target: string, projects: Proj[]): Row[] {
  const out: Row[] = [];
  data.forEach((raw, i) => {
    const cells = raw.map((v) => (v instanceof Date ? v : String(v ?? "").trim()));
    if (!cells.some((v) => v)) return;
    let [c, n, d] = cells;
    if (target) {
      if (cells.length >= 3 && /^\d+$/.test(String(cells[0])) && cells[2]) { n = cells[1]; d = cells[2]; } else { n = cells[0]; d = cells[1]; }
      c = target;
    }
    const due = toIso(d);
    if (i === 0 && !due && (target || !/^\d+$/.test(String(c)))) return; // header row
    const code = String(c ?? ""), name = String(n ?? "");
    const proj = projects.find((p) => String(p.code) === code);
    out.push({
      line: i + 1, code, name, due, proj,
      problem: !proj ? "No project with this code" : !name ? "No subproject name" : !due ? "Due date must be DD-MM-YYYY" : undefined,
    });
  });
  return out;
}

// DD-MM-YYYY (or DD/MM/YYYY), or an Excel date cell → YYYY-MM-DD. Empty when it isn't a real date.
function toIso(v: unknown): string {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const m = String(v ?? "").match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (!m) return "";
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(iso + "T00:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
}

// Small CSV reader: commas, quoted fields with "" escapes, CRLF or LF.
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}
