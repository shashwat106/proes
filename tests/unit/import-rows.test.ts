import { test } from "node:test";
import assert from "node:assert/strict";
import { toGroupRows } from "@/features/imports/group-rows";
import { toRows } from "@/features/imports/project-rows";
import { isHeaderRow } from "@/lib/utils/sheet";

const problems = (rows: { problem?: string }[]) => rows.map((r) => r.problem ?? "ok");

test("group import reads the template: heading skipped, empty code and empty status allowed", () => {
  const rows = toGroupRows([
    ["Group name", "Client category", "Group code", "Active or inactive"],
    ["ABC Group", "domestic company", 9701, "Active"],
    ["XYZ  Group", "Individual", null, "INACTIVE"],
    [null, null, null, null],
    ["No Status", "Start-up", "", ""],
  ], []);
  assert.deepEqual(rows.map((r) => [r.line, r.name, r.category, r.code, r.active, r.problem]), [
    [2, "ABC Group", "Domestic Company", "9701", true, undefined],
    [3, "XYZ Group", "Individual", "", false, undefined],
    [5, "No Status", "Start-up", "", true, undefined],
  ]);
});

test("group import never takes a real group for the heading row", () => {
  assert.equal(toGroupRows([["Active Group", "Individual", "", "Active"]], []).length, 1);
  assert.equal(toGroupRows([["ABC", "Wrong category", "9701", "Active"]], []).length, 1);
});

test("group import explains each bad row", () => {
  const p = problems(toGroupRows([
    ["Kaveri Foods", "Individual", "9702", ""],
    ["", "Individual", "9703", ""],
    ["No category", "", "", ""],
    ["Old", "LLP", "", ""],
    ["Low code", "Individual", "5001", ""],
    ["Text code", "Individual", "97O1", ""],
    ["Maybe", "Individual", "", "maybe"],
    ["Used code", "Individual", "9435", ""],
    ["Good", "Individual", "9704", "yes"],
    ["good", "Individual", "9705", ""],
    ["Same code", "Individual", "9704", ""],
    ["After a bad row", "Individual", "9705", ""],
  ], [{ code: 9702, name: "KAVERI foods" }, { code: 9435, name: "Amit" }]));
  assert.match(p[0], /Already a group with this name \(9702\)/);
  assert.equal(p[1], "No group name");
  assert.equal(p[2], "No client category");
  assert.match(p[3], /must be one of/);
  assert.match(p[4], /from 9000/);
  assert.match(p[5], /must be a number/);
  assert.equal(p[6], "Write Active or Inactive");
  assert.match(p[7], /9435 is already used by Amit/);
  assert.equal(p[8], "ok");
  assert.match(p[9], /higher up in the file/);
  assert.match(p[10], /9704 is already used by Good/);
  assert.equal(p[11], "ok", "a code is taken only by a row that goes in");
});

const groups = [{ id: "g1", code: 9435, name: "Amit" }, { id: "g2", code: 5001, name: "Kaveri" }];
const teams = [{ id: "t1", name: "Avengers" }];
const rest = ["Avengers", "31-03-2027", "", "", "1000"];

test("project import without numbers works as before", () => {
  const rows = toRows([["Project name", "Team", "Close date", "Renewal date", "Fee status", "Fee (INR)"], ["Audit", ...rest]], "g1", groups, teams, []);
  assert.deepEqual(rows.map((r) => [r.name, r.number, r.group?.id, r.fee, r.problem]), [["Audit", "", "g1", "1000", undefined]]);
  const many = toRows([["9435", "Audit", ...rest], ["G-001", "Audit", ...rest]], "", groups, teams, []);
  assert.deepEqual(many.map((r) => [r.group?.id, r.problem]), [["g1", undefined], ["g2", undefined]]);
});

test("project import takes the firm's number, or none when it is empty", () => {
  const head = ["Project number", "Project name", "Team", "Close date (DD-MM-YYYY)", "Renewal date", "Fee status", "Fee (INR)"];
  assert.equal(isHeaderRow(head), true);
  const rows = toRows([head, [3796, "Audit", ...rest], [null, "GST", ...rest]], "g1", groups, teams, [], true);
  assert.deepEqual(rows.map((r) => [r.number, r.name, r.problem]), [["3796", "Audit", undefined], ["", "GST", undefined]]);
  const many = toRows([["Amit", "3797", "Audit", ...rest]], "", groups, teams, [], true);
  assert.deepEqual(many.map((r) => [r.group?.id, r.number, r.name, r.problem]), [["g1", "3797", "Audit", undefined]]);
});

test("project import refuses a number that is used, repeated or not a number", () => {
  const used = [{ group: "g2", name: "Other", code: 3470 }];
  const p = problems(toRows([
    ["3470", "A", ...rest], ["3801", "B", ...rest], ["3801", "C", ...rest], ["2592R", "D", ...rest], ["0", "E", ...rest], ["03802", "F", ...rest],
  ], "g1", groups, teams, used, true));
  assert.deepEqual([p[0], p[1], p[2]], ["Project number 3470 is already used", "ok", "Project number 3801 is already used"]);
  for (const x of p.slice(3)) assert.match(x, /whole number/);
});

test("project import shows the name as it will be saved: first letter capital, no stray spaces", () => {
  const groups = [{ id: "g1", code: 9701, name: "Mehta" }];
  const teams = [{ id: "t1", name: "Team A" }];
  const rows = toRows([
    [" controllership  services for FY 2025-26", "Team A", "31-03-2027", "", "", "1000"],
    ["GST annual return", "Team A", "31-03-2027", "", "", "1000"],
  ], "g1", groups, teams, []);
  assert.deepEqual(rows.map((r) => r.name), ["Controllership services for FY 2025-26", "GST annual return"]);
});
