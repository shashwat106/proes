import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSendBack } from "@/features/subprojects/subproject.validation";
import { CLIENT_CATEGORIES, isCurrentCategory } from "@/config/statuses";
import { SEND_BACK_MIN_CHARS } from "@/config/business-rules";

test("a send-back reason needs at least 15 characters (P1-14)", () => {
  assert.equal(SEND_BACK_MIN_CHARS, 15);
  assert.match(checkSendBack("")!, /at least 15 characters/);
  assert.match(checkSendBack("AVG")!, /\(3 now\)/);
  assert.match(checkSendBack("Fix the ITC 12")!, /\(14 now\)/);
  assert.equal(checkSendBack("Fix the ITC 123"), null);
  assert.equal(checkSendBack("Please recheck the GSTR-1 figures"), null);
});

test("spaces round a send-back reason do not count, but letters in any script do", () => {
  assert.match(checkSendBack("        AVG        ")!, /\(3 now\)/);
  assert.equal(checkSendBack("  Fix the ITC 123  "), null);
  assert.equal(checkSendBack("कृपया आंकड़े दोबारा जांचें"), null);
});

test("client categories are the five from the review (P1-05A)", () => {
  assert.deepEqual(CLIENT_CATEGORIES, ["Multinational Corporation", "Start-up", "Domestic Company", "Individual", "Internal"]);
  for (const c of CLIENT_CATEGORIES) assert.equal(isCurrentCategory(c), true);
  for (const old of ["Not set", "Private limited company", "Public limited company", "LLP", ""]) assert.equal(isCurrentCategory(old), false);
});
