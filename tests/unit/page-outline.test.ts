import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { outlineFor } from "@/components/layout/page-outline";

// Every page folder in the app, with an id in place of [id].
const pages = readdirSync("src/app/(app)", { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith("page.tsx")).map((f) => "/" + f.split(/[\\/]/).slice(0, -1).join("/").replace("[id]", "44444444-0000-0000-0000-000000020015"));

test("every page has an outline to show while it loads", () => {
  assert.ok(pages.length > 10, join(...pages));
  for (const p of pages) if (p !== "/") assert.ok(outlineFor(p), `${p} needs a line in page-outline.ts`);
});

test("Create project and Import are not taken for a project's own page", () => {
  assert.equal(outlineFor("/projects/new"), "form");
  assert.equal(outlineFor("/projects/import"), "import");
  assert.equal(outlineFor("/projects/44444444-0000-0000-0000-000000020015"), "project");
  assert.equal(outlineFor("/groups/44444444-0000-0000-0000-000000020015"), "group");
});

test("an address outside the app's pages has none", () => {
  for (const p of ["/", "/login", "/auth/callback", "/teamsters"]) assert.equal(outlineFor(p), null, p);
});
