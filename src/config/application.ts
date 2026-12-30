import type { Role } from "@/types";

// Fixed facts about the firm and the app's own names. Change them here, not in the code that uses them.

// The firm works on India time. Never use the computer's own clock setting: a cloud server runs on UTC,
// which would put "today" a day behind from midnight to 5:30 am. The database uses the same zone.
export const FIRM_TIME_ZONE = "Asia/Kolkata";
export const FIRM_UTC_OFFSET = "+05:30";

// Where proof files are stored (a private Supabase Storage bucket).
export const PROOF_BUCKET = "proof";
// Where screenshots sent with bug reports are stored (private too).
export const FEEDBACK_BUCKET = "feedback";

// Remembers which teams were last picked on the Teams page, on this computer, for a year.
export const TEAMS_COOKIE = { name: "acupro_teams", maxAgeSeconds: 60 * 60 * 24 * 365 };

// Group numbers are stored from 5001 up and shown as G-001, G-002, ...
export const GROUP_CODE_BASE = 5000;
// The firm's own client codes (9435) start here and show as they are. Numbers the app gives stop at 8999.
export const FIRM_CODE_FROM = 9000;

// The page each level lands on; the logo goes there too.
export const HOME: Record<Role, string> = {
  admin: "/teams",   // the teams' work, as the user chose
  partner: "/overview",
  senior: "/work",
  member: "/work",
};
