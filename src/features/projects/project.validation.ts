import type { Currency } from "@/types";
import type { EditProjectInput, NewProjectInput } from "./project.types";

// The one fee rule for the Create project form, both imports and the server. The whole entry must be an amount:
//   an optional ₹ or Rs / Rs. at the start, then digits with commas only where people write them (1,25,000 Indian
//   or 125,000 international), then at most 2 decimal places. Nothing else anywhere: "12₹34", "1 2", "50.1,2"
//   and a lone "₹" are refused, never guessed. The database stores up to 9,99,99,99,99,999.99 (numeric 14,2).
// Returns the amount, null for empty, or an error message.
export const MAX_FEE = 999_999_999_999.99;
const FEE = /^(?:₹|rs\.?)?\s*(\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(\.\d{1,2})?$/i;
const FEE_HELP = "Fee must be an amount, like 50000 or 1,25,000.50.";

export function parseFee(text: string): { fee: number | null } | { error: string } {
  const t = String(text ?? "").trim();
  if (!t) return { fee: null };
  const m = FEE.exec(t);
  if (!m) return { error: FEE_HELP };
  const fee = Number(m[1].replace(/,/g, "") + (m[2] ?? ""));
  if (fee > MAX_FEE) return { error: "Fee is too large. The most it can be is ₹ 9,99,99,99,99,999.99." };
  return { fee };
}

// A fee in a file may name its currency: "750 USD", "USD 750", "$750". Without one it is in rupees.
const DOLLARS = /^(?:usd|us\$|\$)\s*(?=\d)|(?<=\d)\s*(?:usd|us\$|\$)$/i;
export function parseMoney(text: string): { fee: number | null; currency: Currency } | { error: string } {
  const t = String(text ?? "").trim();
  const usd = DOLLARS.test(t);
  const amount = usd ? t.replace(DOLLARS, "") : t;
  // "Rs 750 USD" names two currencies: refused, never guessed.
  if (usd && !/^\d/.test(amount)) return { error: FEE_HELP };
  const fee = parseFee(amount);
  return "error" in fee ? fee : { fee: fee.fee, currency: usd ? "USD" : "INR" };
}

// Checks a new project before it goes to the database (which checks again).
export function checkNewProject(f: NewProjectInput): string | null {
  if (!f.name.trim()) return "Add a project name.";
  if (!f.group) return "Pick a client group.";
  if (!f.team) return "Pick a team.";
  if (!f.close) return "Add a close date.";
  const fee = parseFee(f.fee);
  if ("error" in fee) return fee.error;
  return fee.fee == null ? "Add the fee." : null;
}

// Checks an edited project before it goes to the database (which checks again).
export function checkEditProject(f: EditProjectInput): string | null {
  if (!f.name.trim()) return "Add a project name.";
  if (!f.group) return "Pick a client group.";
  if (!f.team) return "Pick a team.";
  if (!f.close) return "Add a close date.";
  if (f.renewal && f.renewal < f.close) return "The renewal date cannot be before the close date.";
  const fee = parseFee(f.fee);
  if ("error" in fee) return fee.error;
  return fee.fee == null ? "Add the fee." : null;
}
