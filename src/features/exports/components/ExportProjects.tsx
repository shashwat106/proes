"use client";
import { useState } from "react";
import { exportProjects } from "@/features/exports/export.actions";
import { groupNo, isArchived, projectNo, todayIso } from "@/lib/utils/labels";

// Export every project (active, waiting to close and closed) to one Excel file, as the user chose.
// The rows come from the database with the user's own access, so nobody exports more than they can see.
export default function ExportProjects() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async () => {
    setBusy(true); setErr("");
    try {
      const [list, { default: writeXlsxFile }] = await Promise.all([exportProjects(), import("write-excel-file/browser")]);
      const date = (iso: string | null) => (iso ? { value: new Date(iso + "T00:00:00Z"), type: Date, format: "dd-mm-yyyy" } : null);
      const head = ["Code", "Project", "Group no.", "Group", "Client category", "Team", "Status", "Close date", "Renewal date", "Subprojects closed", "Subprojects", "Fee status", "Fee", "Currency"]
        .map((value) => ({ value, fontWeight: "bold" as const }));
      const rows = list.map((p) => {
        const prog = p.progress[0] ?? { live: 0, closed: 0 };
        const status = isArchived(p) ? "Archived" : p.status === "closed" ? "Closed" : p.close_requested_at ? "Waiting to close" : "Active";
        return [
          p.code_suffix ? projectNo(p) : { value: p.code, type: Number }, p.name, p.client ? groupNo(p.client.code) : "", p.client?.name ?? "", p.client?.category ?? "", p.team?.name ?? "", status,
          date(p.close_date), date(p.renewal_date),
          { value: prog.closed, type: Number }, { value: prog.live, type: Number },
          p.fee_status ?? "", p.fee == null ? null : { value: Number(p.fee), type: Number, format: "#,##0.00" }, p.fee == null ? "" : p.fee_currency,
        ];
      });
      await writeXlsxFile([head, ...rows], {
        sheet: "Projects", stickyRowsCount: 1,
        columns: [8, 36, 10, 24, 22, 12, 16, 12, 13, 17, 12, 16, 13, 10].map((width) => ({ width })),
      }).toFile(`Acupro projects ${todayIso()}.xlsx`);
    } catch {
      setErr("The file could not be made. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="btn o" onClick={run} disabled={busy} title="Download every project as an Excel file">{busy ? "Exporting…" : "Export"}</button>
      {err && <span className="err" role="alert">{err}</span>}
    </>
  );
}
