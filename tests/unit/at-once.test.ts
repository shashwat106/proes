import { test } from "node:test";
import assert from "node:assert/strict";
import { atOnce } from "@/lib/utils/at-once";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("six files go at the same time, and the results keep the files' order", async () => {
  let running = 0, most = 0;
  const out = await atOnce([1, 2, 3, 4, 5, 6], 6, async (n) => {
    most = Math.max(most, ++running);
    await wait(30 - n * 4);
    running--;
    return n * 10;
  });
  assert.deepEqual(out, [10, 20, 30, 40, 50, 60]);
  assert.equal(most, 6);
});

test("never more than the limit at once, and every file is sent once", async () => {
  let running = 0, most = 0;
  const seen: number[] = [];
  await atOnce(Array.from({ length: 20 }, (_, i) => i), 6, async (n) => {
    most = Math.max(most, ++running);
    seen.push(n);
    await wait(2);
    running--;
  });
  assert.equal(most, 6);
  assert.deepEqual(seen.sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i));
});

test("an error comes out only after the running ones have ended", async () => {
  let ended = 0;
  await assert.rejects(atOnce([1, 2, 3], 3, async (n) => {
    if (n === 1) throw new Error("no connection");
    await wait(10);
    ended++;
  }), /no connection/);
  assert.equal(ended, 2);
});

test("nothing to do", async () => assert.deepEqual(await atOnce([], 6, async () => 1), []));
