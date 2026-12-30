import type { Person } from "@/types";
import { isHeaderRow, toIso } from "@/lib/utils/sheet";
import { canDo, canReview } from "@/lib/utils/positions";

// The subprojects file, read the same way by the Import page and by Create project.
export const SUBPROJECT_COLS = ["Subproject name", "Due date (DD-MM-YYYY)", "Doer", "Reviewer"];
export const PEOPLE_HINT = "Doer and Reviewer: the full name of someone in the project's team. Leave one empty and it is picked at random from the team.";

export type SubprojectTarget = { code: number; name: string; team: string; people: Person[] };
export type SubprojectRow = {
  line: number; code: string; name: string; due: string; proj?: SubprojectTarget;
  doerText: string; reviewerText: string; doer?: Person; reviewer?: Person; problem?: string;
};

const text = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ");
const norm = (v: string) => v.toLowerCase();

// Find the person a cell names in the project's team. Empty is fine: the database picks someone.
function find(cell: string, as: "doer" | "reviewer", team: string, people: Person[]): { person?: Person; problem?: string } {
  if (!cell) return {};
  const same = people.filter((p) => norm(text(p.full_name)) === norm(cell));
  if (!same.length) return { problem: `${cell} is not in ${team}` };
  if (same.length > 1) return { problem: `${team} has more than one ${cell}. Leave it empty and choose the ${as} in the app` };
  if (as === "doer" ? !canDo(same[0]) : !canReview(same[0])) {
    return { problem: `${same[0].full_name} cannot be the ${as}. ${as === "doer" ? "It must be a team member, a senior or a partner" : "It must be a senior or a partner"}` };
  }
  return { person: same[0] };
}

// Turn sheet rows into checked rows. With a target, every row goes into that project and a leading project-code column
// is ignored if it is there; without one, the first column is the project code. The database checks the same rules again.
export function toSubprojectRows(data: unknown[][], target: SubprojectTarget | null, projects: SubprojectTarget[] = []): SubprojectRow[] {
  const byCode = new Map(projects.map((p) => [String(p.code), p]));
  const out: SubprojectRow[] = [];
  let first = true;
  data.forEach((raw, i) => {
    const cells = raw.map((v) => (v instanceof Date ? v : text(v)));
    if (!cells.some((v) => v)) return;
    const heading = first && isHeaderRow(cells);
    first = false;
    if (heading) return;
    // "20015, GSTR-1, 11-08-2027" has a code in front; "2027, 11-08-2027, Riya Shah" is a subproject called 2027.
    const coded = !target || (/^\d+$/.test(String(cells[0])) && !!cells[2] && !toIso(cells[1]));
    const [n, d, dr, rv] = coded ? cells.slice(1) : cells;
    const code = target ? String(target.code) : text(cells[0]);
    const proj = target ?? byCode.get(code);
    const name = text(n), due = toIso(d), doerText = text(dr), reviewerText = text(rv);
    const doer = proj ? find(doerText, "doer", proj.team, proj.people) : {};
    const reviewer = proj ? find(reviewerText, "reviewer", proj.team, proj.people) : {};
    const problem =
      !proj ? "No project with this code" :
      !name ? "No subproject name" :
      !due ? "Due date must be DD-MM-YYYY" :
      doer.problem ?? reviewer.problem ??
      (doer.person && doer.person.id === reviewer.person?.id ? "The doer and reviewer must be different people" : undefined);
    out.push({ line: i + 1, code, name, due, proj, doerText, reviewerText, doer: doer.person, reviewer: reviewer.person, problem });
  });
  return out;
}

// The template: the columns, and one example row (with real people when the team is known).
export function subprojectTemplate(withCode: boolean, people: Person[] = []): string {
  const reviewer = people.find(canReview);
  const doer = people.find((p) => canDo(p) && p.id !== reviewer?.id);
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const row = ["GSTR-1 July", "11-08-2027", doer?.full_name ?? "Full name of the doer", reviewer?.full_name ?? "Full name of the reviewer"];
  return [withCode ? ["Project code", ...SUBPROJECT_COLS] : SUBPROJECT_COLS, withCode ? ["20015", ...row] : row]
    .map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
