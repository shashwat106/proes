"use client";
import { useState } from "react";
import { todayIso } from "@/lib/utils/labels";
import { reportsForFixing } from "../feedback.actions";
import { feedbackFile } from "../feedback-file";
import { shotLinks } from "../feedback.upload";

const asData = (b: Blob) => new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(f.error); f.readAsDataURL(b); });

// One file with every unfinished report marked ready, its cleared screenshots inside.
export default function DownloadFixFile() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async () => {
    setBusy(true); setErr("");
    try {
      const list = await reportsForFixing();
      if (!list.length) { setErr("No report is marked ready for the fix file yet."); return; }
      const files = list.flatMap((r) => r.files.filter((f) => f.cleared));
      const links = await shotLinks(files.map((f) => f.storage_path));
      const pictures: Record<string, string> = {};
      for (const f of files) {
        const res = await fetch(links[f.storage_path]);
        if (!res.ok) throw new Error("A screenshot could not be read.");
        pictures[f.id] = await asData(await res.blob());
      }
      const url = URL.createObjectURL(new Blob([feedbackFile(list, pictures, todayIso())], { type: "text/html" }));
      const a = document.createElement("a");
      a.href = url; a.download = `Acupro feedback ${todayIso()}.html`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setErr("The file could not be made. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {err && <span className="err" role="alert">{err}</span>}
      <button type="button" className="btn o" onClick={run} disabled={busy}>{busy ? "Preparing…" : "Download fix file"}</button>
    </>
  );
}
