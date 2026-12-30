import { test } from "node:test";
import assert from "node:assert/strict";
import { firstName, initials, byCode, byDue, countProgress, fullDate, daysBetween, firmDate, fdy, groupNo, inr, isArchived, isOpenStatus, projectState, whenDue, isoInDays, todayIso, money, projectNo } from "@/lib/utils/labels";

test("firmDate uses India time, not the server's UTC clock", () => {
  // 20:00 UTC on 16 Dec is 01:30 on 17 Dec in India.
  assert.equal(firmDate("2026-12-16T20:00:00Z"), "2026-12-17");
  assert.equal(firmDate("2026-12-16T18:29:59Z"), "2026-12-16");
  assert.equal(firmDate("2026-12-16T18:30:00Z"), "2026-12-17");
});

test("daysBetween counts whole days, across months and years", () => {
  assert.equal(daysBetween("2026-12-30", "2027-01-02"), 3);
  assert.equal(daysBetween("2027-03-01", "2027-02-28"), -1);
});

test("isoInDays moves from today in firm time", () => {
  assert.equal(daysBetween(todayIso(), isoInDays(30)), 30);
});

test("isArchived: closed more than a year ago, by closing time or else close date", () => {
  const old = new Date(); old.setFullYear(old.getFullYear() - 1); old.setDate(old.getDate() - 2);
  const recent = new Date(); recent.setMonth(recent.getMonth() - 6);
  assert.equal(isArchived({ status: "closed", closed_at: old.toISOString() }), true);
  assert.equal(isArchived({ status: "closed", closed_at: recent.toISOString() }), false);
  assert.equal(isArchived({ status: "active", closed_at: old.toISOString() }), false);
  assert.equal(isArchived({ status: "closed", closed_at: null, close_date: old.toISOString().slice(0, 10) }), true);
  assert.equal(isArchived({ status: "closed", closed_at: null, close_date: null }), false);
});

test("whenDue reads late, today and future dates", () => {
  assert.deepEqual(whenDue(isoInDays(-3), "in_progress"), { text: fullDate(isoInDays(-3)), tone: "late", note: "3 days late" });
  assert.deepEqual(whenDue(isoInDays(-1), "not_started"), { text: fullDate(isoInDays(-1)), tone: "late", note: "1 day late" });
  assert.deepEqual(whenDue(todayIso(), "in_progress"), { text: fullDate(todayIso()), tone: "today", note: "Today" });
  // Submitted or closed work is never "late".
  assert.equal(whenDue(isoInDays(-3), "submitted").tone, "");
  assert.equal(whenDue(isoInDays(-3), "closed").tone, "");
});

test("isOpenStatus is only not started and in progress", () => {
  assert.equal(isOpenStatus("not_started"), true);
  assert.equal(isOpenStatus("in_progress"), true);
  assert.equal(isOpenStatus("submitted"), false);
  assert.equal(isOpenStatus("closed"), false);
});

test("group numbers, money and missing values", () => {
  assert.equal(groupNo(5001), "G-001");
  assert.equal(groupNo(5123), "G-123");
  assert.equal(inr(125000), "₹ 1,25,000");
  assert.equal(inr(null), "–");
  assert.equal(fdy(null), "–");
});

test("projectState counts only live subprojects", () => {
  const subs = [{ status: "closed", approval: "approved" }, { status: "in_progress", approval: "approved" }, { status: "in_progress", approval: "rejected" }];
  assert.deepEqual(countProgress(subs), { live: 2, closed: 1 });
  const prog = countProgress(subs);
  assert.deepEqual(projectState({ status: "active", close_requested_at: null }, prog), { text: "1 of 2 closed", tone: "" });
  assert.equal(projectState({ status: "active", close_requested_at: null }, { live: 3, closed: 3 }).tone, "okc");
  assert.equal(projectState({ status: "active", close_requested_at: "x" }, prog).text, "Waiting to close");
  assert.equal(projectState({ status: "closed", close_requested_at: null }, prog).text, "Closed");
  assert.equal(projectState({ status: "active", close_requested_at: null }, countProgress([])).text, "No subprojects");
});

test("byCode sorts subproject codes by number, past 999", () => {
  assert.deepEqual(["20015-1000", "20015-1001", "20015-101", "20015-999"].sort(byCode), ["20015-101", "20015-999", "20015-1000", "20015-1001"]);
  assert.deepEqual(["20016-101", "20015-1000"].sort(byCode), ["20015-1000", "20016-101"]);
});

test("fullDate shows the weekday, then dd-mm-yy", () => {
  assert.equal(fullDate("2027-03-31"), "Wed 31-03-27");
  assert.equal(fullDate("2026-12-17"), "Thu 17-12-26");
  assert.equal(fullDate("2027-01-04"), "Mon 04-01-27");
  assert.equal(fullDate("2006-08-16"), "Wed 16-08-06");
});

test("byDue puts the earliest due date first, then the lower number", () => {
  const list = [{ due: "2027-02-01", code: "20015-102" }, { due: "2027-01-15", code: "20015-1000" }, { due: "2027-01-15", code: "20015-999" }];
  assert.deepEqual([...list].sort(byDue).map((s) => s.code), ["20015-999", "20015-1000", "20015-102"]);
});

test("the app's own group numbers show as G-001; the firm's client codes show as they are", () => {
  assert.equal(groupNo(5001), "G-001");
  assert.equal(groupNo(8999), "G-3999");
  assert.equal(groupNo(9020), "9020");
  assert.equal(groupNo(9435), "9435");
});

test("fees show their currency, and old project numbers keep their letters", () => {
  assert.equal(money(750, "USD"), "USD 750");
  assert.equal(money(125000, "USD"), "USD 125,000");
  assert.equal(money(125000, "INR"), "₹ 1,25,000");
  assert.equal(money(null, "USD"), money(null));
  assert.equal(projectNo({ code: 2592, code_suffix: "R" }), "2592R");
  assert.equal(projectNo({ code: 2694, code_suffix: " old" }), "2694 old");
  assert.equal(projectNo({ code: 4001, code_suffix: "" }), "4001");
});

test("firstName leaves out titles and keeps initials with the next word", () => {
  for (const [full, short] of [["Shashwat Bansal", "Shashwat"], ["S.K. Sharma", "S.K. Sharma"], ["AK Sharma", "AK Sharma"], ["CA Rohit Shah", "Rohit"],
    ["Dr. Asha Verma", "Asha"], ["Md Irfan Khan", "Md Irfan"], ["Asha R", "Asha"], ["आशा वर्मा", "आशा"], ["", ""]]) assert.equal(firstName(full), short);
});

test("initials leave out titles", () => {
  assert.equal(initials("CA Rohit Shah"), "RS");
  assert.equal(initials("S.K. Sharma"), "SS");
  assert.equal(initials("Asha"), "A");
});
