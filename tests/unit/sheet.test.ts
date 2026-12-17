import { test } from "node:test";
import assert from "node:assert/strict";
import { isHeaderRow, parseCsv, subprojectRoom, toIso } from "@/lib/utils/sheet";

test("toIso reads the firm's date formats and Excel dates", () => {
  assert.equal(toIso("31-03-2027"), "2027-03-31");
  assert.equal(toIso("1/4/2027"), "2027-04-01");
  assert.equal(toIso("05.06.2027"), "2027-06-05");
  assert.equal(toIso(new Date(Date.UTC(2027, 2, 31))), "2027-03-31");
});

test("toIso refuses dates that don't exist and other text", () => {
  for (const bad of ["31-02-2027", "2027-03-31", "Close date", "", null, undefined, 45000]) assert.equal(toIso(bad), "", String(bad));
});

test("parseCsv handles quotes, commas inside quotes and Windows line ends", () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\n'), [["a", "b"], ["x, y", 'say "hi"']]);
  assert.deepEqual(parseCsv("one"), [["one"]]);
  assert.deepEqual(parseCsv(""), []);
});

test("isHeaderRow knows the templates' column names", () => {
  assert.equal(isHeaderRow(["Group", "Project name", "Team", "Close date (DD-MM-YYYY)", "Renewal date", "Fee status", "Fee (INR)"]), true);
  assert.equal(isHeaderRow(["Project code", "Subproject name", "Due date (DD-MM-YYYY)"]), true);
  assert.equal(isHeaderRow(["Subproject name", "Due date"]), true);
  assert.equal(isHeaderRow(["name", "due"]), true);
});

test("isHeaderRow never swallows a data row, even a broken one", () => {
  // A first row with a bad date must reach the preview with its problem, not vanish as a heading.
  assert.equal(isHeaderRow(["GSTR-1 July", "31/02/2027x"]), false);
  assert.equal(isHeaderRow(["Mehta Group", "Audit FY27", "Team A", "not a date"]), false);
  assert.equal(isHeaderRow(["20019", "GSTR-3B", ""]), false);
  assert.equal(isHeaderRow(["Project status review", "11-08-2027"]), false);
  assert.equal(isHeaderRow(["TDS return", new Date(2027, 6, 31)]), false);
  assert.equal(isHeaderRow(["", ""]), false);
});

test("subprojectRoom counts the numbers left up to 999", () => {
  assert.equal(subprojectRoom(null), 899);
  assert.equal(subprojectRoom(101), 898);
  assert.equal(subprojectRoom(998), 1);
  assert.equal(subprojectRoom(999), 0);
});
