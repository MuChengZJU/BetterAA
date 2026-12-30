import { chromium } from "playwright";
import { build as viteBuild } from "vite";
import assert from "node:assert/strict";
import http from "node:http";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { profileExample } from "../src/pricing.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const evidenceDir = path.join(root, "evidence", "screenshots");
mkdirSync(evidenceDir, { recursive: true });

const headlessShell = "/home/qcy/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell";
const executablePath = process.env.CHROME || (existsSync(headlessShell) ? headlessShell : undefined);

const snapshotRaw = readFileSync(path.join(root, "public", "models.json"), "utf8");
const snapshot = JSON.parse(snapshotRaw);
const snapshotB = JSON.stringify({ ...snapshot, updated: "2026-12-29T04:25:47+00:00", sync: "stale" });


const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};

function startServer(dir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      const file = path.join(dir, urlPath === "/" ? "index.html" : urlPath);
      if (!file.startsWith(dir) || !existsSync(file)) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("not found");
        return;
      }
      const ext = path.extname(file);
      const headers = { "Content-Type": MIME[ext] || "application/octet-stream" };
      if (urlPath === "/models.json") headers["X-BetterAA-Source"] = "kv";
      res.writeHead(200, headers);
      res.end(readFileSync(file));
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

const pointCount = (page) => page.locator(".scatter-point").count();
const labelCount = (page) => page.locator(".point-label").count();
const pointIds = (page) => page.locator(".scatter-point").evaluateAll((els) => els.map((e) => e.getAttribute("data-point-id")).sort());
const captionText = (page) => page.locator(".canvas-caption").innerText().catch(() => "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openDesktopPanel(page, label) {
  const btn = page.locator(".top-right-dock button", { hasText: label });
  await btn.first().click();
  await sleep(180);
}

async function axisLegendOverlapCheck(page) {
  return page.evaluate(() => {
    const cov = document.querySelector(".chart-legend")?.getBoundingClientRect();
    if (!cov) return [];
    const texts = [...document.querySelectorAll("#scatter text")].map((t) => ({ t, r: t.getBoundingClientRect() }));
    const maxBottom = Math.max(...texts.map((x) => x.r.bottom));
    const bottomTexts = texts.filter((x) => x.r.bottom >= maxBottom - 25 && x.r.width > 0);
    return bottomTexts.filter((x) => !(x.r.right <= cov.left || x.r.left >= cov.right || x.r.bottom <= cov.top || x.r.top >= cov.bottom)).map((b) => b.t.textContent);
  });
}
async function closeAllOpen(page) {
  if ((await page.locator(".float-panel").count()) > 0) {
    await page.keyboard.press("Escape");
    await sleep(180);
  }
}
async function closePanel(page) {
  const closeBtn = page.locator('.float-panel [aria-label="关闭面板"], .mobile-sheet [aria-label="关闭面板"]').last();
  if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();
  await sleep(160);
}

async function ensurePricingOpen(page) {
  if (!(await page.locator(".pricing-tabs").isVisible().catch(() => false))) {
    await closeAllOpen(page);
    await page.locator(".plan-axis-entry").click();
    await page.waitForSelector(".pricing-tabs", { timeout: 5000 });
    await sleep(150);
  }
}
async function openPricingTab(page, tabName) {
  await ensurePricingOpen(page);
  await page.locator('.pricing-tabs [role="tab"]', { hasText: tabName }).click();
  await sleep(120);
}

async function checkLabelOverlaps(page) {
  return page.evaluate(() => {
    const els = [...document.querySelectorAll(".point-label")];
    const boxes = els.map((el) => {
      const r = (el.querySelector("rect") || el).getBoundingClientRect();
      return { id: el.getAttribute("data-label-id"), l: r.left, t: r.top, r: r.right, b: r.bottom };
    });
    const overlaps = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
        const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
        if (ox > 1.5 && oy > 1.5) overlaps.push([a.id, b.id, Math.round(ox), Math.round(oy)]);
      }
    }
    return overlaps;
  });
}

const results = [];
function record(id, name, detail) {
  results.push({ id, name, detail });
  console.log(`PASS ${id} · ${name}${detail ? " — " + detail : ""}`);
}

const run = async () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "betteraa-e2e-"));
  const downloadsDir = mkdtempSync(path.join(os.tmpdir(), "betteraa-dl-"));
  await viteBuild({ root, build: { outDir: tmpDir, emptyOutDir: true }, logLevel: "warn" });
  const { server, port } = await startServer(tmpDir);
  const baseURL = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });

  const pageErrors = [];
  const unexpectedConsole = [];
  let allowNetAbort = false;
  const attachMonitors = (page, tag) => {
    page.on("pageerror", (e) => pageErrors.push(`${tag}: ${e.message}`));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      const t = msg.text();
      if (allowNetAbort && /ERR_FAILED|Failed to load resource|HTTP 502|net::/i.test(t)) return;
      unexpectedConsole.push(`${tag}: ${t}`);
    });
  };
  const contextOptions = { viewport: { width: 1440, height: 900 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] };
  const newContext = async (opts = {}) => {
    const ctx = await browser.newContext({ ...contextOptions, ...opts });
    return ctx;
  };
  const gotoReady = async (page, url = baseURL) => {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".scatter-point", { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await sleep(320);
  };
  const shot = async (page, name) => {
    await page.evaluate(() => document.fonts.ready);
    await sleep(200);
    await page.screenshot({ path: path.join(evidenceDir, name) });
  };

  try {
    // ================= Desktop 1440×900 =================
    const deskCtx = await newContext();
    const page = await deskCtx.newPage();
    attachMonitors(page, "desk");
    await gotoReady(page);

    // A1 default
    assert.equal(await pointCount(page), 102);
    assert.match(await captionText(page), /匹配 105 · 入图 102 · 前沿 18/);
    assert.ok((await labelCount(page)) > 0);
    assert.deepEqual(await checkLabelOverlaps(page), []);
    assert.deepEqual(await axisLegendOverlapCheck(page), [], "桌面图例不得遮挡 X 轴刻度");
    assert.match(await page.locator(".info, .source-pill, body").first().innerText(), /12-30|2026/);
    await shot(page, "01-default-desk.png");
    record("A1", "默认全量对数画布", "入图 102、前沿 18、标签 0 重叠");

    // Presets
    await page.locator(".preset-strip button", { hasText: "仅前沿" }).click();
    await sleep(250);
    assert.equal(await pointCount(page), 18);
    await shot(page, "03-frontier-desk.png");
    await page.locator(".preset-strip button", { hasText: "GPT 全档位" }).click();
    await sleep(250);
    assert.equal(await pointCount(page), 23);
    await shot(page, "04-gpt-desk.png");
    await page.locator(".preset-strip button", { hasText: "预算 ≤" }).click();
    await sleep(250);
    assert.equal(await pointCount(page), 6);
    await shot(page, "05-budget-desk.png");
    await page.locator(".preset-strip button", { hasText: "全量" }).first().click();
    await sleep(250);
    assert.equal(await pointCount(page), 102);
    record("A4", "视图预设切换", "仅前沿 18 / GPT 23 / 预算 6 / 全量 102");

    // A2 linear toggle
    await page.locator(".swap-inline").filter({ hasText: /费用对数|费用线性/ }).click();
    await sleep(280);
    assert.equal(await pointCount(page), 104);
    assert.match(await page.locator(".excluded-hint").innerText(), /1 条缺坐标未入图/);
    assert.equal(await page.locator(".excluded-hint button").count(), 0);
    await shot(page, "02-linear-desk.png");
    await page.locator(".swap-inline").filter({ hasText: /费用对数|费用线性/ }).click();
    await sleep(250);
    assert.equal(await pointCount(page), 102);
    assert.match(await page.locator(".excluded-hint").innerText(), /3 条未入图/);
    record("A2", "对数/线性切换与未入图找回", "线性 104 入图，对数 102 且有 3 条提示");

    // A5 rank list, sorting, labels off, detail
    await openDesktopPanel(page, "榜单");
    assert.equal(await page.locator(".rank-row").count(), 105);
    assert.equal(await page.locator(".rank-row.off-chart").count(), 3);
    assert.match(await page.locator(".rank-summary").innerText(), /共 105 条/);
    await page.locator(".sort-pills button").nth(1).click();
    await sleep(200);
    const firstRowId = await page.locator(".rank-row").first().getAttribute("data-rank-id");
    assert.ok(firstRowId);
    await shot(page, "09-rank-sheet-desk.png");
    await page.locator(".rank-row").nth(2).getByLabel("查看详情").click();
    await sleep(250);
    assert.ok((await page.locator(".float-panel").count()) >= 1);
    await page.keyboard.press("Escape");
    await sleep(150);
    for (const label of ["筛选", "详情", "数据分析", "快捷筛选", "轴与连线", "分享导出", "我的套餐"]) {
      await page.locator(`.top-right-dock button[title="打开${label}"]`).click();
      await sleep(180);
      assert.ok((await page.locator(".float-panel").count()) >= 1, `面板 ${label} 应正常渲染`);
      await page.keyboard.press("Escape");
      await sleep(150);
    }

    await page.keyboard.press("Escape");
    await sleep(200);
    await openDesktopPanel(page, "轴与连线");
    await page.locator(".segmented.three button", { hasText: "关闭" }).click();
    await sleep(220);
    assert.equal(await labelCount(page), 0);
    assert.equal(await pointCount(page), 102);
    await page.locator(".segmented.three button", { hasText: "智能" }).click();
    await sleep(200);
    // token metric switch
    await page.locator('.axis-select-row label select').first().selectOption("tokens");
    await sleep(220);
    assert.equal(await page.locator('select').filter({ has: page.locator('option[value="reasoning"]') }).count() > 0, true);
    await page.locator("label.field-row select").filter({ has: page.locator('option[value="reasoning"]') }).first().selectOption("reasoning");
    await sleep(220);
    assert.ok((await pointCount(page)) > 0);
    await page.locator('.axis-select-row label select').first().selectOption("cost");
    await sleep(200);
    await closePanel(page);
    record("A5", "榜单 105 条（3 条未入图可查）、排序、标签关闭与 Token 口径", "");

    // B5 non-private share roundtrip from non-plan view (maxTime & minScore encoded)
    await openDesktopPanel(page, "筛选");
    const maxTimeInput = page.locator('.float-panel input').filter({ has: undefined });
    // Use filter panel text label lookup via nearby label text
    const maxTimeField = page.locator("label", { hasText: /耗时上限/ }).locator("input").first();
    const minScoreField = page.locator("label", { hasText: /最低指数|智能指数/ }).locator("input").first();
    if (await maxTimeField.count()) await maxTimeField.fill("30");
    if (await minScoreField.count()) await minScoreField.fill("35");
    await sleep(220);
    const senderIds = await pointIds(page);
    await openDesktopPanel(page, "分享导出");
    const shareUrl = (await page.locator(".share-url-box").innerText()).trim();
    assert.ok(shareUrl.includes("#view="));
    const senderIdsWithMaxTime = await pointIds(page);
    await closePanel(page);

    const recvCtx = await newContext();
    const recvPage = await recvCtx.newPage();
    attachMonitors(recvPage, "recv-plain");
    await gotoReady(recvPage, shareUrl);
    assert.deepEqual(await pointIds(recvPage), senderIdsWithMaxTime);
    await closePanel(recvPage);
    await recvCtx.close();
    void senderIds;
    void maxTimeInput;
    record("A7/B5", "非私密分享链接（含 maxTime/minScore）跨上下文复现入图集合", "");

    // Downloads: CSV, SVG, view JSON
    await openDesktopPanel(page, "分享导出");
    const dlDir = downloadsDir;
    const grabDownload = async (cardName) => {
      const [dl] = await Promise.all([
        page.waitForEvent("download"),
        page.locator(".export-card", { hasText: cardName }).click(),
      ]);
      const p = path.join(dlDir, dl.suggestedFilename());
      await dl.saveAs(p);
      return readFileSync(p, "utf8");
    };
    const csvText = await grabDownload("榜单 CSV");
    assert.equal(csvText.charCodeAt(0), 0xfeff);
    assert.match(csvText, /当前费用 USD\/任务/);
    const svgText = await grabDownload("矢量 SVG");
    assert.match(svgText, /<svg/);
    const viewJson = JSON.parse(await grabDownload("导出视图 JSON"));
    assert.equal(viewJson.kind, "view");
    assert.ok(!("maxCost" in viewJson.config && viewJson.config.maxCost !== ""));
    await closePanel(page);
    record("A7", "CSV（BOM + 单位表头）、SVG、非私密视图 JSON 导出", "");

    // B1 official profile flow on desktop
    await closeAllOpen(page);
    await page.locator(".plan-axis-entry").click();
    await sleep(250);
    await openPricingTab(page, "粘贴 JSON");
    const storedBefore = await page.evaluate(() => localStorage.getItem("betteraa.profile.v1"));

    // Track external requests & models.json refresh during copy / preview / apply
    let externalCount = 0;
    const onReq = (req) => {
      if (!req.url().startsWith(baseURL) && !req.url().startsWith("data:") && !req.url().startsWith("blob:")) externalCount++;
    };
    page.on("request", onReq);
    await openPricingTab(page, "复制 AI 调研提示词");
    const promptText = await page.locator('textarea[aria-label="提示词预览"]').inputValue();
    assert.ok(!promptText.includes("{{用户目标}}"));
    await page.getByRole("button", { name: /复制 AI 调研提示词/ }).last().click();
    await sleep(200);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), promptText);

    await openPricingTab(page, "粘贴 JSON");
    await page.getByRole("button", { name: "填入官方示例" }).click();
    await page.getByRole("button", { name: /解析并预览差异/ }).click();
    await page.waitForSelector(".preview-anchor .preview-card, .preview-card", { timeout: 5000 });
    await sleep(250);
    assert.equal(await pointCount(page), 102, "预览不应改变当前画布");
    assert.equal(await page.evaluate(() => localStorage.getItem("betteraa.profile.v1")), storedBefore, "预览不应写入 localStorage");
    await shot(page, "06-pricing-preview-desk.png");
    await page.getByRole("button", { name: "确认应用整份方案" }).click();
    await sleep(350);
    assert.equal(externalCount, 0, "提示词复制/JSON预览/应用不得产生外部模型请求");
    assert.equal(await pointCount(page), 20);
    assert.match(await captionText(page), /入图 20 · 前沿 6/);
    const legendCov = await page.locator(".legend-coverage").innerText();
    assert.match(legendCov, /套餐命中 5/);
    assert.match(legendCov, /API 回退 15/);
    await closePanel(page);
    await shot(page, "07-personal-applied-desk.png");
    record("B1/B5", "官方 v1 导入预览→应用 + 提示词复制零网络零落盘", "命中 5、回退 15、入图 20、前沿 6");

    // B4 invalid JSON does not change view or storage
    await closeAllOpen(page);
    await page.locator(".plan-axis-entry").click();
    await sleep(200);
    await openPricingTab(page, "粘贴 JSON");
    const badProfile = JSON.parse(JSON.stringify(profileExample));
    badProfile.plans[0].monthlyPrice = -1;
    await page.locator('textarea[aria-label="粘贴配置 JSON"]').fill(JSON.stringify(badProfile));
    await page.getByRole("button", { name: /解析并预览差异/ }).click();
    await page.waitForSelector('[role="alert"]');
    assert.match(await page.locator('[role="alert"]').innerText(), /字段：/);
    assert.equal(await pointCount(page), 20);
    assert.equal(externalCount, 0);

    // B1 unmatched -> hide
    await page.getByLabel("未配套餐策略").selectOption("hide");
    await sleep(350);
    assert.equal(await pointCount(page), 5);
    assert.match(await captionText(page), /入图 5 · 前沿 4/);
    await closePanel(page);
    await shot(page, "08-unmatched-hide-desk.png");
    await openDesktopPanel(page, "榜单");
    assert.match(await page.locator(".rank-summary").innerText(), /共 5 条/);
    assert.equal(await page.locator(".rank-row .plan-badge").count(), 5);
    await openDesktopPanel(page, "分享导出");
    const csvHide = await grabDownload("榜单 CSV");
    assert.equal(csvHide.trim().split(/\r?\n/).length, 6);
    await closePanel(page);

    // Pure API pricing mode restores 20 matched -> frontier 10
    await ensurePricingOpen(page);
    await sleep(200);
    await page.locator(".pricing-mode-card .segmented button", { hasText: "API 原价" }).click();
    await sleep(350);
    assert.equal(await pointCount(page), 20);
    assert.match(await captionText(page), /前沿 10/);
    await closePanel(page);

    // All-hidden recovery (B6)
    const emptyPlanHide = {
      version: 1, currency: "USD", usdToCurrency: 1, pricing: "personal", unmatched: "hide", plans: [],
      view: { efforts: ["nonexistent-effort-impossible"], families: [] },
    };
    // Use plans:[] + all covered hidden via hide on non-personal? Use plans:[] + personal => all unmatched hidden; clear view via JSON view
    emptyPlanHide.view = {};
    await openPricingTab(page, "粘贴 JSON");
    await page.locator('textarea[aria-label="粘贴配置 JSON"]').fill(JSON.stringify({ version: 1, currency: "USD", usdToCurrency: 1, pricing: "personal", unmatched: "hide", plans: [] }));
    await page.getByRole("button", { name: /解析并预览差异/ }).click();
    await page.getByRole("button", { name: "确认应用整份方案" }).click();
    await sleep(350);
    assert.equal(await pointCount(page), 0);
    assert.ok(await page.getByRole("button", { name: "显示 API 模型" }).isVisible());
    await shot(page, "17-all-hidden-recovery-desk.png");
    await page.getByRole("button", { name: "显示 API 模型" }).click();
    await sleep(350);
    assert.equal(await pointCount(page), 20);
    assert.match(await page.locator(".legend-coverage").innerText(), /回退 20/);

    // Restore official profile in personal+api for detail & share test, then legacy B6
    await openPricingTab(page, "粘贴 JSON");
    await page.locator('textarea[aria-label="粘贴配置 JSON"]').fill(JSON.stringify(profileExample));
    await page.getByRole("button", { name: /解析并预览差异/ }).click();
    await page.getByRole("button", { name: "确认应用整份方案" }).click();
    await sleep(350);
    assert.equal(await pointCount(page), 20);

    // Legacy flat JSON import (B6) with plans preserved
    const legacyFlat = { x: "cost", y: "score", log: true, efforts: ["high", "xhigh"], families: ["GPT"] };
    await page.locator('textarea[aria-label="粘贴配置 JSON"]').fill(JSON.stringify(legacyFlat));
    await page.getByRole("button", { name: /解析并预览差异/ }).click();
    await page.getByRole("button", { name: "确认应用整份方案" }).click();
    await sleep(350);
    const plansKept = JSON.parse(await page.evaluate(() => localStorage.getItem("betteraa.profile.v1"))).plans;
    assert.equal(plansKept.length, profileExample.plans.length);
    const rankOpenCount = await pointCount(page);
    assert.ok(rankOpenCount > 0 && rankOpenCount <= 12, `旧版筛选后入图点数 ${rankOpenCount}`);

    // Reset to pure API default for remaining tests
    await page.evaluate(() => localStorage.removeItem("betteraa.profile.v1"));
    await page.goto(baseURL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".scatter-point");
    await sleep(350);

    // Detail breakdown for a plan-hit model in personal mode
    await closeAllOpen(page);
    await page.locator(".plan-axis-entry").click();
    await sleep(200);
    await openPricingTab(page, "粘贴 JSON");
    await page.locator('textarea[aria-label="粘贴配置 JSON"]').fill(JSON.stringify(profileExample));
    await page.getByRole("button", { name: /解析并预览差异/ }).click();
    await page.getByRole("button", { name: "确认应用整份方案" }).click();
    await sleep(300);
    await closePanel(page);
    await openDesktopPanel(page, "榜单");
    await page.locator(".rank-row").first().getByLabel("查看详情").click();
    await sleep(300);
    const detailPanel = page.locator(".float-panel").filter({ has: page.locator(".pricing-breakdown") }).last();
    if (await detailPanel.count()) {
      assert.match(await detailPanel.innerText(), /估值日期/);
      await shot(page, "10-detail-pricing-desk.png");
    }
    await closePanel(page);
    await closePanel(page);
    await closePanel(page);

    // Non-private share when usesPlan: receiver falls back to USD API temporarily and does not overwrite stored plan
    const receiverStoredPlan = { version: 1, currency: "USD", usdToCurrency: 1, pricing: "api", unmatched: "api", plans: [] };
    const planShareCtx = await newContext();
    await planShareCtx.addInitScript((p) => {
      if (!localStorage.getItem("betteraa.profile.v1")) localStorage.setItem("betteraa.profile.v1", JSON.stringify(p));
    }, profileExample);
    const psPage = await planShareCtx.newPage();
    attachMonitors(psPage, "plan-share-recv");
    await openDesktopPanel(page, "分享导出");
    const planShareUrl = (await page.locator(".share-url-box").innerText()).trim();
    await closePanel(page);
    await gotoReady(psPage, planShareUrl);
    assert.ok(await psPage.locator(".share-notice").isVisible());
    assert.match(await psPage.locator(".share-notice").innerText(), /API 原价|暂停/);
    const receiverProfileAfter = JSON.parse(await psPage.evaluate(() => localStorage.getItem("betteraa.profile.v1")));
    assert.equal(receiverProfileAfter.pricing, "personal", "临时降级不得覆盖接收方本地套餐");
    await shot(psPage, "16-share-notice-desk.png");
    await planShareCtx.close();
    record("B5", "依赖套餐的分享链接对非私密参数降级且不改接收方本地存储", receiverStoredPlan.currency);

    // Export v1 gate + download + roundtrip on fresh context
    await closeAllOpen(page);
    await page.locator(".plan-axis-entry").click();
    await sleep(200);
    await openPricingTab(page, "导出配置");
    const dlFullBtn = page.getByRole("button", { name: /下载完整 v1 配置/ });
    assert.equal(await dlFullBtn.isDisabled(), true);
    await page.locator('label', { hasText: "我已知晓文件包含个人价格" }).locator('input[type="checkbox"]').check();
    assert.equal(await dlFullBtn.isDisabled(), false);
    const [fullDl] = await Promise.all([page.waitForEvent("download"), dlFullBtn.click()]);
    const fullPath = path.join(downloadsDir, fullDl.suggestedFilename());
    await fullDl.saveAs(fullPath);
    const exportedFull = JSON.parse(readFileSync(fullPath, "utf8"));
    assert.equal(exportedFull.version, 1);
    assert.equal(exportedFull.plans.length, profileExample.plans.length);
    await closePanel(page);

    const rtCtx = await newContext();
    const rtPage = await rtCtx.newPage();
    attachMonitors(rtPage, "roundtrip");
    await gotoReady(rtPage);
    await rtPage.locator(".plan-axis-entry").click();
    await openPricingTab(rtPage, "粘贴 JSON");
    await rtPage.locator('textarea[aria-label="粘贴配置 JSON"]').fill(JSON.stringify(exportedFull));
    await rtPage.getByRole("button", { name: /解析并预览差异/ }).click();
    await rtPage.getByRole("button", { name: "确认应用整份方案" }).click();
    await sleep(350);
    assert.deepEqual(await pointIds(rtPage), await pointIds(page));
    await closePanel(rtPage);
    await rtCtx.close();
    record("B5", "完整 v1 导出勾选门控与跨上下文回读点数一致", "");

    // Form tab currency conversion guard
    await closeAllOpen(page);
    await page.locator(".plan-axis-entry").click();
    await openPricingTab(page, "手动编辑");
    await page.getByLabel("币种 currency").fill("USD"); // formBase already CNY from applied profile; change to USD triggers currency box
    await sleep(120);
    const convertBtn = page.getByRole("button", { name: "按新旧汇率自动折算" });
    if (await convertBtn.isVisible().catch(() => false)) {
      const priceBefore = await page.locator('.pricing-content input[type="number"]').first().inputValue();
      await convertBtn.click();
      await sleep(120);
      assert.equal(await convertBtn.isVisible().catch(() => false), false, "折算后币种变更提示应消失");
      assert.equal(await page.getByLabel("汇率 usdToCurrency").inputValue(), "1");
      void priceBefore;
    }
    await page.getByRole("button", { name: /校验并预览表单方案/ }).click();
    await sleep(250);
    assert.ok((await page.locator(".preview-anchor").count()) === 1);
    await page.locator(".preview-anchor").getByRole("button", { name: "取消" }).click();
    await closePanel(page);
    record("B4", "手动表单币种切换折算与取消预览不改动状态", "");

    // Dark theme screenshot (reset view to default api for clean canonical dark shot)
    await page.evaluate(() => localStorage.removeItem("betteraa.profile.v1"));
    await gotoReady(page);
    await page.locator('.top-right-dock button[aria-label="切换深浅色主题"]').click();
    await sleep(300);
    await shot(page, "12-dark-desk.png");
    await page.locator('.top-right-dock button[aria-label="切换深浅色主题"]').click();
    await sleep(200);
    await deskCtx.close();

    // ================= A8 BYOK =================
    const byokCtx = await newContext();
    const byokPage = await byokCtx.newPage();
    attachMonitors(byokPage, "byok");
    let openaiCalls = 0;
    let aiMode = "401";
    const SECRET_KEY = "sk-test-betteraa-secret-999999";
    await byokPage.route("https://api.openai.com/**", async (route) => {
      openaiCalls++;
      if (aiMode === "401") {
        await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: { message: "Invalid API key" } }) });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ config: { families: ["GPT"] }, summary: "仅 GPT 系列" }) } }] }),
        });
      }
    });
    await gotoReady(byokPage);
    await openDesktopPanel(byokPage, "快捷筛选");
    await byokPage.getByRole("button", { name: "可选真实 AI" }).click();
    assert.match(await byokPage.locator(".ai-status-banner").innerText(), /未连接/);
    await byokPage.locator('input[type="password"]').fill(SECRET_KEY);
    await byokPage.locator('textarea[placeholder^="你的需求"]').fill("只看 GPT");
    await sleep(250);
    assert.equal(openaiCalls, 0, "输入 Key 不得发起模型请求");
    const lsDump = await byokPage.evaluate(() => JSON.stringify({ ...localStorage }));
    assert.ok(!lsDump.includes(SECRET_KEY), "Key 不得写入 localStorage");

    allowNetAbort = true;
    await byokPage.getByRole("button", { name: /主动发送给模型并预览结果/ }).click();
    await byokPage.waitForFunction(() => document.querySelector('.quick-filter-panel .info-banner.error')?.textContent.includes("401"), { timeout: 10000 });
    allowNetAbort = false;
    assert.equal(openaiCalls, 1);

    aiMode = "ok";
    await byokPage.getByRole("button", { name: /主动发送给模型并预览结果/ }).click();
    await byokPage.getByRole("button", { name: "应用此配置" }).waitFor({ state: "visible", timeout: 10000 });
    await shot(byokPage, "11-byok-ai-desk.png");
    await byokPage.getByRole("button", { name: "应用此配置" }).click();
    await sleep(300);
    assert.equal(openaiCalls, 2);
    assert.ok((await pointCount(byokPage)) < 105);
    assert.ok(!(await byokPage.evaluate(() => JSON.stringify({ ...localStorage }))).includes(SECRET_KEY));
    await byokCtx.close();
    record("A8", "BYOK 输入零请求/零落盘、401 报错保留本地功能、显式调用与预览应用", "");

    // ================= A9 data replay =================
    // Case 1: kv current
    const a9Ctx1 = await newContext();
    await a9Ctx1.route("**/models.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", headers: { "X-BetterAA-Source": "kv" }, body: JSON.stringify({ ...snapshot, sync: "current" }) }),
    );
    const a9p1 = await a9Ctx1.newPage();
    attachMonitors(a9p1, "a9-1");
    await gotoReady(a9p1);
    assert.equal(await a9p1.locator(".stale-banner").count(), 0);
    assert.equal(await pointCount(a9p1), 102);
    await a9Ctx1.close();

    // Case 2: stale snapshot -> banner; subsequent fetch abort -> keep last chart
    const a9Ctx2 = await newContext();
    let a9shouldAbort = false;
    await a9Ctx2.route("**/models.json", (route) => {
      if (a9shouldAbort) return route.abort("failed");
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "X-BetterAA-Source": "kv" }, body: snapshotB });
    });
    const a9p2 = await a9Ctx2.newPage();
    attachMonitors(a9p2, "a9-2");
    await gotoReady(a9p2);
    await a9p2.waitForSelector(".stale-banner");
    assert.match(await a9p2.locator(".stale-banner").innerText(), /数据可能过期/);
    a9shouldAbort = true;
    allowNetAbort = true;
    await a9p2.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await a9p2.waitForFunction(() => document.querySelector(".stale-banner")?.textContent.includes("网络读取失败"), { timeout: 8000 });
    allowNetAbort = false;
    assert.equal(await pointCount(a9p2), 102, "断网刷新失败仍保留上次可用图表");
    await shot(a9p2, "15-a9-stale-banner.png");
    await a9Ctx2.close();

    // Case 3: first load 502 -> error screen + retry button -> succeeds after unroute
    const a9Ctx3 = await newContext();
    let failFirst = true;
    await a9Ctx3.route("**/models.json", (route) => {
      if (failFirst) return route.fulfill({ status: 502, contentType: "application/json", body: "{}" });
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "X-BetterAA-Source": "kv" }, body: snapshotRaw });
    });
    const a9p3 = await a9Ctx3.newPage();
    attachMonitors(a9p3, "a9-3");
    allowNetAbort = true;
    await a9p3.goto(baseURL, { waitUntil: "domcontentloaded" });
    await a9p3.waitForSelector(".error-screen", { timeout: 10000 });
    allowNetAbort = false;
    assert.match(await a9p3.locator(".error-screen").innerText(), /模型数据读取失败/);
    failFirst = false;
    await a9p3.getByRole("button", { name: /重新加载数据/ }).click();
    await a9p3.waitForSelector(".scatter-point", { timeout: 10000 });
    assert.equal(await a9p3.locator(".scatter-point").count(), 102);
    await a9Ctx3.close();
    record("A9", "数据接口回放：KV current / stale 与断网保留旧图 / 首载失败重试恢复", "");

    // A10 swapped snapshot still supports filtering and rank-chart-detail linkage
    const a10Ctx = await newContext();
    const modSnap = JSON.parse(JSON.stringify(snapshot));
    modSnap.updated = "2026-12-30T05:25:47+00:00";
    modSnap.sync = "current";
    const targetModel = modSnap.models.find((m) => m.model === "GPT-6.2 Sol" && m.effort === "xhigh") || modSnap.models[0];
    targetModel.score = 52.34;
    await a10Ctx.route("**/models.json", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", headers: { "X-BetterAA-Source": "kv" }, body: JSON.stringify(modSnap) }),
    );
    const a10Page = await a10Ctx.newPage();
    attachMonitors(a10Page, "a10");
    await gotoReady(a10Page);
    assert.match(await a10Page.locator(".canvas-caption").innerText(), /13:25/);
    await openDesktopPanel(a10Page, "榜单");
    const rowCountBeforeSelect = await a10Page.locator(".rank-row").count();
    assert.ok(rowCountBeforeSelect > 50);
    const ptsBeforeSelect = await pointCount(a10Page);
    const clickedRow = a10Page.locator(".rank-row", { hasText: targetModel.model }).first();
    const clickedId = await clickedRow.getAttribute("data-rank-id");
    await clickedRow.locator(".rank-name").click();
    await sleep(450);
    assert.equal(await pointCount(a10Page), ptsBeforeSelect, "榜单选中定位不改变真实筛选/入图点集");
    assert.ok(await a10Page.locator(".float-panel").filter({ hasText: targetModel.model }).count() >= 1);
    assert.equal(await a10Page.locator(`.point-label[data-label-id="${clickedId}"]`).count(), 1, "选中配置在图上显示专属标签");
    await a10Ctx.close();
    record("A10", "替换接口快照后时间戳更新、筛选与榜单→定位→详情联动正常", "");

    // ================= 4K =================
    const k4Ctx = await newContext({ viewport: { width: 3840, height: 2160 } });
    const k4Page = await k4Ctx.newPage();
    attachMonitors(k4Page, "4k");
    await k4Page.addInitScript((p) => localStorage.setItem("betteraa.profile.v1", JSON.stringify(p)), profileExample);
    await gotoReady(k4Page);
    // switch to personal mode (default pricing from profileExample may be personal already)
    const isApi4k = await k4Page.locator(".plan-axis-entry").innerText();
    if (!isApi4k.includes("个人实际")) {
      await k4Page.keyboard.press("Escape"); await sleep(150);
    await k4Page.locator(".plan-axis-entry").click();
      await k4Page.locator(".pricing-mode-card .segmented button", { hasText: "个人实际" }).click();
      await sleep(300);
      await closePanel(k4Page);
    }
    assert.ok((await pointCount(k4Page)) >= 5);
    await shot(k4Page, "13-4k-personal.png");
    await k4Page.keyboard.press("Escape"); await sleep(150);
    await k4Page.locator(".plan-axis-entry").click();
    await openPricingTab(k4Page, "手动编辑");
    await shot(k4Page, "18-4k-pricing-form.png");
    await k4Ctx.close();
    record("4K", "3840×2160 个人实际全景与手动编辑表单截图", "");

    // ================= Mobile 390×844 =================
    const mobCtx = await newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const mobPage = await mobCtx.newPage();
    attachMonitors(mobPage, "mob");
    await gotoReady(mobPage);
    assert.equal(await mobPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(await pointCount(mobPage), 102);
    await shot(mobPage, "01-default-mob.png");

    await mobPage.locator(".preset-strip button", { hasText: "仅前沿" }).click();
    await sleep(250);
    assert.equal(await pointCount(mobPage), 18);
    await shot(mobPage, "03-frontier-mob.png");
    await mobPage.locator(".preset-strip button", { hasText: "GPT 全档位" }).click();
    await sleep(250);
    assert.equal(await pointCount(mobPage), 23);
    await shot(mobPage, "04-gpt-mob.png");
    await mobPage.locator(".preset-strip button", { hasText: "预算 ≤" }).click();
    await sleep(250);
    assert.equal(await pointCount(mobPage), 6);
    await shot(mobPage, "05-budget-mob.png");
    await mobPage.locator(".preset-strip button", { hasText: "全量" }).click();
    await sleep(250);

    // Mobile linear via 更多 -> 坐标与线型
    await mobPage.getByLabel("底部导航 更多").click();
    await mobPage.locator(".more-menu-item", { hasText: "坐标与线型" }).click();
    await sleep(250);
    const logSwitch = mobPage.getByRole("switch", { name: "费用对数轴" });
    await logSwitch.click();
    await sleep(250);
    assert.equal(await pointCount(mobPage), 104);
    await shot(mobPage, "02-linear-mob.png");
    await logSwitch.click();
    await sleep(200);
    await mobPage.getByLabel("关闭面板").click();
    await sleep(200);

    // Mobile B1 via preset strip 套餐 button -> prompt copy -> preview expands to full & scrolls into view
    await mobPage.getByLabel("打开我的套餐").click();
    await sleep(250);
    assert.ok(await mobPage.locator(".mobile-sheet.detent-full").isVisible());
    await mobPage.locator('textarea[aria-label="提示词预览"]').isVisible();
    await mobPage.getByRole("button", { name: /复制 AI 调研提示词/ }).last().click();
    await sleep(150);
    const mobPrompt = await mobPage.locator('textarea[aria-label="提示词预览"]').inputValue();
    assert.equal(await mobPage.evaluate(() => navigator.clipboard.readText()), mobPrompt);

    await openPricingTab(mobPage, "粘贴 JSON");
    await mobPage.getByRole("button", { name: "填入官方示例" }).click();
    await mobPage.getByRole("button", { name: /解析并预览差异/ }).click();
    await mobPage.waitForSelector(".preview-anchor");
    await sleep(650);
    assert.ok(await mobPage.locator(".mobile-sheet.detent-full").isVisible(), "预览打开时移动端抽屉应自动展开全屏");
    const pvRect = await mobPage.locator(".preview-anchor").boundingBox();
    assert.ok(pvRect && pvRect.y >= 0 && pvRect.y < 844, `预览框应滚入可视区域，实际 top=${pvRect?.y}`);
    await shot(mobPage, "06-pricing-preview-mob.png");
    await mobPage.getByRole("button", { name: "确认应用整份方案" }).click();
    await sleep(350);
    assert.equal(await pointCount(mobPage), 20);
    await mobPage.getByLabel("关闭面板").click();
    await sleep(300);
    assert.match(await mobPage.locator(".legend-coverage").innerText(), /命中 5/);
    assert.match(await mobPage.locator(".legend-coverage").innerText(), /回退 15/);
    await shot(mobPage, "07-personal-applied-mob.png");

    // Check mobile legend vs X tick labels & X axis title geometry
    const axisLegendOverlap = await mobPage.evaluate(() => {
      const cov = document.querySelector(".chart-legend")?.getBoundingClientRect();
      if (!cov) return "missing legend";
      const texts = [...document.querySelectorAll("#scatter text")].map((t) => ({ t, r: t.getBoundingClientRect() }));
      // bottom-most tick labels (those near max y)
      const maxBottom = Math.max(...texts.map((x) => x.r.bottom));
      const bottomTexts = texts.filter((x) => x.r.bottom >= maxBottom - 25 && x.r.width > 0);
      const bad = bottomTexts.filter((x) => !(x.r.right <= cov.left || x.r.left >= cov.right || x.r.bottom <= cov.top || x.r.top >= cov.bottom));
      return bad.map((b) => b.t.textContent);
    });
    assert.deepEqual(axisLegendOverlap, [], "图例不得遮挡底部 X 轴刻度文字");

    // Mobile unmatched -> hide via legend 计价配置 shortcut
    await mobPage.locator(".legend-coverage .cov-edit").click();
    await sleep(250);
    await mobPage.getByLabel("未配套餐策略").selectOption("hide");
    await sleep(350);
    assert.equal(await pointCount(mobPage), 5);
    await mobPage.getByLabel("关闭面板").click();
    await sleep(250);
    await shot(mobPage, "08-unmatched-hide-mob.png");

    // Restore official personal+api for rank/detail/selected label check
    await mobPage.locator(".legend-coverage .cov-edit").click();
    await sleep(200);
    await mobPage.getByLabel("未配套餐策略").selectOption("api");
    await sleep(300);
    await mobPage.getByLabel("关闭面板").click();
    await sleep(200);

    // Select via rank sheet (half detent), verify selected point label is above sheet and visible
    await mobPage.getByLabel("底部导航 榜单").click();
    await sleep(350);
    await mobPage.locator(".mobile-sheet .rank-row .rank-name").nth(1).click();
    await sleep(350);
    const sheetTop = (await mobPage.locator(".mobile-sheet").boundingBox())?.y || 844;
    const selLabelCheck = await mobPage.evaluate(() => {
      const labels = [...document.querySelectorAll(".point-label")];
      return labels.map((l) => ({ id: l.getAttribute("data-label-id"), b: l.getBoundingClientRect().bottom, t: l.getBoundingClientRect().top }));
    });
    assert.ok(selLabelCheck.length > 0, "抽屉打开时选中/前沿标签仍应渲染");
    assert.ok(selLabelCheck.some((l) => l.b <= sheetTop + 2), "选中标签应位于抽屉上方可视画布内");
    await shot(mobPage, "09-rank-sheet-mob.png");

    await mobPage.getByLabel("关闭面板").click().catch(() => {});
    await sleep(200);
    await mobPage.getByLabel("底部导航 详情").click();
    await sleep(350);
    await shot(mobPage, "10-detail-pricing-mob.png");
    await mobPage.getByLabel("关闭面板").click().catch(() => {});

    await mobPage.getByLabel("底部导航 更多").click();
    await sleep(200);
    assert.ok(await mobPage.locator(".more-menu-item", { hasText: "我的套餐" }).isVisible());
    assert.ok(await mobPage.locator('nav[aria-label="移动端底部导航"] button.active').count() === 1);
    await mobPage.getByLabel("关闭面板").click();
        await mobCtx.close();
    record("移动 390", "预设、套餐入口、预览自动全屏滚入、图例不遮刻度、抽屉内选中标签可见", "");

    // Small mobile 320px
    const s320Ctx = await newContext({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await s320Ctx.addInitScript((p) => localStorage.setItem("betteraa.profile.v1", JSON.stringify(p)), profileExample);
    const s320Page = await s320Ctx.newPage();
    attachMonitors(s320Page, "mob320");
    await gotoReady(s320Page);
    assert.equal(await s320Page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await s320Page.getByLabel("底部导航 更多").click();
    await sleep(200);
    await s320Page.locator(".more-menu-item", { hasText: "我的套餐" }).click();
    await sleep(300);
    await shot(s320Page, "14-small-mobile-320.png");
    assert.equal(await s320Page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await s320Ctx.close();
    record("320px", "320 宽小屏无横向滚动且套餐入口可用", "");

    // Dark mobile
    const mdCtx = await newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const mdPage = await mdCtx.newPage();
    attachMonitors(mdPage, "mob-dark");
    await gotoReady(mdPage);
    await mdPage.getByLabel("底部导航 更多").click();
    await sleep(200);
    await mdPage.locator(".more-menu-item", { hasText: "切换深色" }).click();
    await mdPage.getByLabel("关闭面板").click();
    await sleep(350);
    assert.equal(await mdPage.locator(".app-shell").getAttribute("data-theme"), "dark");
    await shot(mdPage, "12-dark-mob.png");
    await mdCtx.close();

    // External mobile BYOK screenshot for pair completeness
    const mbCtx = await newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const mbPage = await mbCtx.newPage();
    attachMonitors(mbPage, "mob-byok");
    await mbPage.route("https://api.openai.com/**", (route) => route.abort("failed"));
    await gotoReady(mbPage);
    await mbPage.getByLabel("底部导航 更多").click();
    await mbPage.locator(".more-menu-item", { hasText: "快捷筛选 / AI" }).click();
    await mbPage.getByRole("button", { name: "可选真实 AI" }).click();
    await sleep(200);
    await shot(mbPage, "11-byok-ai-mob.png");
    await mbCtx.close();

    // Clean filter state for final GPT mobile shot (already covered default shots).
    writeFileSync(path.join(root, "evidence", "e2e-results.json"), JSON.stringify({ generatedAt: new Date().toISOString(), snapshot: snapshot.updated, version: snapshot.version, results }, null, 2));

    assert.deepEqual(pageErrors, [], "页面运行时错误不应出现");
    assert.deepEqual(unexpectedConsole, [], "非预期浏览器控制台错误不应出现");
    console.log(`\nAll browser checks passed (${results.length} groups). Screenshots in ${path.relative(root, evidenceDir)}`);
  } finally {
    await browser.close();
    server.close();
    rmSync(tmpDir, { recursive: true, force: true });
    rmSync(downloadsDir, { recursive: true, force: true });
  }
};

run().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exitCode = 1;
});
