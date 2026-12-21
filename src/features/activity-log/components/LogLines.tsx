import { FIRM_TIME_ZONE } from "@/config/application";
import type { LogLine } from "@/features/activity-log/activity-log.actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: FIRM_TIME_ZONE });

// Log entries as on the Activity log page: when, who, what (each summary already names its subproject).
// compact (the narrow subproject window): when and who on one line, what below.
export default function LogLines({ lines, empty, compact }: { lines: LogLine[]; empty: string; compact?: boolean }) {
  if (!lines.length) return <div className="empty">{empty}</div>;
  if (compact) return (
    <div className="inset logbox logc" role="list">
      {lines.map((e) => (
        <div key={e.id} role="listitem"><span className="sm">{when(e.at)} · <b>{e.who}</b></span><br />{e.summary}</div>
      ))}
    </div>
  );
  return (
    <div className="inset scroll logbox">
      <table className="logt">
        <tbody>
          {lines.map((e) => (
            <tr key={e.id}>
              <td className="w">{when(e.at)}</td>
              <td className="p">{e.who}</td>
              <td>{e.summary}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
