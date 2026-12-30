import { test } from "node:test";
import assert from "node:assert/strict";
import { subprojectTemplate, toSubprojectRows, type SubprojectTarget } from "@/features/imports/subproject-rows";
import { parseCsv } from "@/lib/utils/sheet";
import type { Person } from "@/types";

const riya: Person = { id: "r", full_name: "Riya Shah", role: "member" };
const arjun: Person = { id: "a", full_name: "Arjun  Mehta", role: "senior" };
const vikram: Person = { id: "v", full_name: "Vikram Nair", role: "partner" };
const a: SubprojectTarget = { code: 20015, name: "Tax", team: "Team A", people: [riya, arjun, vikram] };
const b: SubprojectTarget = { code: 20016, name: "Audit", team: "Team B", people: [{ id: "s", full_name: "Sana Khan", role: "member" }] };
const due = "11-08-2027";
const short = (rows: ReturnType<typeof toSubprojectRows>) => rows.map((r) => [r.name, r.due, r.doer?.id, r.reviewer?.id, r.problem]);

test("the doer and reviewer are found by name, whatever the capitals and spaces", () => {
  assert.deepEqual(short(toSubprojectRows([
    ["Subproject name", "Due date (DD-MM-YYYY)", "Doer", "Reviewer"],
    ["GSTR-1", due, " riya  shah ", "ARJUN MEHTA"],
    ["Partner does it", new Date(Date.UTC(2027, 7, 11)), "Vikram Nair", "Arjun Mehta"],
  ], a)), [["GSTR-1", "2027-08-11", "r", "a", undefined], ["Partner does it", "2027-08-11", "v", "a", undefined]]);
});

test("empty people are allowed, and so is the old two-column file", () => {
  assert.deepEqual(short(toSubprojectRows([["Old file", due], ["One", due, "", "Vikram Nair"], ["Two", due, "Riya Shah", null]], a)),
    [["Old file", "2027-08-11", undefined, undefined, undefined], ["One", "2027-08-11", undefined, "v", undefined], ["Two", "2027-08-11", "r", undefined, undefined]]);
});

test("a person who does not fit makes the row red, never a random pick", () => {
  const twins = { ...a, people: [...a.people, { id: "r2", full_name: "Riya Shah", role: "member" as const }] };
  const p = (row: unknown[], t = a) => toSubprojectRows([row], t)[0].problem ?? "ok";
  assert.equal(p(["x", due, "Sana Khan", ""]), "Sana Khan is not in Team A");
  assert.match(p(["x", due, "", "Riya Shah"]), /Riya Shah cannot be the reviewer/);
  assert.match(p(["x", due, "Arjun Mehta", "Arjun Mehta"]), /different people/);
  assert.match(p(["x", due, "Riya Shah", ""], twins), /more than one Riya Shah/);
  assert.equal(p(["", due, "Riya Shah", ""]), "No subproject name");
  assert.match(p(["x", "31-02-2027", "Riya Shah", ""]), /DD-MM-YYYY/);
});

test("several projects: each row's people come from its own project's team", () => {
  const rows = toSubprojectRows([
    ["Project code", "Subproject name", "Due date", "Doer", "Reviewer"],
    [20015, "One", due, "Riya Shah", "Arjun Mehta"], [20016, "Two", due, "Sana Khan", ""],
    [20016, "Three", due, "Riya Shah", ""], [99999, "Four", due, "Riya Shah", ""],
  ], null, [a, b]);
  assert.deepEqual(rows.map((r) => r.problem), [undefined, undefined, "Riya Shah is not in Team B", "No project with this code"]);
  assert.equal(rows[0].proj, a);
});

test("one project: a code column in front is ignored, but a numeric name is kept", () => {
  assert.deepEqual(short(toSubprojectRows([["20015", "GSTR-1", due, "Riya Shah", "Arjun Mehta"], ["2027", due, "Riya Shah", ""]], a)),
    [["GSTR-1", "2027-08-11", "r", "a", undefined], ["2027", "2027-08-11", "r", undefined, undefined]]);
});

test("the template reads back as a good row for the picked team", () => {
  const [head, ...rows] = parseCsv(subprojectTemplate(false, a.people));
  assert.deepEqual(head, ["Subproject name", "Due date (DD-MM-YYYY)", "Doer", "Reviewer"]);
  assert.equal(rows.length, 1);
  assert.equal(toSubprojectRows([head, ...rows], a)[0].problem, undefined);
  assert.equal(parseCsv(subprojectTemplate(true))[0][0], "Project code");
  // Left in the file by mistake, the example without a known team is never imported.
  assert.ok(toSubprojectRows(parseCsv(subprojectTemplate(false)), a)[0].problem);
});
