import Link from "next/link";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { groupNo } from "@/lib/labels";
import NewGroupButton from "@/components/NewGroupButton";

type G = { id: string; code: number; name: string; category: string; projects: { status: string; close_requested_at: string | null }[] };

// Client groups: an automatic number, a name and a client category. Each row opens the group's projects.
export default async function Groups() {
  await requireMe(["admin", "partner"]);
  const db = await supabaseServer();
  const { data } = await db.from("client_groups").select("id, code, name, category, projects(status, close_requested_at)").order("code");
  const groups = (data ?? []) as unknown as G[];
  return (
    <>
      <div className="head" style={{ marginBottom: 20 }}><h1>Groups</h1><NewGroupButton /></div>
      {groups.length === 0 ? <div className="card empty">No groups yet. Create one to start adding projects.</div> : (
        <div className="card glist">
          {groups.map((g) => {
            const open = g.projects.filter((p) => p.status === "active").length;
            const closed = g.projects.filter((p) => p.status === "closed").length;
            return (
              <Link key={g.id} href={`/groups/${g.id}`} className="grow">
                <span className="gno">{groupNo(g.code)}</span>
                <span className="gmain"><b>{g.name}</b><span className="sm">{g.category}</span></span>
                <span className="gcount">
                  {open + closed === 0 ? <span className="sm">No projects</span> : <>
                    <span><b>{open}</b> active</span>
                    {closed > 0 && <span className="sm">{closed} closed</span>}
                  </>}
                </span>
                <svg className="gchev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
