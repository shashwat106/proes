import { test } from "node:test";
import assert from "node:assert/strict";
import { checkEditProject, checkNewProject, parseFee, parseMoney } from "@/features/projects/project.validation";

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
  const ok = { name: "Tax audit", group: "g", team: "t", close: "2027-03-31", renewal: "", currency: "INR" as const, feeStatus: "Final", fee: "50000" };
  assert.equal(checkNewProject(ok), null);
  assert.equal(checkNewProject({ ...ok, name: "  " }), "Add a project name.");
  assert.equal(checkNewProject({ ...ok, group: "" }), "Pick a client group.");
  assert.equal(checkNewProject({ ...ok, team: "" }), "Pick a team.");
  assert.equal(checkNewProject({ ...ok, close: "" }), "Add a close date.");
  assert.match(checkNewProject({ ...ok, fee: "50k" }) ?? "", /Fee must be an amount/);
  assert.equal(checkNewProject({ ...ok, fee: "" }), "Add the fee.");
  assert.equal(checkNewProject({ ...ok, fee: "   " }), "Add the fee.");
});

test("checkEditProject needs a name, group, team, close date and fee, and renewal on or after close", () => {
  const ok = { name: "Tax audit", group: "g", team: "t", close: "2027-03-31", renewal: "", currency: "INR" as const, feeStatus: "Final", fee: "1,25,000" };
  assert.equal(checkEditProject(ok), null);
  assert.equal(checkEditProject({ ...ok, name: " " }), "Add a project name.");
  assert.equal(checkEditProject({ ...ok, group: "" }), "Pick a client group.");
  assert.equal(checkEditProject({ ...ok, team: "" }), "Pick a team.");
  assert.equal(checkEditProject({ ...ok, close: "" }), "Add a close date.");
  assert.equal(checkEditProject({ ...ok, renewal: "2027-01-01" }), "The renewal date cannot be before the close date.");
  assert.equal(checkEditProject({ ...ok, renewal: "2027-03-31" }), null);
  assert.equal(checkEditProject({ ...ok, fee: "" }), "Add the fee.");
  assert.match(checkEditProject({ ...ok, fee: "-5" }) ?? "", /Fee must be an amount/);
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

test("parseFee refuses stray symbols, spaces and amounts too big to store (review 2026-12-17)", () => {
  for (const bad of ["12₹34", "50.1,2", "1 2", "₹", "Rs", "1000000000000", "-500", "50k", "₹₹500", "500₹", "1,25,000.", ".5"]) {
    assert.ok("error" in parseFee(bad), `should refuse ${JSON.stringify(bad)}`);
  }
  assert.deepEqual(parseFee("1,25,000.25"), { fee: 125000.25 });
  assert.deepEqual(parseFee("₹ 50000"), { fee: 50000 });
  assert.deepEqual(parseFee("₹50,000"), { fee: 50000 });
  assert.deepEqual(parseFee("rs 500"), { fee: 500 });
  assert.deepEqual(parseFee("  75000  "), { fee: 75000 });
  assert.deepEqual(parseFee("999999999999.99"), { fee: 999999999999.99 });
  assert.deepEqual(parseFee("9,99,99,99,99,999.99"), { fee: 999999999999.99 });
  assert.deepEqual(parseFee(""), { fee: null });
});

test("a saved fee shown with Indian commas in Edit project reads back as the same amount", () => {
  for (const n of [0, 500, 120000, 125000.5, 999999999999.99]) {
    assert.deepEqual(parseFee(n.toLocaleString("en-IN", { maximumFractionDigits: 2 })), { fee: n });
  }
});

test("a fee in a file is in rupees unless it says dollars", () => {
  for (const t of ["750 USD", "USD 750", "usd750", "$750", "US$ 750", "750 $"]) assert.deepEqual(parseMoney(t), { fee: 750, currency: "USD" }, t);
  assert.deepEqual(parseMoney("1,250.50 usd"), { fee: 1250.5, currency: "USD" });
  assert.deepEqual(parseMoney("1,25,000"), { fee: 125000, currency: "INR" });
  assert.deepEqual(parseMoney("Rs. 750"), { fee: 750, currency: "INR" });
  assert.deepEqual(parseMoney(""), { fee: null, currency: "INR" });
  for (const t of ["USD", "$", "750 EUR", "USD 750 USD", "Rs 750 USD", "-750 USD"]) assert.ok("error" in parseMoney(t), t);
});
