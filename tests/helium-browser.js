import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { profileExample } from "../src/billing/pricing.js";
const url = process.env.URL_TEST || "http://127.0.0.1:5173/";
const b = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  args: ["--no-sandbox"],
});
const errors = [];
async function run(width, height) {
  const mobile = width < 900;
  const p = await b.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
  });
  p.on("pageerror", (e) => {
    errors.push(e);
    console.log(width, e.stack.slice(0, 380));
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.log(width, m.text().slice(0, 220));
  });
  p.setDefaultTimeout(6000);
  const snap = async (n) => {
    if (process.env.SHOTS) {
      await p.waitForTimeout(200);
      await p.screenshot({
        path: process.env.SHOTS + "/" + width + n + ".png",
      });
    }
  };
  const click = (s) => (mobile ? p.tap(s) : p.click(s));
  const price = () => click("#mBtnPricing:visible,#btnPricing:visible");
  const tab = (name) => p.getByRole("tab", { name }).click();
  const btn = (name) => p.getByRole("button", { name, exact: true }).click();
  try {
    const data = p.waitForResponse((r) => r.url().includes("models.json"), {
      timeout: 28000,
    });
    await p.goto(url, { waitUntil: "domcontentloaded" });
    const d = await (await data).json();
    await p.waitForSelector(".chart-svg");
    console.log(width, d.models.length, await p.innerText("#scopeReadout"));
    await snap("home");
    await click("#btnRank");
    assert.equal(await p.locator(".rk-row").count(), d.models.length);
    await click("#rkClose");
    if (mobile) await click("#btnCmpToggle");
    else if (await p.locator("#desktopMatrix.collapsed").count())
      await click("#dmToggle");
    for (const slug of ["claude-opus-5-6", "gpt-6-3-astra", "gemini-4-neon"])
      await click("[data-" + (mobile ? "cc" : "") + 'slug="' + slug + '"]');
    if (mobile) await click("#ccClose");
    await snap("compare");
    assert.equal(await p.locator(".cmp-card").count(), 3);
    const area = await p.evaluate(() => [
      document.querySelector("#compareStrip").getBoundingClientRect().top,
      document.querySelector("#plotClip rect").getBoundingClientRect().height,
      document.querySelector("#plotClip rect").getAttribute("height"),
      document.querySelector("#compareStrip").scrollWidth,
      document.querySelector("#compareStrip").clientWidth,
    ]);
    assert.ok(Number(area[2]) > 100);
    assert.ok(area[0] > Number(area[2]));
    console.log(width, area);
    if (width > 2000 || width === 320) return;
    await p.locator(".cmp-card select").first().selectOption({ label: "L" });
    await p.locator(".cmp-card select").nth(1).selectOption({ label: "L" });
    assert.match(await p.locator(".cmp-card").first().innerText(), /58.7/);
    await p.fill("#searchInput", "Neon");
    await click("#btnRank");
    assert.equal(await p.locator(".rk-row").count(), 4);
    await click("#rkClose");
    await p.fill("#searchInput", "");
    await price();
    await p.waitForSelector(".pricing-content");
    await snap("pricing");
    await tab("粘贴 JSON");
    const ta = p.locator(".pricing-content textarea").first();
    await ta.fill(JSON.stringify(profileExample));
    const preview = () =>
      p.getByRole("button", { name: /解析并预览差异/ }).click();
    await preview();
    await p.waitForSelector(".preview-card");
    await snap("preview");
    await ta.fill('{"version":1,"version":2}');
    assert.equal(await p.locator(".preview-card").count(), 0);
    await preview();
    await p.waitForSelector(".profile-error-box");
    await ta.fill(JSON.stringify(profileExample));
    await preview();
    await btn("确认应用整份方案");
    await snap("applied");
    assert.match(await p.innerText("#scopeReadout"), /20\//);
    console.log(width, "after import", await p.innerText("#scopeReadout"));
    await price();
    await p.getByLabel("未配套餐策略").selectOption("hide");
    assert.match(await p.innerText("#scopeReadout"), /5\//);
    console.log(width, "hide", await p.innerText("#scopeReadout"));
    await p.getByLabel("横轴", { exact: true }).first().selectOption("tokens");
    await p
      .getByLabel("Token 口径", { exact: true })
      .first()
      .selectOption("output");
    await click("#prClose");
    assert.match(await p.innerText("#canvasHost"), /输出/);
    await snap("tokens");
    await price();
    await tab("手动编辑");
    await snap("form");
    await tab("导入文件");
    await p
      .locator("input[type=file]")
      .setInputFiles({
        name: "test.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify({ ...profileExample, plans: [], unmatched: "hide" }),
        ),
      });
    await btn("确认应用整份方案");
    await p.waitForSelector("#empty");
    await click("#empty button");
    await p.waitForSelector("#empty", { state: "hidden" });
    await p.reload();
    await p.waitForSelector(".chart-svg");
    assert.ok(
      await p.evaluate(
        () =>
          JSON.parse(localStorage.getItem("betteraa.profile.v1")).pricing ===
          "api",
      ),
    );
  } catch (e) {
    console.log("FAIL", width, e.message.slice(0, 450));
    errors.push(e);
    await snap("fail");
  } finally {
    await p.close();
  }
}
for (const pair of (
  process.env.WIDTHS || "1440x900,390x844,844x390,1000x850,3840x2160,320x650"
).split(","))
  await run(...pair.split("x").map(Number));
await b.close();
if (errors.length) process.exitCode = 1;
