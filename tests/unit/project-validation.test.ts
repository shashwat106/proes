import { test } from "node:test";
import assert from "node:assert/strict";
import { checkNewProject, parseFee } from "@/features/projects/project.validation";

test("parseFee accepts rupee amounts as people type them", () => {
  assert.deepEqual(parseFee("50000"), { fee: 50000 });
  assert.deepEqual(parseFee("1,25,000"), { fee: 125000 });
  assert.deepEqual(parseFee("₹ 1,25,000.50"), { fee: 125000.5 });
  assert.deepEqual(parseFee("Rs. 2000"), { fee: 2000 });
  assert.deepEqual(parseFee(""), { fee: null });
  assert.deepEqual(parseFee("   "), { fee: null });
});

test("parseFee refuses anything it would have to guess", () => {
  for (const bad of ["-50000", "50k", "1.2.3", "12.345", "abc", "5e4"]) {
    assert.ok("error" in parseFee(bad), bad);
  }
});

test("checkNewProject asks for what is missing", () => {
  const ok = { name: "Tax audit", group: "g", team: "t", close: "2027-03-31", renewal: "", feeStatus: "Final", fee: "" };
  assert.equal(checkNewProject(ok), null);
  assert.equal(checkNewProject({ ...ok, name: "  " }), "Add a project name.");
  assert.equal(checkNewProject({ ...ok, group: "" }), "Pick a client group.");
  assert.equal(checkNewProject({ ...ok, team: "" }), "Pick a team.");
  assert.equal(checkNewProject({ ...ok, close: "" }), "Add a close date.");
  assert.match(checkNewProject({ ...ok, fee: "50k" }) ?? "", /Fee must be a number/);
});

test("parseFee refuses commas in the wrong places and too many decimals", () => {
  assert.ok("error" in parseFee("1,2,3"));
  assert.ok("error" in parseFee("12,34"));
  assert.ok("error" in parseFee("1.234"));
  assert.ok("error" in parseFee("1,25,000.505"));
  assert.ok("error" in parseFee(",500"));
  assert.deepEqual(parseFee("125,000"), { fee: 125000 });
  assert.deepEqual(parseFee("12,50,00,000"), { fee: 125000000 });
  assert.deepEqual(parseFee("1,000"), { fee: 1000 });
  assert.deepEqual(parseFee("Rs. 2,500.5"), { fee: 2500.5 });
});
