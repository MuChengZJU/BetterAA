import { build } from "vite";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";

const project = process.env.BETTERAA_PROJECT || "betteraa";
if (!/^[a-z0-9][a-z0-9-]{0,56}[a-z0-9]$/.test(project))
  throw Error("Use a 2–58 character lowercase Pages project name");
const kvId = process.env.BETTERAA_KV_ID;
if (kvId && !/^[0-9a-f]{32}$/i.test(kvId))
  throw Error("Invalid BETTERAA_KV_ID");
const output = ".cloudflare/pages";
mkdirSync(".cloudflare", { recursive: true });
await build({ build: { outDir: output, emptyOutDir: true } });
copyFileSync("cloudflare/pages.js", output + "/_worker.js");
const json = (file, data) =>
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
json(output + "/_routes.json", {
  version: 1,
  include: ["/models.json"],
  exclude: [],
});
const bindings = {
  compatibility_date: "2025-09-01",
  kv_namespaces: [{ binding: "AA_DATA", id: kvId || "LOCAL_ONLY" }],
};
json(".cloudflare/wrangler.json", {
  name: project,
  pages_build_output_dir: "./pages",
  ...bindings,
});
json(".cloudflare/refresh.json", {
  name: project + "-daily",
  main: "../cloudflare/refresh.js",
  workers_dev: false,
  preview_urls: false,
  triggers: { crons: ["0 0,1,4 * * *"] },
  ...bindings,
});
if (!kvId) console.log("Local build only. Set BETTERAA_KV_ID to deploy.");
