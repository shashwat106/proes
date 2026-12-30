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

// (db) New and edited groups must use exactly these values (review of 20 Dec 2026, P1-05A). Older groups may still
// hold a value from before (Not set, Private limited company, LLP...) until someone edits them.
export const CLIENT_CATEGORIES = ["Multinational Corporation", "Start-up", "Domestic Company", "Individual", "Internal"];
export const isCurrentCategory = (c: string) => CLIENT_CATEGORIES.includes(c);
export const FEE_BASIS = ["Per month", "Per quarter", "Fixed", "Per deliverable", "Time-based"];
export const FEE_STATUS = ["Final", "Not yet decided", "Likely to change"];
// (db) A project can be sent to close only at this fee status.
export const FINAL_FEE_STATUS = "Final";
export const DEFAULT_FEE_STATUS = "Likely to change";
