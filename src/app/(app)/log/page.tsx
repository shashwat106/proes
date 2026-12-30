import Link from "next/link";
import { requireMe } from "@/lib/authentication/session";
import { LOG_PAGE_LIMIT } from "@/config/business-rules";
import { FIRM_TIME_ZONE } from "@/config/application";
import { isUuid } from "@/lib/validation/ids";
import { visibleTeams } from "@/features/teams/team.repository";
import { changeIps, latestChanges, type LogEntry as Entry } from "@/features/activity-log/activity-log.repository";

// The activity log is append-only in the database. Partners and admins see every team;
// seniors, partners and team members see the teams they belong to. Entries are grouped by project,
// most recently changed project first. The admin also sees the IP address each change came from.

export default async function Log({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const me = await requireMe(["partner", "admin", "senior", "member"]);
  const asked = (await searchParams).team ?? "";
  const team = isUuid(asked) ? asked : "";
  const [teams, entries] = await Promise.all([visibleTeams(me), latestChanges(team)]);
  const ips = me.role === "admin" ? await changeIps(entries.map((e) => e.id)) : null;

  // Entries arrive newest first, so a Map keeps projects in order of their latest change.
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const k = e.project_id ?? "";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(e);
  }
  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: FIRM_TIME_ZONE });
  const many = (teams?.length ?? 0) > 1;

  return (
    <>
      <h1 className="sr">Activity log</h1>
      {many && (
        <div className="head mb"><div className="bar tr"><div className="seg">
          <Link href="/log" className={`segl ${team ? "" : "on"}`}>All</Link>
          {teams!.map((t) => <Link key={t.id} href={`/log?team=${t.id}`} className={`segl ${team === t.id ? "on" : ""}`}>{t.name}</Link>)}
        </div></div></div>
      )}
      <div className="pcards">
        {groups.size === 0 && <div className="empty">Nothing yet.</div>}
        {entries.length === LOG_PAGE_LIMIT && <p className="note">Showing the latest {LOG_PAGE_LIMIT} changes. Older changes are kept, but not listed here.</p>}
        {[...groups].map(([k, es], i) => {
          const p = es[0].project;
          return (
            <details key={k || "none"} className="proj" open={i === 0}>
              <summary className="row pband">
                <span className="chev" aria-hidden="true" />
                {p && <span className="code">{p.code}</span>}
                <span className="pname pn2"><span className="plink">{p ? p.name : "Teams and people"}</span>{p?.client && <span className="sm">{p.client.name}{many && !team ? ` · ${es[0].team?.name ?? "Firm-wide"}` : ""}</span>}</span>
                <span className="sm">{es.length} {es.length === 1 ? "change" : "changes"}</span>
              </summary>
              <div className="inset scroll">
                <table className="logt">
                  <tbody>
                    {es.map((e) => (
                      <tr key={e.id}>
                        <td className="w">{when(e.at)}</td>
                        <td className="p">{e.actor?.full_name ?? "System"}</td>
                        <td>{e.summary}</td>
                        {ips && <td className="ip">{ips.get(e.id) ?? ""}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}
