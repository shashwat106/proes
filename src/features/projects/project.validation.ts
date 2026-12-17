import type { NewProjectInput } from "./project.types";

// A fee as typed: ₹, commas, spaces and "Rs" are allowed; anything else (minus signs, "50k", "1.2.3") is refused,
// never guessed. Returns the amount, null for empty, or an error message.
export function parseFee(text: string): { fee: number | null } | { error: string } {
  const t = text.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  if (!t) return { fee: null };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { error: "Fee must be a number in rupees, like 50000 or 1,25,000." };
  return { fee: Number(t) };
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
