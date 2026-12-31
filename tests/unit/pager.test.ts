import { test } from "node:test";
import assert from "node:assert/strict";
import { pageAsked, pageFrom } from "@/lib/utils/page-number";

test("pageFrom reads a page number from the address, never past the last page", () => {
  assert.equal(pageFrom(undefined, 4114, 100), 1);
  assert.equal(pageFrom("3", 4114, 100), 3);
  assert.equal(pageFrom("42", 4114, 100), 42);
  assert.equal(pageFrom("43", 4114, 100), 42);
  assert.equal(pageFrom("999999", 4114, 100), 42);
  assert.equal(pageFrom("1", 0, 100), 1);
  assert.equal(pageFrom("5", 0, 100), 1);
  for (const bad of ["0", "-2", "2.5", "abc", ""]) assert.equal(pageFrom(bad, 4114, 100), 1, bad);
});

test("pageAsked reads the page before the total is known, and agrees with pageFrom on every real page", () => {
  for (const raw of [undefined, "1", "3", "42", "0", "-2", "2.5", "abc", "", "1e99"]) assert.equal(pageAsked(raw) === pageFrom(raw, 4114, 100), raw !== "1e99", String(raw));
  assert.equal(pageAsked("43"), 43); // past the end: pageFrom says 42, so the page is read again
});
