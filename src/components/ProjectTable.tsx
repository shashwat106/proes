import Link from "next/link";
import { fdy, inr, projectState } from "@/lib/labels";

export type ProjectRow = {
  id: string; code: number; name: string; status: string; close_date: string | null; renewal_date?: string | null;
  fee: number | null; close_requested_at: string | null; client?: { name: string }; team: { name: string };
  subs: { status: string; approval: string }[];
};

// The admin's list of projects (Projects page and a group's page). Same rhythm as the team page's rows:
// a quiet header line, the code in sage, the name as the link, progress worded as on the team page.
export default function ProjectTable({ list, showClient = true, showRenewal = false }: {
  list: ProjectRow[]; showClient?: boolean; showRenewal?: boolean;
}) {
  return (
    <div className="tblwrap">
      <table className="tbl">
        <thead>
          <tr>
            <th style={{ width: 84 }}>Code</th><th>Project</th><th className="hide">Team</th>
            <th className="hide">Close date</th>{showRenewal && <th className="hide">Renewal</th>}
            <th>Progress</th><th className="r hide">Fee</th>
          </tr>
        </thead>
        <tbody>
          {list.map((p) => {
            const st = projectState(p, p.subs);
            return (
              <tr key={p.id}>
                <td className="num">{p.code}</td>
                <td><Link className="pl2" href={`/projects/${p.id}`}>{p.name}</Link>{showClient && p.client && <span className="reg">{p.client.name}</span>}</td>
                <td className="hide">{p.team.name}</td>
                <td className="hide">{fdy(p.close_date)}</td>
                {showRenewal && <td className="hide">{fdy(p.renewal_date ?? null)}</td>}
                <td className={`sm ${st.tone}`}>{st.text}</td>
                <td className="r hide">{inr(p.fee)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
