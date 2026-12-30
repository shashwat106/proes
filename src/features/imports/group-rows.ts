import { FIRM_CODE_FROM } from "@/config/application";
import { CLIENT_CATEGORIES } from "@/config/statuses";
import { isHeaderRow } from "@/lib/utils/sheet";
import { groupNo } from "@/lib/utils/labels";

export type GroupRow = { line: number; name: string; category: string; code: string; active: boolean | null; activeText: string; problem?: string };

const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");
const YES = ["", "active", "yes", "y"];
const NO = ["inactive", "in-active", "not active", "no", "n"];

// Turn sheet rows into checked groups: Group name, Client category, Group code (optional), Active or inactive
// (empty = active). The database checks the same rules again.
export function toGroupRows(data: unknown[][], existing: { code: number; name: string }[]): GroupRow[] {
  const names = new Map(existing.map((g) => [norm(g.name), groupNo(g.code)]));
  const codes = new Map(existing.map((g) => [String(g.code), g.name]));
  const out: GroupRow[] = [];
  let first = true;
  data.forEach((raw, i) => {
    const [name = "", cat = "", code = "", act = ""] = raw.map((v) => String(v ?? "").trim().replace(/\s+/g, " "));
    if (!name && !cat && !code && !act) return;
    const category = CLIENT_CATEGORIES.find((c) => norm(c) === norm(cat));
    // A real category in its place means this is a group, even one with a name like "Active Group".
    const heading = first && !category && isHeaderRow([name, cat, code, act]);
    first = false;
    if (heading) return;
    const active = YES.includes(norm(act)) ? true : NO.includes(norm(act)) ? false : null;
    const problem =
      !name ? "No group name" :
      !cat ? "No client category" :
      !category ? `Client category must be one of: ${CLIENT_CATEGORIES.join(", ")}` :
      code && (!/^\d{4,5}$/.test(code) || Number(code) < FIRM_CODE_FROM) ? `Group code must be a number from ${FIRM_CODE_FROM} to 99999` :
      active === null ? "Write Active or Inactive" :
      names.has(norm(name)) ? `Already a group with this name${names.get(norm(name)) ? ` (${names.get(norm(name))})` : " higher up in the file"}` :
      code && codes.has(code) ? `Group code ${code} is already used by ${codes.get(code)}` : undefined;
    // A name or code is taken only by a row that is going in.
    if (!problem) { names.set(norm(name), ""); if (code) codes.set(code, name); }
    out.push({ line: i + 1, name, category: category ?? cat, code, active, activeText: act, problem });
  });
  return out;
}
