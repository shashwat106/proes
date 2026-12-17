import { test } from "node:test";
import assert from "node:assert/strict";
import { pageFrom } from "@/lib/utils/page-number";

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
