import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import { groupNo } from "@/lib/labels";
import NewGroupButton from "@/components/NewGroupButton";

// Client groups: an automatic number, a name and a client category.
export default async function Groups() {
  await requireMe(["admin", "partner"]);
  const db = await supabaseServer();
  const { data } = await db.from("client_groups").select("id, code, name, category, projects(id)").order("code");
  const groups = (data ?? []) as unknown as { id: string; code: number; name: string; category: string; projects: { id: string }[] }[];
  return (
    <>
      <div className="head" style={{ marginBottom: 20 }}><h1>Groups</h1><NewGroupButton /></div>
      {groups.length === 0 ? <div className="card empty">No groups yet.</div> : (
        <div className="card tblwrap">
          <table className="tbl">
            <thead><tr><th>Group no.</th><th>Group name</th><th>Client category</th><th className="r">Projects</th></tr></thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.id}><td className="num">{groupNo(g.code)}</td><td style={{ fontWeight: 600 }}>{g.name}</td><td>{g.category}</td><td className="r">{g.projects.length}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
