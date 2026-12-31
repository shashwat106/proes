// Which outline a page shows while it loads (Skeletons.tsx), by its address; null for an address without one.
// A new page needs a line here.
export type Outline = "board" | "overview" | "teams" | "projects" | "groups" | "project" | "group" | "form" | "import" | "people" | "log" | "feedback" | "close";

const OUTLINES: [RegExp, Outline][] = [
  [/^\/work$/, "board"], [/^\/overview$/, "overview"], [/^\/teams$/, "teams"], [/^\/log$/, "log"],
  [/^\/admin$/, "people"], [/^\/feedback$/, "feedback"], [/^\/close$/, "close"],
  [/^\/projects$/, "projects"], [/^\/projects\/new$/, "form"], [/^\/projects\/import$/, "import"],
  [/^\/groups$/, "groups"], [/^\/projects\/[^/]+$/, "project"], [/^\/groups\/[^/]+$/, "group"],
];

export const outlineFor = (path: string): Outline | null => OUTLINES.find(([p]) => p.test(path))?.[1] ?? null;
