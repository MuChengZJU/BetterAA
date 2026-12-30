import test from "node:test";
import assert from "node:assert/strict";
import { analyze, frontier, initial, configure, select } from "../src/core.js";
import { readFileSync } from "node:fs";
const { models } = JSON.parse(readFileSync("public/models.json"));
const sample = [
  [1, 8, 7],
  [2, 7, 5],
  [3, 9, 8],
  [1, 8, 7],
  [4, 9, 9],
].map(([cost, score, time], id) => ({ cost, score, time, id }));
test("nondominated points preserve exact ties and respect reversed axes", () => {
  assert.deepEqual(
    frontier(sample, "cost", "score").map((m) => m.id),
    [0, 3, 2],
  );
  assert.deepEqual(
    frontier(sample, "score", "cost").map((m) => m.id),
    [0, 3, 2],
  );
  assert.deepEqual(
    frontier(sample, "cost", "time").map((m) => m.id),
    [0, 3, 1],
  );
  assert.deepEqual(
    frontier(sample, "time", "score").map((m) => m.id),
    [1, 0, 3, 2],
  );
});
test("null and zero stay separate", () => {
  const items = [0, null, 1].map((cost, id) => ({ cost, score: id + 1, id }));
  assert.equal(analyze(items, initial).points.length, 1);
  assert.equal(analyze(items, { ...initial, log: false }).points.length, 2);
  assert.equal(analyze(items, initial).ranked.length, 3);
  assert.equal(analyze(items, { ...initial, x: "time" }).points.length, 0);
  assert.equal(select(items, { ...initial, maxCost: 0 }).length, 1);
});
test("config round trip, local examples and invalid config", () => {
  assert.deepEqual(configure(JSON.stringify(initial), models), initial);
  const high = configure("GPT 和 Claude，High", models);
  assert.deepEqual(high.efforts, ["high"]);
  assert.equal(high.families.length, 2);
  const budget = configure("费用不超过 $1，得分至少 40", models);
  assert.equal(budget.minScore, "40");
  assert.equal(budget.maxCost, "1");
  const timed = configure("Gemini 耗时 10 分钟以内", models);
  assert.equal(timed.x, "time");
  assert.ok(
    select(models, timed).every((m) => m.time <= 600 && m.family === "Gemini"),
  );
  for (const v of [
    { x: "score" },
    { families: [1] },
    { log: 2 },
    { line: "bogus" },
    { maxTime: -1 },
    { minScore: "NaN" },
  ])
    assert.throws(() => configure(JSON.stringify(v), models));
});
test("snapshot and filter combinations", () => {
  assert.ok(models.every((m) => Number.isFinite(m.score)));
  assert.equal(new Set(models.map((m) => m.id)).size, models.length);
  for (const x of ["time", "cost", "score"])
    for (const y of ["time", "cost", "score"]) {
      if (x === y) continue;
      const out = analyze(models, { ...initial, x, y, only: true });
      assert.ok(out.edge.length > 0);
      assert.equal(out.edge.length, out.ranked.length);
    }
});
