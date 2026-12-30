import { parseCsv } from "@/lib/utils/sheet";

// Read a chosen .xlsx or .csv file into rows of cells, in the browser. The Excel reader loads only when needed.
export async function readRows(f: File): Promise<{ rows: unknown[][] } | { error: string }> {
  try {
    let rows: unknown[][];
    if (/\.csv$/i.test(f.name)) rows = parseCsv((await f.text()).replace(/^\uFEFF/, ""));
    else if (/\.xlsx$/i.test(f.name)) {
      const { readSheet } = await import("read-excel-file/browser");
      rows = (await readSheet(f)) as unknown[][];
    } else return { error: "Choose an .xlsx or .csv file." };
    return rows.some((r) => r.some((v) => String(v ?? "").trim())) ? { rows } : { error: "The file has no rows." };
  } catch {
    return { error: "This file could not be read. Save it as .xlsx or .csv and try again." };
  }
}
