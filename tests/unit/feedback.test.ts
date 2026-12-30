import { test } from "node:test";
import assert from "node:assert/strict";
import { pageLabel, pagePath, projectIdIn, type Report } from "@/features/feedback/feedback.model";
import { feedbackFile } from "@/features/feedback/feedback-file";

const ID = "44444444-0000-0000-0000-000000020015";

test("the page is named as the menu names it", () => {
  assert.equal(pageLabel("/teams?open=" + ID), "Subprojects");
  assert.equal(pageLabel("/projects/" + ID), "Projects");
  assert.equal(pageLabel("/teamsters"), "Unknown page");
  assert.equal(pageLabel(null), "Unknown page");
});

test("the project comes from its own page or the one opened in a list", () => {
  assert.equal(projectIdIn(`/projects/${ID}`), ID);
  assert.equal(projectIdIn(`/teams?t=x&open=${ID}`), ID);
  assert.equal(projectIdIn("/projects/new"), null);
  assert.equal(projectIdIn("/teams"), null);
});

test("the fix file holds only what a developer checked", () => {
  const r: Report = {
    id: 7, created_at: "2026-12-30T10:00:00Z", kind: "problem", body: "Kaveri Foods fee is wrong", impact: "stuck", page: "/projects?q=Kaveri+Foods", project: "20015",
    device: null, screen: "1366 × 680", error_ref: null, status: "new", reply: "Spoke to Asha", ready: true, dev_text: "Fee is <b>wrong</b>", person: { full_name: "Asha Verma" },
    files: [{ id: "a", storage_path: "p/a.png", cleared: true }, { id: "b", storage_path: "p/b.png", cleared: false }],
  };
  const html = feedbackFile([r], { a: "data:image/png;base64,AAAA", b: "data:image/png;base64,BBBB" }, "2026-12-30");
  assert.ok(html.includes("Fee is &#60;b&#62;wrong&#60;/b&#62;"));
  assert.ok(html.includes("AAAA"));
  for (const secret of ["Kaveri", "Asha", "BBBB", "<b>"]) assert.ok(!html.includes(secret), secret);
  assert.equal(pagePath(r.page), "/projects");
});
