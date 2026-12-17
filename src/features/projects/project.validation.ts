import type { NewProjectInput } from "./project.types";

// A fee as typed: ₹, commas, spaces and "Rs" are allowed; anything else (minus signs, "50k", "1.2.3") is refused,
// never guessed. Returns the amount, null for empty, or an error message.
// Commas must sit where people write them: Indian (1,25,000) or international (125,000) grouping, so a slip like
// "1,2,3" is refused instead of read as 123. Paise: at most two decimal places. The one rule for the Create project
// form, both imports and the server.
export function parseFee(text: string): { fee: number | null } | { error: string } {
  const t = String(text ?? "").replace(/[₹\s]/g, "").replace(/^rs\.?/i, "");
  if (!t) return { fee: null };
  const whole = t.split(".")[0];
  const grouped = !whole.includes(",") || /^\d{1,2}(,\d{2})*,\d{3}$/.test(whole) || /^\d{1,3}(,\d{3})+$/.test(whole);
  if (!grouped || !/^\d+(\.\d{1,2})?$/.test(t.replace(/,/g, ""))) {
    return { error: "Fee must be a number in rupees, like 50000 or 1,25,000 (at most 2 decimal places)." };
  }
  return { fee: Number(t.replace(/,/g, "")) };
}

// Checks a new project before it goes to the database (which checks again).
export function checkNewProject(f: NewProjectInput): string | null {
  if (!f.name.trim()) return "Add a project name.";
  if (!f.group) return "Pick a client group.";
  if (!f.team) return "Pick a team.";
  if (!f.close) return "Add a close date.";
  const fee = parseFee(f.fee);
  return "error" in fee ? fee.error : null;
}
