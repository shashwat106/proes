"use client";
import { useState } from "react";
import type { Person, Sub } from "@/types";
import StatusTag from "@/components/ui/StatusTag";
import SubDialog from "@/features/subprojects/components/SubDialog";

// note: the reviewer's send-back comment; from: who submitted it (To review); far: not started and due after 30 days.
export type Card = { sub: Sub; when: string; tone: "late" | "today" | ""; note?: string; from?: string; far?: boolean };
export type Column = { title: string; cards: Card[]; lead?: boolean };

// My work as a board: This week (late and today first), Next week, Later.
// Each card opens the usual filing pop-up.
export default function WorkBoard({
  columns, me, people, peopleByTeam, laterAfter,
}: { columns: Column[]; me: string; people?: Person[]; peopleByTeam?: Record<string, Person[]>; laterAfter?: string }) {
  const [open, setOpen] = useState<Sub | null>(null);
  const [allLater, setAllLater] = useState(false);
  // The open work window always shows the latest copy of its card (after a change, the board is read again).
  const cur = open ? columns.flatMap((c) => c.cards.map((k) => k.sub)).find((s) => s.id === open.id) ?? open : null;
  const peopleFor = (team: string) => (peopleByTeam ? peopleByTeam[team] ?? [] : people ?? []);

  return (
    <>
      <div className="board">
        {columns.map((c) => {
          const far = c.cards.filter((x) => x.far).length;
          const cards = allLater ? c.cards : c.cards.filter((x) => !x.far);
          return (
          <section key={c.title} className={`bcol ${c.lead ? "lead" : ""}`} aria-label={c.title}>
            <h2>{c.title} <span>{c.cards.length}</span></h2>
            {cards.length === 0 && <p className="bempty">Nothing {c.lead ? "this week" : c.title === "Next week" ? "next week" : "later"}.</p>}
            {cards.map(({ sub: s, when, tone, note, from }) => (
              <button key={s.id} className="bcard" onClick={() => setOpen(s)}>
                <span className="bname">{s.name}</span>
                <span className="bclient">{s.project.client.name} <span className="no">{s.code}</span></span>
                {note && <span className="bk">{note}</span>}
                <span className="bfoot">
                  <span className={`bwhen ${tone}`}>{when}</span>
                  {from ? <span className="bfrom">{from}</span> : s.status !== "not_started" && <StatusTag status={s.status} />}
                </span>
              </button>
            ))}
            {far > 0 && laterAfter && (
              <p className="bempty"><button className="lnk" onClick={() => setAllLater(!allLater)}>
                {allLater ? "Show only the next 30 days" : `Show ${far} more due after ${laterAfter}`}
              </button></p>
            )}
          </section>
          );
        })}
      </div>
      {cur && <SubDialog key={cur.id} sub={cur} me={me} boss={false} people={peopleFor(cur.project.team_id)} onClose={() => setOpen(null)} />}
    </>
  );
}
