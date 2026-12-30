import assert from "node:assert/strict";
import test from "node:test";
import { refresh } from "../cloudflare/refresh.js";
import pages from "../cloudflare/pages.js";

function memoryStore() {
  const entries = new Map();
  return {
    get: async (key) => entries.get(key),
    put: async (key, val) => entries.set(key, JSON.parse(val)),
  };
}
const start = Date.parse("2026-12-30T00:00:01Z");
const sample = {
  updated: new Date(start).toISOString(),
  models: [{ id: "A" }],
};
test("scheduled fetch preserves latest on failure and skips successful retry slots", async () => {
  const store = memoryStore();
  let calls = 0;
  const load = async () => {
    calls++;
    return sample;
  };
  assert.equal(await refresh(store, start, load), "updated");
  assert.deepEqual(await store.get("history/2026-12-30"), sample);
  assert.equal(await refresh(store, start + 3600000, load), "current");
  assert.equal(calls, 1);
  await assert.rejects(
    refresh(store, start + 86400000, async () => {
      throw Error("source_format");
    }),
  );
  assert.deepEqual(await store.get("latest"), sample);
  const next = {
    ...sample,
    updated: new Date(start + 86400000 + 3600000).toISOString(),
  };
  assert.equal(
    await refresh(store, start + 86400000 + 3600000, async () => next),
    "updated",
  );
  assert.deepEqual(await store.get("latest"), next);
});
test("Pages endpoint is read only and falls back to the bundled snapshot", async () => {
  const url = "https://example.test/models.json";
  const env = {
    AA_DATA: memoryStore(),
    ASSETS: { fetch: async () => Response.json(sample) },
  };
  const get = () => pages.fetch(new Request(url), env);
  const res = await get();
  assert.equal(res.headers.get("X-BetterAA-Source"), "build");
  assert.equal((await res.json()).sync, "stale");
  assert.equal(
    (await pages.fetch(new Request(url, { method: "POST" }), env)).status,
    405,
  );
  assert.equal(await env.AA_DATA.get("latest"), undefined);
  await env.AA_DATA.put(
    "latest",
    JSON.stringify({ ...sample, updated: new Date().toISOString() }),
  );
  const fresh = await get();
  assert.equal(fresh.headers.get("X-BetterAA-Source"), "kv");
  assert.equal((await fresh.json()).sync, "current");
  assert.equal(
    (await pages.fetch(new Request(url, { method: "HEAD" }), env)).body,
    null,
  );
  env.AA_DATA.get = async () => {
    throw Error("not available");
  };
  assert.equal((await (await get()).json()).sync, "stale");
});

test("Worker uses manual redirects and rejects redirected AA pages", async (t) => {
  const store = memoryStore();
  const request = t.mock.method(globalThis, "fetch", async () =>
    Response.redirect("https://example.test/", 302),
  );
  await assert.rejects(refresh(store, start), /http_302/);
  assert.equal(request.mock.callCount(), 1);
  assert.equal(request.mock.calls[0].arguments[1].redirect, "manual");
  assert.equal(await store.get("latest"), undefined);
});
