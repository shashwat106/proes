"use client";
import { useState } from "react";
import { FIRM_TIME_ZONE } from "@/config/application";
import { IMPACT, pageLabel, reportNo, statusLabels, type Report } from "../feedback.model";
import ReportDialog from "./ReportDialog";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: FIRM_TIME_ZONE });

export default function ReportList({ rows, all, canHandle }: { rows: Report[]; all: boolean; canHandle: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const shown = rows.find((r) => r.id === open);
  return (
    <>
      {rows.map((r) => (
        <button key={r.id} type="button" className="frow" onClick={() => setOpen(r.id)}>
          <span className="code">{reportNo(r.id)}</span>
          <span className="ft"><span className="fbt">{r.body}</span>
            <span className="sm">{[all && r.person?.full_name, r.kind === "suggestion" ? "Suggestion" : all && r.impact && IMPACT[r.impact][1], pageLabel(r.page),
              r.files.length > 0 && `${r.files.length} ${r.files.length === 1 ? "screenshot" : "screenshots"}`, when(r.created_at)].filter(Boolean).join(" · ")}</span></span>
          <span className="fst">{statusLabels(r.kind)[r.status]}{canHandle && r.ready && <span className="sm">Ready to fix</span>}{!canHandle && r.reply && <span className="sm">Reply inside</span>}</span>
        </button>
      ))}
      {shown && <ReportDialog key={shown.id} report={shown} all={all} canHandle={canHandle} when={when(shown.created_at)} onClose={() => setOpen(null)} />}
    </>
  );
}
