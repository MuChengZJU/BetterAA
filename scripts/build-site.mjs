import { build } from "vite";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { extname } from "node:path";
import assert from "node:assert/strict";
await build({ build: { outDir: "build", assetsInlineLimit: 512000 } });
const types = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".html": "text/html; charset=utf-8",
};
const resources = {};
for (const f of [
  "index.html",
  "lens.svg",
  ...readdirSync("build/assets").map((x) => "assets/" + x),
]) {
  assert(types[extname(f)]);
  resources["/" + f] = {
    type: types[extname(f)],
    content: readFileSync("build/" + f, "utf8"),
  };
}
for (const dir of ["dist/server", "dist/.openai"])
  mkdirSync(dir, { recursive: true });
const manifest = ".openai/hosting.json";
const output = "dist/.openai/hosting.json";
if (existsSync(manifest)) {
  writeFileSync(output, readFileSync(manifest));
} else {
  // Never reuse a previous deployment identity in an unconfigured checkout.
  const { rmSync } = await import("node:fs");
  rmSync(output, { force: true });
  console.log("Built without a Sites project ID. See .openai/hosting.example.json for deployment.");
}
const source = readFileSync("worker/index.js", "utf8")
  .replaceAll("export function ", "function ")
  .replaceAll("export async function ", "async function ");
const seed = JSON.parse(readFileSync("public/models.json", "utf8"));
writeFileSync(
  "dist/server/index.js",
  source +
    "\nconst seedData=" +
    JSON.stringify(seed) +
    ";\nconst resources=" +
    JSON.stringify(resources) +
    ";\n",
);
const handler = (await import("../dist/server/index.js")).default;
const result = await handler.fetch(new Request("https://example.test/"), {});
assert((await result.text()).includes("AA Lens"));
