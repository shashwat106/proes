// Reading Excel / CSV rows, shared by the project and subproject imports.

// DD-MM-YYYY (or DD/MM/YYYY), or an Excel date cell → YYYY-MM-DD. Empty when it isn't a real date.
export function toIso(v: unknown): string {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const m = String(v ?? "").match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (!m) return "";
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(iso + "T00:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "";
}

// Small CSV reader: commas, quoted fields with "" escapes, CRLF or LF.
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

// Is this the file's heading row? Decided by the column names, never by a bad value: a data row with a wrong date
// must show up in the preview with its problem, not vanish as if it were a heading.
// A cell counts as a heading when it is made only of heading words ("Close date (DD-MM-YYYY)", "Fee (INR)",
// "Group no."), so a project called "Team A" or "Project status review" is never taken for one.
const HEADING_WORDS = new Set([
  "group", "groups", "no", "number", "client", "project", "projects", "subproject", "subprojects", "name", "code", "team",
  "close", "closing", "renewal", "due", "date", "fee", "fees", "status", "basis", "inr", "rs", "amount", "dd", "mm", "yyyy",
  "of", "the", "closed",
]);
export function isHeaderRow(cells: unknown[]): boolean {
  const filled = cells.filter((v) => v instanceof Date || String(v ?? "").trim() !== "");
  if (!filled.length || filled.some((v) => v instanceof Date || toIso(v) !== "")) return false;
  const heading = (v: unknown) => {
    const words = String(v).toLowerCase().split(/[^a-z]+/).filter(Boolean);
    return words.length > 0 && words.every((w) => HEADING_WORDS.has(w)) && !/\d/.test(String(v).replace(/dd|mm|yyyy/gi, ""));
  };
  return filled.filter(heading).length >= Math.max(1, Math.ceil((filled.length * 2) / 3));
}

// Subproject numbers run 101 to 999 within a project. How many more fit, given its highest number so far.
export const SUB_NUMBER_LAST = 999;
export const subprojectRoom = (lastSeq: number | null | undefined) => SUB_NUMBER_LAST - Math.max(lastSeq ?? 0, 100);
