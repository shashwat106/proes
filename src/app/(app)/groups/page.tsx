import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { groupNo } from "@/lib/utils/labels";
import EditGroupButton from "@/features/client-groups/components/EditGroupButton";
import NewGroupButton from "@/features/client-groups/components/NewGroupButton";
import ListSearch from "@/components/shared/ListSearch";
import ParamSelect from "@/components/shared/ParamSelect";
import { listGroups } from "@/features/client-groups/group.repository";
import { CLIENT_CATEGORIES, isCurrentCategory } from "@/config/statuses";

// "Not set, or an old category": groups made before the categories changed (review P1-05A) and not edited since.
const OLD = "Not set or old";

// Client groups: number, name, category and project counts, in the same list style as Projects.
// Active and Inactive tabs (a deactivated group takes no new projects); a category filter; search by name,
// number or category. Each name opens the group's projects.
// Only the admin creates or imports groups (2026-12-30). Partners edit and deactivate them; a senior sees the active ones and changes nothing.
// Everyone but the admin counts only the projects they can see (their teams', or with their own work): the database gives them no others.
export default async function Groups({ searchParams }: { searchParams: Promise<{ q?: string; view?: string; cat?: string }> }) {
  const me = await requireMe(["admin", "partner", "senior"]);
  const manages = me.role !== "senior";
  const creates = me.role === "admin";
  const sp = await searchParams;
  const all = (await listGroups()).filter((g) => manages || g.active);
  const inactive = manages && sp.view === "inactive";
  const cat = sp.cat && (CLIENT_CATEGORIES.includes(sp.cat) || sp.cat === OLD) ? sp.cat : "";
  const term = (sp.q ?? "").trim().toLowerCase();
  const fits = (g: (typeof all)[number]) =>
    (!cat || (cat === OLD ? !isCurrentCategory(g.category) : g.category === cat))
    && (!term || `${g.name} ${groupNo(g.code)} ${g.category}`.toLowerCase().includes(term));
  const count = (off: boolean) => all.filter((g) => g.active !== off && fits(g)).length;
  const groups = all.filter((g) => g.active !== inactive && fits(g));
  const href = (off: boolean) => {
    const q = new URLSearchParams({ ...(off ? { view: "inactive" } : {}), ...(cat ? { cat } : {}), ...(sp.q ? { q: sp.q } : {}) }).toString();
    return q ? `/groups?${q}` : "/groups";
  };
  return (
    <>
      <div className="head mb">
        <h1 className="sr">Groups</h1>
        <div className="bar tl">
          {creates && <NewGroupButton />}
          {creates && <Link href="/projects/import?what=groups" className="btn o">Import</Link>}
        </div>
        <div className="bar tr">
          {all.length > 0 && <ParamSelect name="cat" label="Client category" all="Every category" options={[...CLIENT_CATEGORIES, OLD]} />}
          {all.length > 0 && <ListSearch label="Search groups" />}
        </div>
      </div>
      <div className="wbar">
        <nav className="wtabs" aria-label="Show groups">
          {(manages ? [false, true] : [false]).map((off) => (
            <Link key={String(off)} href={href(off)} className={inactive === off ? "on" : ""} aria-current={inactive === off ? "page" : undefined}>
              {off ? "Inactive" : "Active"} <span className="bd">{count(off)}</span>
            </Link>
          ))}
        </nav>
        {me.role !== "admin" && <span className="sm">Counts include only the projects you can see.</span>}
      </div>
      <div className="card">
        {all.length === 0 ? <div className="empty">{creates ? "No groups yet. Create one to start adding projects." : manages ? "No groups yet." : "No active groups."}</div>
          : groups.length === 0 ? <div className="empty">{term || cat ? "No group matches." : inactive ? "No deactivated groups." : "No active groups."}</div> : (
            <div className="tblwrap">
              <table className="tbl">
                <thead><tr><th style={{ width: 84 }}>No.</th><th>Group</th><th className="hide">Client category</th><th className="r">Active</th><th className="r hide">Closed</th>{manages && <th><span className="sr">Edit</span></th>}</tr></thead>
                <tbody>
                  {groups.map((g) => {
                    const open = g.projects.filter((p) => p.status === "active").length;
                    const closed = g.projects.filter((p) => p.status === "closed").length;
                    return (
                      <tr key={g.id}>
                        <td className="num">{groupNo(g.code)}</td>
                        <td><Link className="pl2" href={`/groups/${g.id}`}>{g.name}</Link></td>
                        <td className="hide">{isCurrentCategory(g.category) ? g.category : <span className="sm" title="Edit the group to pick one of the new categories">{g.category} (old)</span>}</td>
                        <td className={`r ${open ? "" : "sm"}`}>{open}</td>
                        <td className="r hide sm">{closed}</td>
                        {manages && <td className="r"><EditGroupButton group={{ id: g.id, code: groupNo(g.code), name: g.name, category: g.category }} /></td>}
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
