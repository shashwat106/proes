import Pager from "@/components/shared/Pager";
import ParamSelect from "@/components/shared/ParamSelect";
import { FIRM_TIME_ZONE } from "@/config/application";
import { LIST_PAGE_SIZE } from "@/config/business-rules";
import { deviceLabel } from "@/lib/utils/device";
import type { SignRow } from "../sign-in.repository";

const EVENT = { sign_in: "Signed in", sign_out: "Signed out", idle_sign_out: "Signed out (no activity)" } as const;
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: FIRM_TIME_ZONE });

// Who signed in and out, when and from where. Admin only (the page and the database both check).
export default function SignIns({ rows, total, page, person, people }: {
  rows: SignRow[]; total: number; page: number; person: string; people: { id: string; full_name: string }[];
}) {
  const href = (n: number) => `/admin?tab=signins${person ? `&person=${person}` : ""}${n > 1 ? `&p=${n}` : ""}`;
  return (
    <>
      <div className="bar" style={{ marginBottom: 14 }}><ParamSelect name="person" label="Person" all="Everyone" options={people.map((p): [string, string] => [p.id, p.full_name])} /></div>
      {rows.length === 0 ? <div className="empty">No sign-ins recorded yet.</div> : (
        <div className="card scroll">
          <table className="logt signs">
            <thead><tr><th scope="col">When</th><th scope="col">Person</th><th scope="col">What</th><th scope="col">IP address</th><th scope="col">Device</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="w">{when(r.at)}</td>
                  <td className="p" title={r.person?.email}>{r.person?.full_name ?? "Unknown"}</td>
                  <td>{EVENT[r.event]}</td>
                  <td className="ip" title={r.gateway_ip ? `Reached the database from ${r.gateway_ip}` : undefined}>{r.ip ?? "Not known"}</td>
                  <td title={r.device ?? undefined}>{deviceLabel(r.device)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} size={LIST_PAGE_SIZE} total={total} href={href} />
    </>
  );
}
