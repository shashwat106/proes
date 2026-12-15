import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dmy, groupNo, inr } from "@/lib/labels";

type P = {
  id: string; code: number; name: string; status: string; close_date: string | null; renewal_date: string | null; fee: number | null;
  close_requested_at: string | null; team: { name: string }; subs: { status: string; approval: string }[];
};

// One client group and all its projects, newest first.
export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMe(["admin", "partner"]);
  const { id } = await params;
  const db = await supabaseServer();
  const [{ data: g }, { data }] = await Promise.all([
    db.from("client_groups").select("id, code, name, category").eq("id", id).maybeSingle(),
    db.from("projects").select("id, code, name, status, close_date, renewal_date, fee, close_requested_at, team:teams(name), subs:subprojects(status, approval)")
      .eq("client_group_id", id).in("status", ["active", "closed"]).order("code", { ascending: false }),
  ]);
  if (!g) notFound();
  const projects = (data ?? []) as unknown as P[];
  const active = projects.filter((p) => p.status === "active");
  const fees = active.reduce((n, p) => n + (p.fee ?? 0), 0);

  return (
    <>
      <Link href="/groups" className="back">← Groups</Link>
      <div className="head" style={{ marginTop: 8 }}>
        <div>
          <div className="lab" style={{ color: "var(--blue)" }}>{groupNo(g.code)}</div>
          <h1 style={{ margin: 0 }}>{g.name}</h1>
        </div>
        <Link className="btn" href={`/projects/new?g=${g.id}`}>+ Create project</Link>
      </div>
      <div className="pmeta">
        <span>Client category <b>{g.category}</b></span>
        <span><b>{active.length}</b> active · <b>{projects.length - active.length}</b> closed</span>
        {fees > 0 && <span>Active fees <b>{inr(fees)}</b></span>}
      </div>
      {projects.length === 0 ? (
        <div className="card empty">No projects for this group yet.</div>
      ) : (
        <div className="card tblwrap">
          <table className="tbl">
            <thead><tr><th>Code</th><th>Project</th><th className="hide">Close date</th><th className="hide">Renewal</th><th>Progress</th><th className="r hide">Fee</th></tr></thead>
            <tbody>
              {projects.map((p) => {
                const subs = p.subs.filter((s) => s.approval !== "rejected");
                const done = subs.filter((s) => s.status === "closed").length;
                const state = p.status === "closed" ? ["Closed", "d"] : p.close_requested_at ? ["Waiting to close", "p"] : null;
                return (
                  <tr key={p.id}>
                    <td className="num">{p.code}</td>
                    <td><Link className="pl2" href={`/projects/${p.id}`}>{p.name}</Link><div className="sm">{p.team.name}</div></td>
                    <td className="hide">{dmy(p.close_date)}</td>
                    <td className="hide">{dmy(p.renewal_date)}</td>
                    <td>{state ? <span className={`tag ${state[1]}`}>{state[0]}</span> : (
                      <span className="prog" title={`${done} of ${subs.length} subprojects closed`}>
                        <span className="bar2"><span style={{ width: `${subs.length ? (done / subs.length) * 100 : 0}%` }} /></span>
                        <span className="sm">{done}/{subs.length}</span>
                      </span>
                    )}</td>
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
