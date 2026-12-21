"use client";
import { byDue, fd } from "@/lib/utils/labels";
import { useContext, useEffect, useRef, useState, useTransition } from "react";
import { ToolSlot } from "@/components/layout/tool-slot";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import type { Person, Sub } from "@/types";
import { doers, reviewers } from "@/lib/utils/positions";
import { reassignMany, changeDueMany } from "@/features/subprojects/subproject.actions";
import StatusTag from "@/components/ui/StatusTag";
import SubDialog from "@/features/subprojects/components/SubDialog";
import DueCell from "@/features/subprojects/components/DueCell";
import NameCell from "@/features/subprojects/components/NameCell";
import PeopleCell from "@/features/subprojects/components/PeopleCell";
import AddRow from "@/features/subprojects/components/AddRow";

// One project's subprojects (decision 0012 in docs/design/DECISIONS.md).
// The tools (a search within the project, the filter `tools`, and "+ Add subproject", which opens the add row at the
// top) sit on the project's own title line: `toolsIn` is the slot for them, an element or an element id
// (ProjectBlock's band, or the project page's header). There is no tool row of its own (decision 0021).
// Select all is the checkbox in the column header. The number column shows only the subcode (101, 102, ...).
// Name, due date and doer → reviewer are changed in place; › opens the work window.
// Anyone in the team may change any open subproject (decision 0011); the database checks it again.
// Selecting: click a box; Shift-click selects a range; Ctrl/Cmd-click a row adds or removes it.
// The box's own click is never cancelled (that would leave a highlighted row with an empty box); the range is read
// from the change event's Shift key, and the box always shows the selection.
export default function SubList({
  subs, me, people, peopleByTeam, bossOf, empty = "Nothing here.", tools, viewOnly = false, waiting = false, addTo, laterAfter, toolsIn, openFirst, openKey,
}: {
  subs: Sub[]; me: string; people?: Person[]; peopleByTeam?: Record<string, Person[]>; bossOf: string[] | "all";
  empty?: string; tools?: React.ReactNode; viewOnly?: boolean;
  // The project waits for the admin to close it: its closed work stays closed (comments only).
  waiting?: boolean;
  toolsIn?: HTMLElement | string | null;
  // Open this subproject's work window on arrival (picked in the search at the top).
  openFirst?: Sub; openKey?: string;
  // Not-started work due after this date (ISO) waits behind "Show N more", so the list stays short.
  laterAfter?: string;
  addTo?: { projectId: string; people: Person[] };
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Sub | null>(openFirst ?? null);
  // The tools go into the band of the ProjectBlock around this list, or into toolsIn (an element id) if given.
  const band = useContext(ToolSlot);
  const [byId, setById] = useState<HTMLElement | null>(null);
  // Finding an element by id needs the page to be on screen, so it happens after the first render.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setById(typeof toolsIn === "string" ? document.getElementById(toolsIn) : null); }, [toolsIn]);
  const slot = toolsIn === undefined ? band : typeof toolsIn === "string" ? byId : toolsIn;
  // A new pick in the search at the top opens its work window, even if it is the same subproject again.
  const pick = openFirst ? `${openFirst.id}|${openKey ?? ""}` : "";
  const [picked, setPicked] = useState(pick);
  if (pick !== picked) { setPicked(pick); if (openFirst) setOpen(openFirst); }
  // The open work window always shows the latest copy of its row (after a change, the list is read again).
  const cur = open ? subs.find((s) => s.id === open.id) ?? open : null;
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [allLater, setAllLater] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const [doer, setDoer] = useState("");
  const [rev, setRev] = useState("");
  const [due, setDue] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();

  const isBoss = (s: Sub) => bossOf === "all" || bossOf.includes(s.project.team_id);
  const canEdit = (s: Sub) => !viewOnly && s.status !== "closed";
  const term = q.trim().toLowerCase();
  // Always in due-date order, earliest first (same day: by number), whatever order the page passed them in.
  const ordered = [...subs].sort(byDue);
  const found = term ? ordered.filter((s) => `${s.name} ${s.code} ${s.doer?.full_name ?? ""} ${s.reviewer?.full_name ?? ""}`.toLowerCase().includes(term)) : ordered;
  const isLater = (s: Sub) => !!laterAfter && !term && s.status === "not_started" && s.due > laterAfter;
  const hidden = allLater ? 0 : found.filter(isLater).length;
  const shown = hidden ? found.filter((s) => !isLater(s)) : found;
  const picks = shown.filter(canEdit);
  const subcode = (code: string) => code.split("-").pop() ?? code;

  // Offer only people who are in the team of every selected item (work is given inside the project's team).
  const peopleFor = (teams: string[]) =>
    !peopleByTeam ? people ?? []
      : teams.reduce<Person[] | null>((acc, t) => {
          const list = peopleByTeam[t] ?? [];
          return acc === null ? list : acc.filter((p) => list.some((x) => x.id === p.id));
        }, null) ?? [];
  const bulkPeople = peopleFor([...new Set(subs.filter((s) => sel.includes(s.id)).map((s) => s.project.team_id))]);

  const toggle = (id: string, range: boolean) => {
    if (range && anchor.current) {
      const ids = picks.map((s) => s.id);
      const a = ids.indexOf(anchor.current), b = ids.indexOf(id);
      if (a >= 0 && b >= 0) {
        const span = ids.slice(Math.min(a, b), Math.max(a, b) + 1);
        setSel([...new Set([...sel, ...span])]);
        return;
      }
    }
    anchor.current = id;
    setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  };

  const applyBulk = () =>
    start(async () => {
      if (doer || rev) {
        const r = await reassignMany(sel, doer || null, rev || null);
        if (!r.ok) return setMsg(r.error);
      }
      if (due) {
        const r = await changeDueMany(sel, due);
        if (!r.ok) return setMsg(r.error);
      }
      setMsg(`Changed ${sel.length} subproject${sel.length > 1 ? "s" : ""}.`);
      setSel([]); setDoer(""); setRev(""); setDue("");
      router.refresh();
    });

  const allOn = picks.length > 0 && picks.every((s) => sel.includes(s.id));
  const toolbar = (
    <>
      {subs.length > 0 && (
        <label className="search sm2">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
          <input type="search" aria-label="Search subprojects" placeholder="Search subprojects" autoComplete="off" value={q}
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }} />
        </label>
      )}
      {tools}
      {/* In narrow columns the words after "+ Add" hide, so the tools keep one line. */}
      {addTo && !adding && <button type="button" className="btn add2" aria-label="Add subproject" onClick={() => setAdding(true)}>+ Add<span className="addw"> subproject</span></button>}
    </>
  );

  return (
    <>
      {slot && createPortal(toolbar, slot)}
      {addTo && adding && <AddRow me={me} projectId={addTo.projectId} people={addTo.people} onClose={() => setAdding(false)} />}
      {!shown.length ? <div className="empty">{term ? "No subproject matches that search." : empty}</div> : (
        <div role="table" aria-label="Subprojects">
          <div className="srow hd" role="row">
            <span>{picks.length > 0 && (
              <label className="hsel"><input type="checkbox" className="ck" aria-label="Select all" checked={allOn}
                onChange={(e) => setSel(e.target.checked ? picks.map((s) => s.id) : [])} /><span className="hsel-t">Select all</span></label>
            )}</span><span role="columnheader">No.</span><span role="columnheader">Subproject</span><span role="columnheader">Due</span>
            <span role="columnheader">Doer → reviewer</span><span role="columnheader">Status</span><span />
          </div>
          {shown.map((s) => {
            const on = sel.includes(s.id);
            return (
              <div key={s.id} role="row" className={`srow${on ? " on" : ""}`}
                onClick={(e) => {
                  if (!(e.ctrlKey || e.metaKey) || !canEdit(s)) return;
                  if ((e.target as HTMLElement).closest("input,select,button,label")) return;
                  toggle(s.id, false);
                }}>
                <span>{canEdit(s) && (
                  <input type="checkbox" className="ck" aria-label={`Select ${s.code}`} checked={on}
                    onChange={(e) => toggle(s.id, (e.nativeEvent as MouseEvent).shiftKey)} />
                )}</span>
                <span className="no" title={s.code}>{subcode(s.code)}</span>
                <span><NameCell key={s.name} id={s.id} name={s.name} canChange={canEdit(s)} onOpen={() => setOpen(s)} /></span>
                <span><DueCell key={s.due} sub={s} canChange={canEdit(s)} /></span>
                <span><PeopleCell key={`${s.doer?.id}-${s.reviewer?.id}`} sub={s} people={peopleFor([s.project.team_id])} canChange={canEdit(s)} /></span>
                <span><StatusTag status={s.status} /></span>
                <span><button className="ob" aria-label={`Open ${s.name}`} title="Open" onClick={() => setOpen(s)}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                </button></span>
              </div>
            );
          })}
        </div>
      )}
      {(hidden > 0 || (allLater && found.some(isLater))) && (
        <div className="later"><button className="lnk" onClick={() => setAllLater(!allLater)}>
          {allLater ? "Show only the next 30 days" : `Show ${hidden} more due after ${fd(laterAfter!)}`}
        </button></div>
      )}
      {msg && !sel.length && <div className="sm" role="status" style={{ padding: "10px 16px" }}>{msg}</div>}
      {sel.length > 0 && (
        <div className="bulk">
          <strong>{sel.length} selected</strong>
          <label>Doer <select className="in" value={doer} onChange={(e) => setDoer(e.target.value)}><option value="">Keep</option>{doers(bulkPeople).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
          <label>Reviewer <select className="in" value={rev} onChange={(e) => setRev(e.target.value)}><option value="">Keep</option>{reviewers(bulkPeople).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
          <label>Due <input type="date" className="datef" value={due} onChange={(e) => setDue(e.target.value)} aria-label="New due date" /></label>
          <button className="btn s" disabled={busy || (!doer && !rev && !due)} onClick={applyBulk}>Change</button>
          <button className="btn q s" onClick={() => setSel([])}>Clear</button>
          {msg && <span className="err">{msg}</span>}
        </div>
      )}
      {cur && <SubDialog key={cur.id} sub={cur} me={me} boss={isBoss(cur)} viewOnly={viewOnly} waiting={waiting} people={peopleFor([cur.project.team_id])} onClose={() => setOpen(null)} />}
    </>
  );
}
