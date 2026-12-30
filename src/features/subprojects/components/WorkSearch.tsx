"use client";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { searchWork } from "@/features/subprojects/subproject.actions";
import { type Found } from "@/features/subprojects/subproject.types";
import { fd } from "@/lib/utils/labels";
import StatusTag from "@/components/ui/StatusTag";
import { remember } from "@/features/teams/components/TeamPicker";
import type { Status } from "@/types";
import { showLoading } from "@/components/layout/show-loading";

// The search at the top of Subprojects (decision 0021). As you type, a list of matching projects and subprojects from
// every team you can see appears under the box and updates as you go. Picking one shows its team (it stays on screen if
// it is already shown; otherwise it takes the place of the last team shown, so the number of columns stays the same),
// opens its project and, for a subproject, its work window. Enter with nothing picked filters the projects on screen.
export default function WorkSearch({ shown }: { shown: string[] }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [found, setFound] = useState<Found | null>(null);
  const [hi, setHi] = useState(-1);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const asked = useRef("");
  const box = useRef<HTMLDivElement>(null);
  const list = useId();

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, []);

  const look = (v: string) => {
    clearTimeout(timer.current);
    if (v.trim().length < 2) { setFound(null); setHi(-1); return; }
    timer.current = setTimeout(async () => {
      asked.current = v;
      const r = await searchWork(v);
      if (asked.current === v) { setFound(r); setHi(-1); setOpen(true); }  // drop answers to older keystrokes
    }, 180);
  };

  const filter = (v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v.trim()) next.set("q", v.trim()); else next.delete("q");
    ["open", "sub", "k"].forEach((k) => next.delete(k));
    const s = next.toString();
    const to = s ? `${path}?${s}` : path;
    showLoading(to);
    router.replace(to, { scroll: false });
  };

  const go = (team: string, project: string, sub?: string) => {
    const teams = shown.includes(team) ? shown : [...shown.slice(0, Math.max(shown.length - 1, 0)), team];
    const next = new URLSearchParams(params.toString());
    next.set("t", teams.join(","));
    remember(teams);
    next.delete("q");
    next.delete("view");   // search finds open projects, so it lands on the Open view
    next.set("open", project);
    if (sub) next.set("sub", sub); else next.delete("sub");
    next.set("k", String((Number(params.get("k")) || 0) + 1));   // a fresh pick opens again even if it is the same item
    setQ(""); setFound(null); setOpen(false);
    showLoading(`${path}?${next}`);
    router.push(`${path}?${next}`, { scroll: false });
  };

  const items = [
    ...(found?.subs ?? []).map((s) => ({ key: s.id, pick: () => go(s.team_id, s.project_id, s.id), s })),
    ...(found?.projects ?? []).map((p) => ({ key: p.id, pick: () => go(p.team_id, p.id), p })),
  ];
  const nothing = found && items.length === 0;

  return (
    <div className="wsearch" ref={box}>
      <label className="search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
        <input type="search" role="combobox" aria-label="Search projects/subprojects" placeholder="Search projects/subprojects" autoComplete="off"
          aria-expanded={open && !!found} aria-controls={list} aria-autocomplete="list" aria-activedescendant={hi >= 0 ? `${list}-${hi}` : undefined}
          value={q}
          onFocus={() => { if (found) setOpen(true); }}
          onChange={(e) => { setQ(e.target.value); look(e.target.value); if (!e.target.value) filter(""); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && items.length) { e.preventDefault(); setOpen(true); setHi((hi + 1) % items.length); }
            else if (e.key === "ArrowUp" && items.length) { e.preventDefault(); setHi(hi <= 0 ? items.length - 1 : hi - 1); }
            else if (e.key === "Enter") { e.preventDefault(); if (hi >= 0 && open) items[hi].pick(); else { setOpen(false); filter(q); } }
            else if (e.key === "Escape") { if (open) setOpen(false); else if (q) { setQ(""); setFound(null); filter(""); } }
          }} />
      </label>
      {open && found && (
        <div className="wlist" id={list} role="listbox" aria-label="Matches">
          {nothing && <div className="wnone">Nothing matches &ldquo;{q.trim()}&rdquo;.</div>}
          {found.subs.length > 0 && <div className="wgrp" role="presentation">Subprojects</div>}
          {items.map((it, i) => (<Fragment key={it.key}>
            {i === found.subs.length && <div className="wgrp" role="presentation">Projects</div>}
            <div id={`${list}-${i}`} role="option" aria-selected={hi === i} className={`witem${hi === i ? " hi" : ""}`}
              onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); it.pick(); }}>
              {"s" in it && it.s ? (
                <>
                  <span className="wcode">{it.s.code}</span>
                  <span className="wmain"><b>{it.s.name}</b><span className="sm">{it.s.project} · {it.s.team}</span></span>
                  <span className="wside"><span className="sm">{fd(it.s.due)}</span><StatusTag status={it.s.status as Status} /></span>
                </>
              ) : "p" in it && it.p ? (
                <>
                  <span className="wcode">{it.p.code}</span>
                  <span className="wmain"><b>{it.p.name}</b><span className="sm">{it.p.client} · {it.p.team}</span></span>
                  <span className="wside sm">Project</span>
                </>
              ) : null}
            </div>
          </Fragment>))}
        </div>
      )}
    </div>
  );
}
