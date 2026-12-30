import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("screens", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e);
});
page.on("console", (e) => {
  if (e.type() === "error") console.error(e.text());
});
page.setDefaultTimeout(4500);
await page.goto(process.env.URL || "http://localhost:3000");
await page.waitForSelector("#scatter");
for (const [width, height] of [
  [1440, 900],
  [390, 844],
  [3840, 2160],
  [320, 650],
  [1024, 768],
]) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(240);
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector(".chartTools").scrollWidth <=
          document.querySelector(".chartTools").clientWidth,
    ),
  );
  console.log(
    width,
    await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.querySelectorAll("#scatter image").length,
      document.querySelector(".chartTools").scrollWidth,
      document.querySelector(".chartTools").clientWidth,
    ]),
  );
  await page.screenshot({ path: "screens/" + width + ".png" });
}
const click = async (name) =>
  page.getByRole("button", { name, exact: true }).first().click();
const close = () => page.locator("dialog [title=关闭]").click();
const byTitle = (title) => page.getByTitle(title, { exact: true }).click();
const size = async (width, height) => {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(180);
};
await size(1440, 900);
const count = () => page.locator(".rows .row").count();
const all = await count();
await page.locator(".actions button").first().click();
await page.locator("dialog").getByText("GPT", { exact: true }).click();
await page.getByLabel("GPT-6.3 Astra", { exact: true }).check();
await page.locator("dialog").getByText("High", { exact: true }).click();
await page.locator("footer button.primary").click();
assert.equal(await count(), 1);
await page.locator(".rows .row").first().click();
await page.getByText("单任务输入 Token").waitFor();
await page.screenshot({ path: "screens/detail.png" });
await close();
await byTitle("保存视图");
await page.getByPlaceholder("视图名称").fill("GPT High");
await click("保存");
await byTitle("重置");
assert.equal(await count(), all);
await click("已存视图");
await click("GPT High");
assert.equal(await count(), 1);
await byTitle("重置");
await page.getByLabel("x 轴").selectOption("time");
await page.getByLabel("y 轴").selectOption("cost");
await byTitle("交换坐标轴");
assert.equal(await page.getByLabel("x 轴").inputValue(), "cost");
await page.locator(".switcher").click();
await byTitle("图表设置");
await click("点线");
await page.locator("dialog .toggleRow").first().click();
await close();
await byTitle("全屏查看");
await byTitle("放大图表");
await page.mouse.move(900, 490);
await page.mouse.down();
await page.mouse.move(730, 550, { steps: 6 });
await page.mouse.up();
await byTitle("还原图表");
await byTitle("退出全屏");
await click("AI 助手");
await click("费用不超过 $1，得分至少 40");
await click("应用配置");
assert.ok((await count()) > 0 && (await count()) < all);
await byTitle("重置");
await byTitle("导出");
for (const label of ["保存矢量图 SVG", "下载当前榜单 CSV"]) {
  const promise = page.waitForEvent("download");
  await click(label);
  const file = await promise;
  assert.equal(await file.failure(), null);
  await file.saveAs("screens/" + file.suggestedFilename());
}
await close();
await click("模型榜单");
await page.getByLabel("排名依据").selectOption("cost");
assert.equal(await page.locator(".row .sorted").first().innerText(), "$0.00");
await size(390, 844);
await page.screenshot({ path: "screens/board.png" });
await click("帕累托图");
await click("筛选");
await page.screenshot({ path: "screens/filter.png" });
await close();
await byTitle("切换主题");
await page.waitForTimeout(330);
await page.screenshot({ path: "screens/dark.png" });
await byTitle("切换主题");
await page.locator("#scatter image").first().click();
await page.locator("dialog").waitFor();
await close();
const standalone = new URL("/AA-Lens.html", page.url()).href;
await page.route("**/*", (route) =>
  route.request().url() === standalone ? route.continue() : route.abort(),
);
await page.goto(standalone);
await page.waitForSelector("#scatter");
assert.equal(await count(), all);
await click("AI 助手");
await page.locator("textarea").fill('{"families":["GPT"],"efforts":["high"]}');
await click("应用配置");
assert.ok((await count()) > 0 && (await count()) < all);
assert.deepEqual(errors, []);
await browser.close();
console.log("Browser checks passed");
