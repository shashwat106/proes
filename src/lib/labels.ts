// Four statuses only. Sending back returns work to in progress; not applicable closes it with date filed NA.
export type Status = "not_started" | "in_progress" | "submitted" | "closed";
export type Category = "statutory" | "non_statutory" | "meeting";

export const TAG: Record<Status, [string, string]> = {
  not_started: ["Not started", ""],
  in_progress: ["Work in progress", "p"],
  submitted: ["Sent for review", "s"],
  closed: ["Reviewed and closed", "d"],
};

export const CATEGORY: Record<Category, string> = {
  statutory: "Statutory",
  non_statutory: "Non-statutory",
  meeting: "Meeting action",
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fd = (iso: string) => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`;

export const todayIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const isoInDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const isLate = (s: { due: string; status: Status }) =>
  !["closed", "submitted"].includes(s.status) && s.due < todayIso();

export const firstName = (n: string) => n.split(" ")[0];

// Whole days from a to b (ISO dates).
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
// The Sunday that ends this week (weeks run Monday to Sunday), plus `weeks` more weeks.
export const weekEndIso = (weeks = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7) + 7 * weeks);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

// Group numbers are stored from 5001 up and shown as G-001, G-002, ...
export const groupNo = (code: number) => `G-${String(code - 5000).padStart(3, "0")}`;
// 2027-03-31 → 31-03-2027, the way the firm writes dates.
export const dmy = (iso: string | null) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : "");
export const inr = (n: number | null) => (n == null ? "" : `₹ ${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);

export const CLIENT_CATEGORIES = [
  "Individual", "HUF", "Partnership firm", "LLP", "Private limited company", "Public limited company", "Trust or society",
];
export const FEE_BASIS = ["Per month", "Per quarter", "Fixed", "Per deliverable", "Time-based"];
export const FEE_STATUS = ["Final", "Not yet decided", "Likely to change"];
