"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ToolSlot } from "@/components/layout/tool-slot";
import ProjectLogButton from "@/features/activity-log/components/ProjectLogButton";

// One project on Subprojects and My work: the band (number, name, client, count) and, once opened, its subprojects.
// While open, the band also holds the list's tools (search, filter, + Add subproject): the list puts them into the
// slot at the band's right (given to SubList through the ToolSlot context), so there is no extra tool row under the band. Closed, the band shows
// only the count. A click on the band's empty space opens and closes it, like the chevron button.
export default function ProjectBlock({ id, code, name, client, count, countOk, defaultOpen, focus, first, children }: {
  id: string; code: number | string; name: string; client?: string; count: string; countOk?: boolean;
  // focus: set (to a new value for each pick) when this project was picked in the search at the top.
  defaultOpen?: boolean; focus?: string; first?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const me = useRef<HTMLDivElement>(null);
  // Picked in the search at the top: open, and bring it into view.
  const [seen, setSeen] = useState(focus);
  if (focus !== seen) { setSeen(focus); if (focus) setOpen(true); }
  useEffect(() => { if (focus) me.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [focus]);
  const panel = `pb-${id}`;
  return (
    <div ref={me} className={`proj pblock${open ? " open" : ""}${focus ? " hit" : ""}`} id={`p-${id}`}>
      <div className="row pband phd" style={first ? { borderTop: 0 } : undefined}
        onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button,input,select,label,summary,.menu,.btools")) setOpen(!open); }}>
        <button type="button" className="chevb" aria-expanded={open} aria-controls={panel}
          aria-label={`${open ? "Hide" : "Show"} subprojects of ${name}`} onClick={() => setOpen(!open)}>
          <span className="chev" aria-hidden="true" />
        </button>
        <span className="code">{code}</span>
        <span className="pname pn2"><Link href={`/projects/${id}`} className="plink">{name}</Link>{client && <span className="sm">{client}</span>}</span>
        {open && <span className="btools" ref={setSlot} />}
        <ProjectLogButton id={id} code={code} name={name} small />
        <span className={`sm pcount ${countOk ? "okc" : ""}`}>{count}</span>
      </div>
      {open && <div className="inset" id={panel}><ToolSlot.Provider value={slot}>{children}</ToolSlot.Provider></div>}
    </div>
  );
}
