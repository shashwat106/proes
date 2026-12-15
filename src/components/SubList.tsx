"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Person, Sub } from "@/lib/data";
import { fd, firstName, isLate } from "@/lib/labels";
import { reassignMany } from "@/app/actions";
import Tag from "./Tag";
import SubDialog from "./SubDialog";
import DueDialog from "./DueDialog";

// Rows of subprojects. `bossOf` says which teams the viewer manages (or "all" for partners),
// which decides whether the bulk doer/reviewer change is offered. The database checks it again.
export default function SubList({
  subs, me, people, peopleByTeam, bossOf, mode = "team", empty = "Nothing here.", hideClient = false,
}: {
  subs: Sub[]; me: string; people: Person[]; peopleByTeam?: Record<string, Person[]>; bossOf: string[] | "all";
  mode?: "team" | "work"; empty?: string; hideClient?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Sub | null>(null);
  // Clicking the due date opens a small pop-up with only the date.
  const [dueFor, setDueFor] = useState<Sub | null>(null);
  const show = (s: Sub) => setOpen(s);
  const canChange = (s: Sub) => !["closed", "not_applicable"].includes(s.status) && (isBoss(s) || s.doer.id === me || s.reviewer.id === me);
  const [sel, setSel] = useState<string[]>([]);
  const [doer, setDoer] = useState("");
  const [rev, setRev] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const isBoss = (s: Sub) => bossOf === "all" || bossOf.includes(s.project.team_id);
  // In My work every row is the viewer's own (doer or reviewer), so they may change who works on it.
  // Closed work can't be reassigned, so it is never offered.
  const mine = (s: Sub) => s.doer.id === me || s.reviewer.id === me;
  const pickable = (s: Sub) => !["closed", "not_applicable"].includes(s.status) && (mode === "work" || isBoss(s) || mine(s));
  const picks = subs.filter(pickable);
  const selectable = picks.length > 0;

  // With per-team lists (team members), offer only people who are in the team of every selected item.
  const peopleFor = (teams: string[]) =>
    !peopleByTeam ? people
      : teams.reduce<Person[] | null>((acc, t) => {
          const list = peopleByTeam[t] ?? [];
          return acc === null ? list : acc.filter((p) => list.some((q) => q.id === p.id));
        }, null) ?? [];
  const bulkPeople = peopleFor([...new Set(subs.filter((s) => sel.includes(s.id)).map((s) => s.project.team_id))]);

  const applyBulk = () =>
    start(async () => {
      const r = await reassignMany(sel, doer || null, rev || null);
      if (!r.ok) return setMsg(r.error);
      setMsg(`Changed ${sel.length} subproject${sel.length > 1 ? "s" : ""}.`);
      setSel([]); setDoer(""); setRev("");
      router.refresh();
    });

  if (!subs.length) return <div className="empty">{empty}</div>;
  return (
    <>
      {selectable && (
        <label className="selall">
          <input type="checkbox" className="ck" checked={sel.length === picks.length}
            onChange={(e) => setSel(e.target.checked ? picks.map((s) => s.id) : [])} />
          Select all to change doer or reviewer
        </label>
      )}
      {subs.map((s) => {
        const late = isLate(s);
        return (
          <div className="sub" key={s.id}>
            {selectable && (pickable(s)
              ? <input type="checkbox" className="ck" aria-label={`Select ${s.code}`} checked={sel.includes(s.id)}
                  onChange={(e) => setSel(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} />
              : <span style={{ width: 16 }} />)}
            {mode === "work" && <span className={`dot ${s.status === "in_progress" ? "on" : ""}`} aria-hidden="true" />}
            <span style={{ flex: "1 1 200px", minWidth: 0 }}>
              <button className="lnkrow" onClick={() => show(s)}>{s.name}</button>
              <span className="sm" style={{ display: "block" }}>
                {mode === "work" && !hideClient ? `${s.project.client.name} · ` : ""}<span style={{ color: mode === "work" ? "var(--blue)" : undefined }}>{s.code}</span>
                {mode === "work" && <> · {firstName(s.doer.full_name)} → {firstName(s.reviewer.full_name)}</>}
              </span>
            </span>
            {mode === "team" && (canChange(s)
              ? <button className={`duebtn ${late ? "red" : "sm"}`} style={{ width: 84 }} aria-label={`${late ? "Overdue" : `Due ${fd(s.due)}`}, change due date`} title="Change due date" onClick={() => setDueFor(s)}>{late ? "Overdue" : `Due ${fd(s.due)}`}</button>
              : <span className={late ? "red" : "sm"} style={{ width: 84 }}>{late ? "Overdue" : `Due ${fd(s.due)}`}</span>)}
            {mode === "team" && (
              <span className="pair" title={`Doer ${s.doer.full_name} · Reviewer ${s.reviewer.full_name}`}>
                <span style={{ color: "var(--ink)", fontWeight: 500 }}>{firstName(s.doer.full_name)}</span>
                <span className="arr" aria-label="reviewed by">→</span>
                <span style={{ color: "var(--ink)", fontWeight: 500 }}>{firstName(s.reviewer.full_name)}</span>
              </span>
            )}
            {mode === "team" && <span style={{ width: 110 }}><Tag status={s.status} /></span>}
          </div>
        );
      })}
      {msg && !sel.length && <div className="sm" role="status" style={{ padding: "10px 16px" }}>{msg}</div>}
      {sel.length > 0 && (
        <div className="bulk">
          <strong>{sel.length} selected</strong>
          <label>Doer <select className="in" value={doer} onChange={(e) => setDoer(e.target.value)}><option value="">Keep</option>{bulkPeople.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
          <label>Reviewer <select className="in" value={rev} onChange={(e) => setRev(e.target.value)}><option value="">Keep</option>{bulkPeople.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
          <button className="btn s" disabled={busy || (!doer && !rev)} onClick={applyBulk}>Change</button>
          <button className="btn q s" onClick={() => setSel([])}>Clear</button>
          {msg && <span className="sm">{msg}</span>}
        </div>
      )}
      {open && <SubDialog sub={open} me={me} boss={isBoss(open)} people={peopleFor([open.project.team_id])} onChangeDue={() => { setDueFor(open); setOpen(null); }} onClose={() => setOpen(null)} />}
      {dueFor && <DueDialog sub={dueFor} onClose={() => setDueFor(null)} />}
    </>
  );
}
