import { groupNo } from "@/lib/utils/labels";
import { DEFAULT_FEE_STATUS, FEE_STATUS } from "@/config/statuses";
import type { Currency } from "@/types";
import { isHeaderRow, toIso } from "@/lib/utils/sheet";
import { parseMoney } from "@/features/projects/project.validation";

export type Group = { id: string; code: number; name: string };
export type Team = { id: string; name: string };
export type Existing = { group: string; name: string; code: number | string };
export type Row = {
  line: number; groupText: string; group?: Group; number: string; name: string; teamText: string; team?: Team;
  close: string; renewal: string; feeStatus: string; fee: string; currency: Currency; problem?: string;
};

const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");
// The same tidy-up the database does, so the preview shows the name as it will be saved.
const tidyName = (v: string) => { const t = v.trim().replace(/\s+/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };
const pickFrom = (list: string[], v: string) => list.find((x) => norm(x) === norm(v));

// Turn sheet rows into checked rows. With a group picked, a leading group column is ignored if it is there.
// numbered: the file has the firm's own project number before the name. An empty number means the app gives one.
export function toRows(data: unknown[][], target: string, groups: Group[], teams: Team[], existing: Existing[], numbered = false): Row[] {
  const out: Row[] = [];
  const seen = new Set<string>();
  const usedNumbers = new Set(existing.map((e) => String(e.code)));
  const findGroup = (v: string) => {
    const n = norm(v);
    return groups.find((g) => norm(g.name) === n || norm(groupNo(g.code)) === n || String(g.code) === n);
  };
  let first = true;
  data.forEach((raw, i) => {
    const cells = raw.map((v) => (v instanceof Date ? v : String(v ?? "").trim()));
    if (!cells.some((v) => v)) return;
    // Only the file's first filled row can be its heading row, and only if it reads like column names.
    const heading = first && isHeaderRow(cells);
    first = false;
    if (heading) return;
    let rest = cells;
    let groupText = "";
    let group: Group | undefined;
    if (target) {
      group = groups.find((g) => g.id === target);
      if (cells.length >= (numbered ? 8 : 7) && findGroup(String(cells[0]))) rest = cells.slice(1);
      groupText = group?.name ?? "";
    } else {
      groupText = String(cells[0] ?? "");
      group = findGroup(groupText);
      rest = cells.slice(1);
    }
    const number = numbered ? String(rest[0] ?? "") : "";
    const [n, t, c, rn, fs, fe] = numbered ? rest.slice(1) : rest;
    const close = toIso(c);
    const renewal = toIso(rn);
    const name = tidyName(String(n ?? ""));
    const teamText = String(t ?? "");
    const team = teams.find((x) => norm(x.name) === norm(teamText));
    const feeStatusText = String(fs ?? "");
    // Empty fee status means "Likely to change", the same default as the Create project form.
    const feeStatus = feeStatusText ? pickFrom(FEE_STATUS, feeStatusText) ?? "" : DEFAULT_FEE_STATUS;
    const fee = parseMoney(String(fe ?? ""));
    const feeOk = !("error" in fee);
    const key = `${group?.id}|${norm(name)}`;
    const rowProblem =
      !group ? (target ? "Pick a group" : "No active group with this name or number") :
      number && !/^[1-9]\d{0,4}$/.test(number) ? "Project number must be a whole number from 1 to 99999" :
      !name ? "No project name" :
      !team ? (teamText ? "No team with this name" : "No team") :
      !close ? "Close date must be DD-MM-YYYY" :
      rn && String(rn).trim() && !renewal ? "Renewal date must be DD-MM-YYYY" :
      renewal && renewal < close ? "Renewal is before the close date" :
      feeStatusText && !feeStatus ? `Fee status must be one of: ${FEE_STATUS.join(", ")}` :
      !feeOk ? fee.error :
      fee.fee == null ? "No fee" : undefined;
    // A name is taken only by a row that is going in: a bad row must not block a good row with the same name.
    const dup = !rowProblem && group && name && (seen.has(key) || existing.some((e) => e.group === group!.id && norm(e.name) === norm(name)));
    const taken = !rowProblem && !dup && !!number && usedNumbers.has(number);
    if (!rowProblem && !dup && !taken) { seen.add(key); if (number) usedNumbers.add(number); }
    const problem = rowProblem ?? (dup ? "This group already has a project with this name" : taken ? `Project number ${number} is already used` : undefined);
    out.push({
      line: i + 1, groupText, group, number, name, teamText, team, close, renewal,
      feeStatus, fee: feeOk && fee.fee != null ? String(fee.fee) : "", currency: feeOk ? fee.currency : "INR", problem,
    });
  });
  return out;
}
