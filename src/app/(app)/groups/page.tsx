import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { groupNo } from "@/lib/utils/labels";
import NewGroupButton from "@/features/client-groups/components/NewGroupButton";
import ListSearch from "@/components/shared/ListSearch";
import { listGroups } from "@/features/client-groups/group.repository";

// Client groups: number, name, category and project counts, in the same list style as Projects.
// Search finds a group by name, number or category. Each name opens the group's projects.
export default async function Groups({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireMe(["admin", "partner"]);
  const sp = await searchParams;
  const all = await listGroups();
  const term = (sp.q ?? "").trim().toLowerCase();
  const groups = all.filter((g) => !term || `${g.name} ${groupNo(g.code)} ${g.category}`.toLowerCase().includes(term));
  return (
    <>
      <div className="head mb">
        <h1 className="sr">Groups</h1>
        <div className="bar tl">
          <NewGroupButton />
        </div>
        <div className="bar tr">
          {all.length > 0 && <ListSearch label="Search groups" />}
        </div>
      </div>
      <div className="card">
        {all.length === 0 ? <div className="empty">No groups yet. Create one to start adding projects.</div>
          : groups.length === 0 ? <div className="empty">No group matches &quot;{sp.q}&quot;.</div> : (
            <div className="tblwrap">
              <table className="tbl">
                <thead><tr><th style={{ width: 84 }}>No.</th><th>Group</th><th className="hide">Client category</th><th className="r">Active</th><th className="r hide">Closed</th></tr></thead>
                <tbody>
                  {groups.map((g) => {
                    const open = g.projects.filter((p) => p.status === "active").length;
                    const closed = g.projects.filter((p) => p.status === "closed").length;
                    return (
                      <tr key={g.id}>
                        <td className="num">{groupNo(g.code)}</td>
                        <td><Link className="pl2" href={`/groups/${g.id}`}>{g.name}</Link></td>
                        <td className="hide">{g.category}</td>
                        <td className={`r ${open ? "" : "sm"}`}>{open}</td>
                        <td className="r hide sm">{closed}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </>
  );
}
