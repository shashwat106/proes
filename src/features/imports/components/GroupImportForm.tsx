"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importGroups } from "@/features/imports/import.actions";
import { toGroupRows } from "@/features/imports/group-rows";
import { readRows } from "@/features/imports/read-file";
import { CLIENT_CATEGORIES } from "@/config/statuses";
import { IMPORT_LIMITS } from "@/config/business-rules";
import { showLoading } from "@/components/layout/show-loading";

const COLS = ["Group name", "Client category", "Group code", "Active or inactive"];

// Import client groups from Excel (.xlsx or .csv), built like the project import: a preview first, with bad rows in
// red and skipped. A group keeps the firm's own code from the file; with none, the app gives its next number.
export default function GroupImportForm({ existing }: { existing: { code: number; name: string }[] }) {
  const router = useRouter();
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [data, setData] = useState<unknown[][] | null>(null);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const [busy, start] = useTransition();
  const rows = useMemo(() => (data ? toGroupRows(data, existing) : null), [data, existing]);
  const good = (rows ?? []).filter((r) => !r.problem);
  const bad = (rows ?? []).filter((r) => r.problem);
  const off = good.filter((r) => !r.active).length;
  const tooMany = good.length > IMPORT_LIMITS.groups;

  const read = async (f: File) => {
    setErr(""); setDone(null); setFile(f.name);
    const r = await readRows(f);
    if ("error" in r) { setData(null); return setErr(r.error); }
    setData(r.rows);
  };
  const save = () =>
    start(async () => {
      setErr("");
      const r = await importGroups(good.map((g) => ({ name: g.name, category: g.category, code: g.code, active: g.active !== false })));
      if (!r.ok) return setErr(r.error);
      setDone(r.added ?? good.length); setData(null);
      router.refresh();
    });
  const template = () => {
    const csv = [COLS, ["ABC Group", "Domestic Company", "9701", "Active"], ["XYZ Group", "Individual", "", "Inactive"]].map((r) => r.join(",")).join("\n") + "\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "groups-template.csv"; a.click();
    URL.revokeObjectURL(a.href);
  };

  if (done != null) {
    return (
      <div className="card" style={{ padding: 28 }}>
        <h2 style={{ margin: "0 0 6px" }}>{done} group{done === 1 ? "" : "s"} added</h2>
        <p className="sm" style={{ margin: "0 0 18px" }}>Active groups can take projects now. Inactive ones are under Groups, Inactive.</p>
        <div className="bar"><button className="btn" onClick={() => { showLoading("/groups"); router.push("/groups"); }}>Done</button>
          <button className="btn o" onClick={() => { setDone(null); setFile(""); }}>Import another file</button></div>
      </div>
    );
  }

  const choose = () => pick.current?.click();
  return (
    <div className="card imp">
      <section className="isec">
        <div className="ihd"><h2>Add the Excel file</h2>
          <button className="lnk" style={{ marginLeft: "auto", fontSize: 13 }} onClick={template}>Download template</button></div>
        <input ref={pick} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = ""; }} />
        {!rows && (
          <>
            <button type="button" className={`drop ${over ? "on" : ""}`} onClick={choose}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) read(f); }}>
              <span className="dico" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg></span>
              <b>Drop the file here, or click to choose</b>
              <span className="sm">.xlsx or .csv · one row per group</span>
            </button>
            <div className="icols"><span className="sm">Columns, in this order</span>
              {COLS.map((c, i) => <span key={c} className="chip"><span className="cn">{i + 1}</span>{c}</span>)}</div>
            <p className="sm" style={{ margin: "10px 0 0" }}>Group name and client category are needed. Client category is one of: {CLIENT_CATEGORIES.join(", ")}.</p>
            <p className="sm" style={{ margin: "6px 0 0" }}>Leave the group code empty if the client has none yet, and the app gives a number. Leave the last column empty for an active client.</p>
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
                <thead><tr><th>Row</th><th>Code</th><th>Group</th><th>Client category</th><th>Status</th><th>Problem</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line} className={r.problem ? "bad" : ""}>
                      <td className="sm">{r.line}</td>
                      <td className="num">{r.code || <span className="sm">New</span>}</td>
                      <td>{r.name}</td>
                      <td>{r.category}</td>
                      <td>{r.active === null ? r.activeText : r.active ? "Active" : "Inactive"}</td>
                      <td>{r.problem ?? ""}</td>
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
          <span className="sm">{bad.length ? `${bad.length} row${bad.length > 1 ? "s" : ""} in red will be skipped. ` : ""}{tooMany
            ? <span className="err">At most {IMPORT_LIMITS.groups.toLocaleString("en-IN")} groups go in at a time. Split the file and import it in parts.</span>
            : good.length ? `${good.length - off} active, ${off} inactive.` : "Nothing can be imported yet."}</span>
          <span className="bar">
            <button className="btn" disabled={busy || !good.length || tooMany} onClick={save}>Import {good.length} group{good.length === 1 ? "" : "s"}</button>
            <button className="btn o" onClick={() => { setData(null); setFile(""); setErr(""); }}>Cancel</button>
          </span>
        </div>
      )}
    </div>
  );
}
