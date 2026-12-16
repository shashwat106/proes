// Four statuses only. Sending back returns work to in progress; not applicable closes it with date filed NA.
export type Status = "not_started" | "in_progress" | "submitted" | "closed";
export type Category = "statutory" | "non_statutory" | "meeting";

export const TAG: Record<Status, [string, string]> = {
  not_started: ["Not started", ""],
  in_progress: ["In progress", "p"],
  submitted: ["Submitted", "s"],
  closed: ["Reviewed and closed", "d"],
};

export const CATEGORY: Record<Category, string> = {
  statutory: "Statutory",
  non_statutory: "Non-statutory",
  meeting: "Meeting action",
};

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fd = (iso: string) => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`;

// The firm works on India time. Never use the computer's own clock setting: a cloud server runs on
// UTC, which would put "today" a day behind from midnight to 5:30 am.
const FIRM_TZ = "Asia/Kolkata";
const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: FIRM_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
// The firm's calendar date of a moment, e.g. a comment's time → "2026-12-16".
export const firmDate = (moment: string | Date) => ymd.format(new Date(moment));
export const todayIso = () => firmDate(new Date());
const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const isoInDays = (n: number) => addDays(todayIso(), n);
// Archived: closed more than a year ago (the database decides the same way, in is_archived).
// A project closed before the closing time was recorded uses its close date.
export const isArchived = (p: { status: string; closed_at?: string | null; close_date?: string | null }) => {
  if (p.status !== "closed") return false;
  const at = p.closed_at ?? (p.close_date ? `${p.close_date}T00:00:00+05:30` : null);
  if (!at) return false;
  const yearAgo = new Date(); yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  return new Date(at) < yearAgo;
};
export const isLate = (s: { due: string; status: Status }) =>
  !["closed", "submitted"].includes(s.status) && s.due < todayIso();

export const firstName = (n: string) => n.split(" ")[0];

// Whole days from a to b (ISO dates).
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
// The Sunday that ends this week (weeks run Monday to Sunday), plus `weeks` more weeks.
export const weekEndIso = (weeks = 0) => {
  const today = todayIso();
  const weekday = new Date(today + "T00:00:00Z").getUTCDay();
  return addDays(today, ((7 - weekday) % 7) + 7 * weeks);
};

// Group numbers are stored from 5001 up and shown as G-001, G-002, ...
export const groupNo = (code: number) => `G-${String(code - 5000).padStart(3, "0")}`;
// A date the way rows show it everywhere: "11 Jul", with the year only when it is not this year ("31 Mar 2027").
// Shown wherever a value is missing (decision 0023): an empty cell reads as "–", never as blank.
export const NONE = "–";
export const fdy = (iso: string | null) => (!iso ? NONE : iso.slice(0, 4) === todayIso().slice(0, 4) ? fd(iso) : `${fd(iso)} ${iso.slice(0, 4)}`);
// How far a project has got, as the team page shows it: "Closed", "Waiting to close" or "3 of 5 closed".
export function projectState(p: { status: string; close_requested_at: string | null }, subs: { status: string; approval: string }[]) {
  const live = subs.filter((s) => s.approval !== "rejected");
  const done = live.filter((s) => s.status === "closed").length;
  if (p.status === "closed") return { text: "Closed", tone: "" };
  if (p.close_requested_at) return { text: "Waiting to close", tone: "wait" };
  if (!live.length) return { text: "No subprojects", tone: "" };
  return { text: `${done} of ${live.length} closed`, tone: live.length > 0 && done === live.length ? "okc" : "" };
}
// 2027-03-31 → 31-03-2027, the way the firm writes dates in its files (import only).
export const dmy = (iso: string | null) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : NONE);
export const inr = (n: number | null) => (n == null ? NONE : `₹ ${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);

export const CLIENT_CATEGORIES = [
  "Individual", "HUF", "Partnership firm", "LLP", "Private limited company", "Public limited company", "Trust or society",
];
export const FEE_BASIS = ["Per month", "Per quarter", "Fixed", "Per deliverable", "Time-based"];
export const FEE_STATUS = ["Final", "Not yet decided", "Likely to change"];

// How a due date reads everywhere: "4 days late", "Today", "Fri 18 Jun" within 12 days, else "11 Jul".
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// A date in the next 12 days carries its weekday ("Sun 20 Dec"), whatever the status.
export const nearDate = (due: string) => { const n = daysBetween(todayIso(), due); return n > 0 && n <= 12 ? `${WD[new Date(due + "T00:00:00").getDay()]} ${fd(due)}` : fd(due); };
export const isOpenStatus = (s: Status) => s === "not_started" || s === "in_progress";
export function whenDue(due: string, status: Status): { text: string; tone: "late" | "today" | "" } {
  const n = daysBetween(todayIso(), due);
  if (isOpenStatus(status) && n < 0) return { text: `${-n} day${n === -1 ? "" : "s"} late`, tone: "late" };
  if (isOpenStatus(status) && n === 0) return { text: "Today", tone: "today" };
  return { text: nearDate(due), tone: "" };
}
