export type Kind = "problem" | "suggestion";
export type Impact = "small" | "slow" | "stuck";
export type FeedbackStatus = "new" | "in_progress" | "fixed" | "wont_fix";

export type Shot = { id: string; storage_path: string; cleared: boolean };
export type Report = {
  id: number; created_at: string; kind: Kind; body: string; impact: Impact | null; page: string | null; project: string | null;
  device: string | null; screen: string | null; error_ref: string | null; status: FeedbackStatus; reply: string | null;
  ready: boolean; dev_text: string | null; person: { full_name: string } | null; files: Shot[];
};

// (db: feedback.impact) What the reporter picks, and the short form in the list.
export const IMPACT: Record<Impact, [string, string]> = {
  small: ["Yes, it is a small problem", "Small problem"],
  slow: ["Yes, but it slows me down", "Slows them down"],
  stuck: ["No, I am stuck", "Stuck"],
};
// (db: feedback.status) Words, not coloured boxes: those are for the four subproject statuses.
export const FEEDBACK_STATUS: Record<FeedbackStatus, string> = { new: "New", in_progress: "Being fixed", fixed: "Fixed", wont_fix: "Won't fix" };
const SUGGESTION_STATUS: Record<FeedbackStatus, string> = { new: "New", in_progress: "Being built", fixed: "Done", wont_fix: "Not planned" };
export const statusLabels = (kind: Kind) => (kind === "problem" ? FEEDBACK_STATUS : SUGGESTION_STATUS);

export const TABS = { new: ["new"], active: ["in_progress"], done: ["fixed", "wont_fix"] } as const satisfies Record<string, readonly FeedbackStatus[]>;
export type Tab = keyof typeof TABS;

export const reportNo = (id: number) => `F-${id}`;

// The screen a report came from, in the words of the menu ("/teams?open=..." is Subprojects).
const PAGES: [string, string][] = [
  ["/overview", "Overview"], ["/work", "My work"], ["/teams", "Subprojects"], ["/projects", "Projects"], ["/close", "Projects"],
  ["/groups", "Groups"], ["/admin", "People & teams"], ["/log", "Activity log"], ["/feedback", "Feedback"],
];
export const pageLabel = (page: string | null) => {
  const path = (page ?? "").split("?")[0];
  return PAGES.find(([p]) => path === p || path.startsWith(p + "/"))?.[1] ?? "Unknown page";
};
// For the fix file: without the part after "?", which can hold what someone typed in a search (a client's name).
export const pagePath = (page: string | null) => (page ?? "").split("?")[0];
// The one project a page is about: its own page, or the project opened in a list.
export const projectIdIn = (page: string): string | null =>
  page.match(/^\/projects\/([0-9a-f-]{36})(?:[/?]|$)/i)?.[1] ?? page.match(/[?&]open=([0-9a-f-]{36})(?:&|$)/i)?.[1] ?? null;
