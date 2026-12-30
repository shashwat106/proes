"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Person, Sub } from "@/types";
import { NONE } from "@/lib/utils/labels";
import { reassignSubproject } from "@/features/subprojects/subproject.actions";
import { doers, reviewers } from "@/lib/utils/positions";

// "Riya Shah → Arjun Rao", changed in place: click to get two pickers; each pick saves at once. Full names, in the
// row and in the pickers: several people share a first name (2026-12-30).
// Enter, Esc or clicking away closes them. Anyone in the team can do this for open work.
// The doer list is the team's members and seniors, the reviewer list its seniors and partners.
export default function PeopleCell({ sub, people, canChange }: { sub: Sub; people: Person[]; canChange: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState("");
  const box = useRef<HTMLSpanElement>(null);
  const name = (p: Person | null) => (p ? p.full_name : NONE);
  const text = <><span className="pn1">{name(sub.doer)}</span> <span className="pn1"><span aria-hidden="true" style={{ color: "var(--mut)" }}>→</span> {name(sub.reviewer)}</span></>;

  if (!canChange) return <span style={{ fontSize: 14 }}>{text}</span>;
  if (!editing) {
    return (
      <button className="ecell" title="Change doer or reviewer"
        aria-label={`Doer ${sub.doer?.full_name ?? "not set"}, reviewer ${sub.reviewer?.full_name ?? "not set"}, change`}
        onClick={() => { setErr(""); setEditing(true); }}>{text}</button>
    );
  }
  const pick = (doer: string | null, rev: string | null) =>
    start(async () => {
      const r = await reassignSubproject(sub.id, doer, rev);
      if (!r.ok) { setErr(r.error); return; }
      setErr("");
      router.refresh();
    });
  const close = () => setEditing(false);
  // The current doer or reviewer stays visible even when they cannot be picked (access off, leaving, another team).
  const doerList = doers(people), revList = reviewers(people);
  const opts = (cur: Person | null, list: Person[]) => cur && !list.some((p) => p.id === cur.id)
    ? [<option key={cur.id} value={cur.id} disabled>{cur.full_name} (can&apos;t be given work)</option>] : [];

  return (
    <span ref={box} style={{ display: "block" }}
      onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) close(); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }}>
      <span className="pe">
        <select aria-label="Doer" autoFocus disabled={busy} defaultValue={sub.doer?.id ?? ""} onChange={(e) => e.target.value && pick(e.target.value, null)}>
          {!sub.doer && <option value="">{NONE}</option>}
          {opts(sub.doer, doerList)}
          {doerList.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </select>
        <span aria-hidden="true">→</span>
        <select aria-label="Reviewer" disabled={busy} defaultValue={sub.reviewer?.id ?? ""} onChange={(e) => e.target.value && pick(null, e.target.value)}>
          {!sub.reviewer && <option value="">{NONE}</option>}
          {opts(sub.reviewer, revList)}
          {revList.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </select>
      </span>
      {err && <span className="err" role="alert" style={{ display: "block", fontSize: 12 }}>{err}</span>}
    </span>
  );
}
