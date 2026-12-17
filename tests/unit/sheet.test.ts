import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, toIso } from "@/lib/utils/sheet";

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
