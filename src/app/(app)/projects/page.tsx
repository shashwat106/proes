import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dmy, inr } from "@/lib/labels";

type P = {
  id: string; code: number; name: string; status: string; close_date: string | null; fee: number | null;
  close_requested_at: string | null; client: { name: string }; team: { name: string };
  subs: { status: string; approval: string }[];
};

const TABS: Record<string, string> = { active: "Active", waiting: "Waiting to close", closed: "Closed" };

// All projects, for the admin and partners: open new ones, import subprojects, see what is waiting to close.
export default async function Projects({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireMe(["admin", "partner"]);
  const sp = await searchParams;
  const show = sp.show && sp.show in TABS ? sp.show : "active";
  const db = await supabaseServer();
  const { data } = await db.from("projects")
    .select("id, code, name, status, close_date, fee, close_requested_at, client:client_groups(name), team:teams(name), subs:subprojects(status, approval)")
    .in("status", ["active", "closed"]).order("code", { ascending: false });
  const all = (data ?? []) as unknown as P[];
  const tabOf = (p: P) => (p.status === "closed" ? "closed" : p.close_requested_at ? "waiting" : "active");
  const list = all.filter((p) => tabOf(p) === show);
  const count = (t: string) => all.filter((p) => tabOf(p) === t).length;

  return (
    <>
      <div className="head">
        <h1>Projects</h1>
        <div className="bar">
          <Link className="btn o" href="/projects/import">Import subprojects</Link>
          <Link className="btn" href="/projects/new">+ Create project</Link>
        </div>
      </div>
      <nav className="ptabs" aria-label="Show projects">
        {Object.entries(TABS).map(([k, l]) => (
          <Link key={k} href={k === "active" ? "/projects" : `/projects?show=${k}`} className={show === k ? "on" : ""} aria-current={show === k ? "true" : undefined}>
            {l} <b>{count(k)}</b>
          </Link>
        ))}
      </nav>
      {list.length === 0 ? <div className="card empty">No projects here.</div> : (
        <div className="card tblwrap">
          <table className="tbl">
            <thead><tr><th>Code</th><th>Project</th><th className="hide">Team</th><th className="hide">Close date</th><th>Subprojects</th><th className="r hide">Fee</th></tr></thead>
            <tbody>
              {list.map((p) => {
                const subs = p.subs.filter((s) => s.approval !== "rejected");
                const done = subs.filter((s) => s.status === "closed").length;
                return (
                  <tr key={p.id}>
                    <td className="num">{p.code}</td>
                    <td><Link className="pl2" href={`/projects/${p.id}`}>{p.name}</Link><div className="sm">{p.client.name}</div></td>
                    <td className="hide">{p.team.name}</td>
                    <td className="hide">{dmy(p.close_date)}</td>
                    <td className="sm">{done} of {subs.length} closed</td>
                    <td className="r hide">{inr(p.fee)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
