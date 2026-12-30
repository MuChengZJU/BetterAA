import test from "node:test";
import assert from "node:assert/strict";
import { current, readPage, day, collect } from "../worker/index.js";
const sample = { models: [{ name: "A" }], updated: "2026-01-02T05:00:00Z" };
function bucket() {
  const entries = new Map();
  return {
    async get(k) {
      return entries.get(k);
    },
    async put(k, str, opts) {
      const last = entries.get(k);
      if (
        opts.onlyIf &&
        (opts.onlyIf.etagMatches
          ? last?.etag !== opts.onlyIf.etagMatches
          : !!last)
      )
        return null;
      const result = {
        etag: Math.random().toString(),
        json: async () => JSON.parse(str),
      };
      entries.set(k, result);
      return result;
    },
  };
}
test("parse multi-chunk JSON without executing markup", () => {
  const html = [
    'Artificial Analysis Intelligence Index v5.1.1 "initialModels":[{"a":"',
    ']"}]',
  ]
    .map(
      (s) =>
        "<script>self.__next_f.push([1," + JSON.stringify(s) + "])</script>",
    )
    .join("");
  assert.equal(readPage(html).rows[0].a, "]");
  assert.throws(() => readPage("unexpected"));
});
test("daily refresh uses Shanghai calendar, serializes two devices, and preserves last good data", async () => {
  const b = bucket(),
    now = Date.parse("2026-01-02T15:59:59Z");
  let count = 0;
  const load = async () => {
    count++;
    return sample;
  };
  const run = (offset = 0, fn = load) => current(b, sample, fn, now + offset);
  await Promise.all([run(), run()]);
  assert.equal(count, 1);
  assert.equal((await run()).sync, "current");
  assert.equal(day(now + 1000), "2026-01-03");
  const failed = await run(1000, async () => {
    throw Error("source_format");
  });
  assert.equal(failed.sync, "stale");
  assert.deepEqual(failed.models, sample.models);
  assert.equal((await run(120000)).sync, "stale");
  assert.equal((await run(3601000)).sync, "updated");
  assert.equal(count, 2);
});
test("reject incomplete and incompatible boards", async () => {
  await assert.rejects(
    collect(sample, async () => ({ version: "1", rows: [] })),
    /incomplete_board/,
  );
  let v = 0;
  await assert.rejects(
    collect(sample, async () => ({ version: ++v, rows: [] })),
    /index_mismatch/,
  );
});
