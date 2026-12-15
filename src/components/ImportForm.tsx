"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importSubprojects } from "@/app/actions";
import { dmy } from "@/lib/labels";

type Proj = { code: number; name: string; team: string };
type Row = { line: number; code: string; name: string; due: string; proj?: Proj; problem?: string };

// Import subprojects from Excel (.xlsx or .csv). Columns: project code, subproject name, due date (DD-MM-YYYY).
// Rows with an unknown project code are shown in red and skipped; the rest go in as Not started,
// to the team the project was given. The team then sets doer and reviewer with Select all.
export default function ImportForm({ projects }: { projects: Proj[] }) {
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const [busy, start] = useTransition();
  const good = (rows ?? []).filter((r) => !r.problem);
  const bad = (rows ?? []).filter((r) => r.problem);

  const read = async (f: File) => {
    setErr(""); setDone(null); setFile(f.name);
    try {
      let data: unknown[][];
      if (/\.csv$/i.test(f.name)) data = parseCsv(await f.text());
      else if (/\.xlsx$/i.test(f.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        data = (await readSheet(f)) as unknown[][];
      } else { setRows(null); return setErr("Choose an .xlsx or .csv file."); }
      const out: Row[] = [];
      data.forEach((cells, i) => {
        const [c, n, d] = cells.map((v) => (v instanceof Date ? v : String(v ?? "").trim()));
        if (i === 0 && !/^\d+$/.test(String(c))) return; // header row
        if (!c && !n && !d) return;
        const code = String(c), name = String(n ?? "");
        const due = toIso(d);
        const proj = projects.find((p) => String(p.code) === code);
        out.push({
          line: i + 1, code, name, due, proj,
          problem: !proj ? "No project with this code" : !name ? "No subproject name" : !due ? "Due date must be DD-MM-YYYY" : undefined,
        });
      });
      if (!out.length) { setRows(null); return setErr("The file has no rows."); }
      setRows(out);
    } catch {
      setRows(null); setErr("This file could not be read. Save it as .xlsx or .csv and try again.");
    }
  };

  const save = () =>
    start(async () => {
      const r = await importSubprojects(good.map((g) => ({ code: Number(g.code), name: g.name, due: g.due })));
      if (!r.ok) return setErr(r.error);
      setDone(r.added ?? good.length); setRows(null);
      router.refresh();
    });

  const template = () => {
    const csv = "Project code,Subproject name,Due date (DD-MM-YYYY)\n20015,GSTR-1 July,11-08-2027\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "subprojects-template.csv"; a.click();
    URL.revokeObjectURL(a.href);
  };

  const teams = [...new Set(good.map((g) => g.proj!.team))];

  if (done != null) {
    return (
      <div className="card" style={{ padding: 28 }}>
        <h2 style={{ margin: "0 0 6px" }}>{done} subprojects added</h2>
        <p className="sm" style={{ margin: "0 0 18px" }}>They show in each project as Not started. The team sets doer and reviewer with Select all.</p>
        <div className="bar"><button className="btn o" onClick={() => { setDone(null); setFile(""); }}>Import another file</button>
          <button className="btn" onClick={() => router.push("/projects")}>Done</button></div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <input ref={pick} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ""; }} />
      {!rows && (
        <>
          <button type="button" className={`drop ${over ? "on" : ""}`} onClick={() => pick.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) read(f); }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
            <b>Drop the Excel file here, or click to choose</b>
            <span className="sm">.xlsx or .csv · one row per subproject</span>
          </button>
          <div className="card" style={{ padding: "16px 20px" }}>
            <div className="lblrow"><span className="lab">Columns in the file</span><button className="lnk" style={{ fontSize: 13 }} onClick={template}>Download template</button></div>
            <div className="chips" style={{ margin: "10px 0" }}><span className="chip">Project code</span><span className="chip">Subproject name</span><span className="chip">Due date (DD-MM-YYYY)</span></div>
            <div className="sm">Each subproject goes into its project, and to the team the project was given when it was created.</div>
          </div>
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}
      {rows && (
        <div className="card">
          <div className="lblrow" style={{ padding: "14px 16px", flexWrap: "wrap", gap: 10 }}>
            <span style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <b>{file}</b>
              <span className="chip ok">{good.length} ready</span>
              {bad.length > 0 && <span className="chip no">{bad.length} skipped</span>}
            </span>
            <button className="lnk" style={{ fontSize: 13 }} onClick={() => pick.current?.click()}>Choose another file</button>
          </div>
          <div className="tblwrap">
            <table className="tbl">
              <thead><tr><th>Row</th><th>Project</th><th>Subproject</th><th>Due</th><th className="hide">Team</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={r.problem ? "bad" : ""}>
                    <td className="sm">{r.line}</td>
                    <td><span className="num" style={r.problem ? { color: "inherit" } : undefined}>{r.code}</span>{r.proj && <span className="sm"> · {r.proj.name}</span>}</td>
                    <td>{r.name}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{r.due ? dmy(r.due) : ""}</td>
                    <td className="hide">{r.problem ?? r.proj!.team}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lblrow" style={{ padding: "14px 16px", borderTop: "1px solid var(--soft)", flexWrap: "wrap", gap: 10 }}>
            <span className="sm">{bad.length ? `${bad.length} row${bad.length > 1 ? "s are" : " is"} skipped (shown in red). ` : ""}{good.length ? `${good.length} go in as Not started${teams.length === 1 ? ` for ${teams[0]}` : ""}.` : "Nothing to import."}</span>
            <span className="bar">
              <button className="btn o" onClick={() => { setRows(null); setFile(""); }}>Cancel</button>
              <button className="btn" disabled={busy || !good.length} onClick={save}>Import {good.length} subprojects</button>
            </span>
          </div>
        </div>
      )}
    </div>
  );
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
