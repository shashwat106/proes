import type { Category, Status } from "@/types";

// Four statuses only. Sending back returns work to in progress; not applicable closes it with date filed NA.
// [label, tag colour class]
export const TAG: Record<Status, [string, string]> = {
  not_started: ["Not started", ""],
  in_progress: ["In progress", "p"],
  submitted: ["Submitted", "s"],
  closed: ["Reviewed and closed", "d"],
};
export const OPEN_STATUSES: Status[] = ["not_started", "in_progress"];
// Everything that still needs someone: open work plus work waiting for its reviewer.
export const UNFINISHED_STATUSES: Status[] = ["not_started", "in_progress", "submitted"];

export const CATEGORY: Record<Category, string> = {
  statutory: "Statutory",
  non_statutory: "Non-statutory",
  meeting: "Meeting action",
};

// (db) The database accepts exactly these values.
export const CLIENT_CATEGORIES = [
  "Individual", "HUF", "Partnership firm", "LLP", "Private limited company", "Public limited company", "Trust or society",
];
export const FEE_BASIS = ["Per month", "Per quarter", "Fixed", "Per deliverable", "Time-based"];
export const FEE_STATUS = ["Final", "Not yet decided", "Likely to change"];
export const DEFAULT_FEE_STATUS = "Likely to change";
