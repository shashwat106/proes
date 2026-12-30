// How dates, money and progress read everywhere. Pure functions: no database, no React.
import type { Status } from "@/types";
import { FIRM_CODE_FROM, FIRM_TIME_ZONE, FIRM_UTC_OFFSET, GROUP_CODE_BASE } from "@/config/application";
import { ARCHIVE_AFTER_YEARS, WEEKDAY_WITHIN_DAYS } from "@/config/business-rules";
import { OPEN_STATUSES } from "@/config/statuses";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fd = (iso: string) => `${Number(iso.slice(8, 10))} ${MON[Number(iso.slice(5, 7)) - 1]}`;

// The firm works on India time (see config/application.ts), whatever the server's own clock setting.
const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: FIRM_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
// The firm's calendar date of a moment, e.g. a comment's time → "2026-12-16".
export const firmDate = (moment: string | Date) => ymd.format(new Date(moment));
export const todayIso = () => firmDate(new Date());
const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const isoInDays = (n: number) => addDays(todayIso(), n);
// Archived: closed more than ARCHIVE_AFTER_YEARS ago (the database decides the same way, in is_archived).
// A project closed before the closing time was recorded uses its close date.
export const isArchived = (p: { status: string; closed_at?: string | null; close_date?: string | null }) => {
  if (p.status !== "closed") return false;
  const at = p.closed_at ?? (p.close_date ? `${p.close_date}T00:00:00${FIRM_UTC_OFFSET}` : null);
  if (!at) return false;
  const cutoff = new Date(); cutoff.setFullYear(cutoff.getFullYear() - ARCHIVE_AFTER_YEARS);
  return new Date(at) < cutoff;
};
export const isLate = (s: { due: string; status: Status }) =>
  !["closed", "submitted"].includes(s.status) && s.due < todayIso();

const TITLES = /^(CA|CS|CMA|Mr|Mrs|Ms|Dr|Er|Adv|Prof|Sh|Shri|Smt)\.?$/;
const nameWords = (n: string) => { const w = n.split(" ").filter(Boolean), t = w.filter((x) => !TITLES.test(x)); return t.length ? t : w; };
// The short form of a name: no title, and initials keep the word after them ("S.K. Sharma", "Md Irfan").
export const firstName = (n: string) => {
  const w = nameWords(n);
  const end = w.findIndex((x) => !(x.endsWith(".") || /^(Md|Mohd)$/.test(x) || (x === x.toUpperCase() && x !== x.toLowerCase())));
  return (end < 0 ? w : w.slice(0, end + 1)).join(" ");
};
export const initials = (n: string) => nameWords(n).map((w) => w[0]).slice(0, 2).join("");

// Whole days from a to b (ISO dates).
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
// The Sunday that ends this week (weeks run Monday to Sunday), plus `weeks` more weeks.
export const weekEndIso = (weeks = 0) => {
  const today = todayIso();
  const weekday = new Date(today + "T00:00:00Z").getUTCDay();
  return addDays(today, ((7 - weekday) % 7) + 7 * weeks);
};

// Group numbers are stored from 5001 up and shown as G-001, G-002, ...
export const groupNo = (code: number) =>
  code >= FIRM_CODE_FROM ? String(code) : `G-${String(code - GROUP_CODE_BASE).padStart(3, "0")}`;
// A date the way rows show it everywhere: "11 Jul", with the year only when it is not this year ("31 Mar 2027").
// Shown wherever a value is missing (decision 0023): an empty cell reads as "–", never as blank.
export const NONE = "–";
export const fdy = (iso: string | null) => (!iso ? NONE : iso.slice(0, 4) === todayIso().slice(0, 4) ? fd(iso) : `${fd(iso)} ${iso.slice(0, 4)}`);
// How far a project has got, as the team page shows it: "Closed", "Waiting to close" or "3 of 5 closed".
// How far along a project is: its live (not rejected) subprojects, and how many of those are closed.
export type Progress = { live: number; closed: number };
export const NO_PROGRESS: Progress = { live: 0, closed: 0 };
export function countProgress(subs: { status: string; approval: string }[]): Progress {
  const live = subs.filter((s) => s.approval !== "rejected");
  return { live: live.length, closed: live.filter((s) => s.status === "closed").length };
}
export function projectState(p: { status: string; close_requested_at: string | null }, { live, closed }: Progress) {
  if (p.status === "closed") return { text: "Closed", tone: "" };
  if (p.close_requested_at) return { text: "Waiting to close", tone: "wait" };
  if (!live) return { text: "No subprojects", tone: "" };
  return { text: `${closed} of ${live} closed`, tone: closed === live ? "okc" : "" };
}
// 2027-03-31 → 31-03-2027, the way the firm writes dates in its files (import only).
export const dmy = (iso: string | null) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : NONE);
// A fee as it reads everywhere: "₹ 1,25,000", or "USD 750" for a fee in dollars.
export const money = (n: number | null, currency?: string) =>
  (n != null && currency === "USD" ? `USD ${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : inr(n));
// A project's number as the firm writes it. A few old ones keep letters after the digits (2592R, "2694 old").
export const projectNo = (p: { code: number; code_suffix?: string }) => `${p.code}${p.code_suffix ?? ""}`;
export const inr = (n: number | null) => (n == null ? NONE : `₹ ${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);

// How a due date reads everywhere: "4 days late", "Today", "Fri 18 Jun" within a fortnight or so, else "11 Jul".
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// A date in the next WEEKDAY_WITHIN_DAYS days carries its weekday ("Sun 20 Dec"), whatever the status.
export const nearDate = (due: string) => { const n = daysBetween(todayIso(), due); return n > 0 && n <= WEEKDAY_WITHIN_DAYS ? `${WD[new Date(due + "T00:00:00").getDay()]} ${fd(due)}` : fd(due); };
export const isOpenStatus = (s: Status) => OPEN_STATUSES.includes(s);
// A subproject's due date, with its weekday ("Wed 31-03-27"). Open work past its date is "late" (red), due today
// is "today"; note says how late, for hover text and the work window.
export function whenDue(due: string, status: Status): { text: string; tone: "late" | "today" | ""; note: string } {
  const n = daysBetween(todayIso(), due);
  const text = fullDate(due);
  if (isOpenStatus(status) && n < 0) return { text, tone: "late", note: `${-n} day${n === -1 ? "" : "s"} late` };
  if (isOpenStatus(status) && n === 0) return { text, tone: "today", note: "Today" };
  return { text, tone: "", note: "" };
}

// Weekday, then dd-mm-yy: "Wed 31-03-27".
export const fullDate = (iso: string) =>
  `${WD[new Date(iso + "T00:00:00Z").getUTCDay()]} ${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(2, 4)}`;

// Subprojects in due-date order, earliest first; on the same day, by number.
export const byDue = (a: { due: string; code: string }, b: { due: string; code: string }) =>
  a.due.localeCompare(b.due) || byCode(a.code, b.code);

// Subproject codes in number order: 20015-101, 20015-999, 20015-1000 (not as text, which puts 1000 before 101).
export const byCode = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
