import { test } from "node:test";
import assert from "node:assert/strict";
import { allRows, inBatches, PAGE_SIZE } from "@/lib/database/paging";
import { isUuid } from "@/lib/validation/ids";
import { fail } from "@/lib/errors/result";

const fakeTable = (n: number) => {
  const rows = Array.from({ length: n }, (_, i) => ({ i }));
  const calls: [number, number][] = [];
  const page = (from: number, to: number) => { calls.push([from, to]); return Promise.resolve({ data: rows.slice(from, to + 1), error: null }); };
  return { page, calls };
};

test("allRows reads every page, past the 1000-row limit", async () => {
  const t = fakeTable(2 * PAGE_SIZE + 5);
  const out = await allRows<{ i: number }>(t.page);
  assert.equal(out.length, 2 * PAGE_SIZE + 5);
  assert.equal(out.at(-1)?.i, 2 * PAGE_SIZE + 4);
  assert.deepEqual(t.calls, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test("allRows stops after one request for a short list, and on an exact page boundary reads one more", async () => {
  assert.equal((await allRows(fakeTable(3).page)).length, 3);
  const exact = fakeTable(PAGE_SIZE);
  assert.equal((await allRows(exact.page)).length, PAGE_SIZE);
  assert.equal(exact.calls.length, 2);
});

test("allRows raises a failed read instead of returning a partial list", async () => {
  let n = 0;
  const page = () => Promise.resolve(n++ === 0
    ? { data: Array(PAGE_SIZE).fill({}), error: null }
    : { data: null, error: { message: "connection lost" } });
  await assert.rejects(allRows(page), /connection lost/);
});

test("inBatches splits ids into short groups", () => {
  assert.deepEqual(inBatches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(inBatches(Array(250).fill(0)).length, 3);
  assert.deepEqual(inBatches([]), []);
});

test("isUuid only accepts database ids", () => {
  assert.equal(isUuid("44444444-0000-0000-0000-000000020015"), true);
  for (const bad of ["undefined", "", "44444444-0000-0000-0000-00000002001", "1 or 1=1", "x".repeat(36)]) assert.equal(isUuid(bad), false, bad);
});

test("fail turns any error into a message", () => {
  assert.deepEqual(fail("No."), { ok: false, error: "No." });
  assert.deepEqual(fail({ message: "From the database." }), { ok: false, error: "From the database." });
  assert.deepEqual(fail(null), { ok: false, error: "Something went wrong." });
});
