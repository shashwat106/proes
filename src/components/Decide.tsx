"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { decideProject, decideSubproject } from "@/app/actions";

export default function Decide({ kind, id }: { kind: "project" | "sub"; id: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const go = (approve: boolean) =>
    start(async () => {
      const r = kind === "project" ? await decideProject(id, approve, reason) : await decideSubproject(id, approve);
      if (!r.ok) return setErr(r.error);
      router.refresh();
    });
  return (
    <span className="bar" style={{ gap: 8 }}>
      {rejecting && kind === "project" && (
        <input className="in" style={{ height: 36, width: 200, fontSize: 14 }} placeholder="Reason" aria-label="Reason for rejecting" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      )}
      <button className="btn s" disabled={busy} onClick={() => go(true)}>Approve</button>
      <button className="btn o s" disabled={busy} onClick={() => (kind === "project" && !rejecting ? setRejecting(true) : go(false))}>Reject</button>
      {err && <span className="err">{err}</span>}
    </span>
  );
}
