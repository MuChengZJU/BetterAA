import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  analyze,
  frontier,
  initial,
  presets,
  select,
  tokenValue,
} from "../src/core.js";
import {
  DEFAULT_PROFILE,
  TOKEN_METRICS,
  applyPricing,
  buildResearchPrompt,
  buildV1Export,
  candidatePool,
  cloneProfile,
  previewProfileChange,
  profileExample,
  summarizePricing,
  tokenValue as pricingTokenValue,
  validateProfileV1,
} from "../src/pricing.js";
import { decodeShareState, encodeShareState, toCsv } from "../src/exportUtils.js";
import { callOptionalModel, verifyBaseUrl } from "../src/ai.js";
import { nextRefreshDelay, validateSnapshotPayload } from "../src/useDataLoader.js";

const rawSnapshot = JSON.parse(fs.readFileSync(new URL("../public/models.json", import.meta.url), "utf8"));
const rawModels = rawSnapshot.models;
const officialExampleText = JSON.stringify(profileExample);

function approx(actual, expected, tol = 1e-5) {
  assert.ok(Number.isFinite(actual), `expected finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tol, `expected ${actual} ≈ ${expected}`);
}

function findModel(models, model, effortLower) {
  return models.find((m) => m.model === model && (effortLower == null || String(m.effort).toLowerCase() === effortLower));
}

function evaluatedWith(profile, s = initial) {
  const priced = applyPricing(rawModels, profile);
  const pool = candidatePool(priced);
  return { priced, pool, analysis: analyze(pool, s), stats: summarizePricing(select(priced, s), profile) };
}

// ---------------- A1–A5 固定样本与核心计算 ----------------

test("A1 默认费用对数轴 × 指数：320 目录、105 收录、102 入图、18 前沿，3 条未绘制可在榜单查到", () => {
  assert.equal(rawSnapshot.total, 320);
  assert.equal(rawSnapshot.version, "5.1.1");
  assert.equal(rawModels.length, 105);
  assert.equal(initial.x, "cost");
  assert.equal(initial.y, "score");
  assert.equal(initial.log, true);
  const a = analyze(rawModels, initial);
  assert.equal(a.matched.length, 105);
  assert.equal(a.points.length, 102);
  assert.equal(a.edge.length, 18);
  assert.equal(a.ranked.length, 105);
  assert.equal(a.excluded, 3);
  const plottedIds = new Set(a.points.map((m) => m.id));
  const unplotted = a.ranked.filter((m) => !plottedIds.has(m.id));
  assert.equal(unplotted.length, 3);
});

test("A2 线性轴恢复 104 条，Command A+ 与 North Mini Code 恢复，Muse Wonder Full (Max) 仍缺值", () => {
  const a = analyze(rawModels, { ...initial, log: false });
  assert.equal(a.points.length, 104);
  const ids = new Set(a.points.map((m) => m.id));
  for (const m of rawModels) {
    if (m.model === "Command A+" || m.model === "North Mini Code") {
      assert.ok(ids.has(m.id), `${m.name} should plot on linear axis`);
    }
  }
  const wonder = rawModels.filter((m) => m.model.includes("Muse Wonder Full"));
  assert.ok(wonder.some((m) => /max/i.test(m.effort || "") || /Max/.test(m.name)));
  const missingWonder = wonder.filter((m) => m.cost == null || m.time == null);
  assert.ok(missingWonder.length >= 1);
  for (const m of missingWonder) assert.ok(!ids.has(m.id));
});

test("A3 GPT 23 条 15 前沿；Astra 6 档 5 前沿，Persistent 比 Max 贵且分低", () => {
  const gpt = analyze(rawModels, { ...initial, families: ["GPT"] });
  assert.equal(gpt.matched.length, 23);
  assert.equal(gpt.edge.length, 15);
  const astra = rawModels.filter((m) => m.model === "GPT-6.3 Astra");
  assert.equal(astra.length, 6);
  assert.equal(frontier(astra, "cost", "score").length, 5);
  const persistent = astra.find((m) => /persistent/i.test(m.name) || m.effort === "persistent");
  const max = astra.find((m) => m.effort === "max");
  assert.ok(persistent && max);
  assert.ok(persistent.cost > max.cost && persistent.score < max.score);
});

test("A4 预算 ≤1 美元、≤10 分钟、≥40 分 → 6 条，最高分为 GPT-6.2 Sol (Xhigh)", () => {
  const b = analyze(rawModels, { ...initial, maxCost: "1", maxTime: "10", minScore: "40" });
  assert.equal(b.matched.length, 6);
  assert.equal(b.points.length, 6);
  const top = [...b.matched].sort((x, y) => y.score - x.score)[0];
  assert.equal(top.name, "GPT-6.2 Sol (Xhigh)");
  approx(top.score, 51.794142, 1e-4);
  approx(top.cost, 0.732619, 1e-4);
  approx(top.time, 352.16027, 1e-3);
});

test("A5 六种轴排列交换对称、并列全保留、空结果恢复、Token 口径不重复计入思考", () => {
  const keys = ["cost", "time", "score"];
  let pairs = 0;
  for (const x of keys) {
    for (const y of keys) {
      if (x === y) continue;
      pairs++;
      const a1x = analyze(rawModels, { ...initial, x, y, log: true });
      const a2x = analyze(rawModels, { ...initial, x: y, y: x, log: true });
      const e1 = a1x.edge.map((m) => m.id).sort();
      const e2 = a2x.edge.map((m) => m.id).sort();
      assert.deepEqual(e1, e2, `frontier of (${x},${y}) must equal (${y},${x})`);
    }
  }
  assert.equal(pairs, 6);
  function isLog(k) { return k === "cost"; }

  const tied = [
    { id: "t1", model: "T", cost: 0.5, score: 50, time: 10 },
    { id: "t2", model: "T", cost: 0.5, score: 50, time: 12 },
    { id: "t3", model: "T", cost: 1.0, score: 40, time: 20 },
  ];
  assert.deepEqual(frontier(tied, "cost", "score").map((m) => m.id).sort(), ["t1", "t2"]);

  const empty = analyze(rawModels, { ...initial, maxCost: "0.000001", minScore: "99.99" });
  assert.equal(empty.matched.length, 0);
  const recovered = analyze(rawModels, presets(rawModels, "all"));
  assert.equal(recovered.points.length, 102);

  const m = rawModels.find((r) => r.inputTokens > 0 && r.tokens?.reasoning > 0);
  const total = tokenValue(m, "total");
  assert.equal(total, m.inputTokens + m.tokens.output);
  assert.equal(pricingTokenValue(m, "total"), total);
  assert.notEqual(total, m.inputTokens + m.tokens.output + m.tokens.reasoning);
  assert.deepEqual(TOKEN_METRICS, ["total", "input", "output", "reasoning", "answer"]);
});

test("旧版平铺视图 JSON：按 USD API 语义只剩 High 与 Xhigh，保留已存套餐", () => {
  const legacy = {
    families: ["GPT"],
    models: ["GPT-6.3 Astra"],
    efforts: ["high", "xhigh", "max"],
    maxCost: 4,
    maxTime: 10,
    x: "cost",
    y: "score",
    log: true,
    line: "虚线",
    opacity: 70,
    connections: true,
  };
  const baseProfile = { ...cloneProfile(DEFAULT_PROFILE), currency: "CNY", usdToCurrency: 7.2, pricing: "personal", plans: structuredClone(profileExample.plans) };
  const prevS = { ...initial, maxCost: "9", families: ["Claude"] };
  const pv = previewProfileChange(JSON.stringify(legacy), rawModels, prevS, baseProfile);
  assert.equal(pv.kind, "legacy");
  assert.equal(pv.profile.pricing, "api");
  assert.equal(pv.profile.currency, "USD");
  assert.deepEqual(pv.profile.plans, baseProfile.plans);
  const pricedAll = applyPricing(rawModels, baseProfile);
  const legacyMatched = analyze(pricedAll, pv.s).matched;
  assert.ok(legacyMatched.length >= 2);
  const legacyApiMatched = analyze(applyPricing(rawModels, { ...DEFAULT_PROFILE, currency: "USD", usdToCurrency: 1 }), pv.s).matched;
  assert.deepEqual(legacyApiMatched.map((m) => m.effort).sort(), ["high", "xhigh"]);
  assert.equal(pv.profile.plans.length, baseProfile.plans.length);
  void pricedAll; void legacyMatched;
});

// ---------------- B1–B6 套餐计价与 v1 配置 ----------------

test("B1 官方示例：personal/api 20 入图 5 命中 15 回退 6 前沿；hide → 5 点 4 前沿；纯 API → 20 点 10 前沿", () => {
  const pv = previewProfileChange(officialExampleText, rawModels, initial, DEFAULT_PROFILE);
  assert.equal(pv.kind, "v1");
  assert.equal(pv.profile.currency, "CNY");
  assert.equal(pv.profile.pricing, "personal");
  assert.equal(pv.profile.unmatched, "api");

  const personal = evaluatedWith(pv.profile, pv.s);
  assert.equal(personal.analysis.points.length, 20);
  assert.equal(personal.stats.hit, 5);
  assert.equal(personal.stats.fallback, 15);
  assert.equal(personal.stats.hidden, 0);
  assert.equal(personal.analysis.edge.length, 6);

  const hideProfile = { ...pv.profile, unmatched: "hide" };
  const hidden = evaluatedWith(hideProfile, pv.s);
  assert.equal(hidden.analysis.points.length, 5);
  assert.equal(hidden.analysis.edge.length, 4);
  assert.equal(hidden.analysis.ranked.length, 5);
  assert.equal(hidden.analysis.matched.length, 5);
  assert.equal(hidden.stats.hidden, 15);
  const csv = toCsv(hidden.analysis.ranked, () => "", { currency: "CNY" });
  const lines = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  assert.equal(lines.length, 1 + 5);
  assert.equal(hidden.analysis.ranked.length, 5);
  for (const m of hidden.priced) {
    if (m.priceInfo.hidden) assert.ok(!csv.includes(m.name), `hidden model ${m.name} must not appear in CSV`);
  }
  for (const m of hidden.analysis.ranked) assert.ok(csv.includes(m.name));

  const pureApi = evaluatedWith({ ...pv.profile, pricing: "api", unmatched: "hide" }, pv.s);
  assert.equal(pureApi.analysis.points.length, 20);
  assert.equal(pureApi.analysis.edge.length, 10);
  assert.equal(pureApi.stats.hit, 0);
});

test("B2 换算公式与优先级精确值：personal / full 固定规则不随模式变动", () => {
  const pv = previewProfileChange(officialExampleText, rawModels, initial, DEFAULT_PROFILE);
  const priced = applyPricing(rawModels, pv.profile);
  approx(findModel(priced, "GPT-6.3 Astra", "high").cost, 0.287204, 1e-5);
  approx(findModel(priced, "GPT-6.3 Astra", "medium").cost, 0.173167, 1e-5);
  approx(findModel(priced, "GPT-6 Luna", "high").cost, 0.012181, 1e-5);
  assert.equal(findModel(priced, "Gemini 4 Neon", "medium").cost, 1.65);
  assert.equal(findModel(priced, "Gemini 4 Neon", "medium").priceInfo.tag, "固定单价");
  const astraHigh = findModel(priced, "GPT-6.3 Astra", "high");
  assert.equal(astraHigh.priceInfo.tag, "固定换算");
  assert.equal(astraHigh.priceInfo.ruleType, "costFactor");

  const full = applyPricing(rawModels, { ...pv.profile, pricing: "full" });
  approx(findModel(full, "GPT-6.3 Astra", "medium").cost, 0.138533, 1e-5);
  assert.equal(findModel(full, "Gemini 4 Neon", "medium").cost, 1.65);
  assert.equal(findModel(full, "GPT-6.3 Astra", "high").cost, astraHigh.cost);

  const api = applyPricing(rawModels, { ...DEFAULT_PROFILE, currency: "CNY", usdToCurrency: 7.2, pricing: "api" });
  for (const m of api) { if (m.usdCost == null) assert.equal(m.cost, null); else approx(m.cost, m.usdCost * 7.2, 1e-12); }
});

test("B3 移除时间与档位筛选：Neon High 回退或隐藏，其他 Google 型号不套用 Medium 单价", () => {
  const pv = previewProfileChange(officialExampleText, rawModels, initial, DEFAULT_PROFILE);
  const sCleared = { ...pv.s, maxTime: "", efforts: [] };
  const apiRes = evaluatedWith({ ...pv.profile, unmatched: "api" }, sCleared);
  const neonHigh = findModel(apiRes.analysis.matched, "Gemini 4 Neon", "high");
  assert.ok(neonHigh);
  approx(neonHigh.cost, neonHigh.usdCost * 7.2, 1e-10);
  assert.equal(neonHigh.priceInfo.tag, "API 回退");
  assert.equal(findModel(apiRes.analysis.matched, "Gemini 4 Neon", "medium").cost, 1.65);
  for (const g of apiRes.analysis.matched.filter((m) => m.provider === "Google" && !(m.model === "Gemini 4 Neon" && m.effort === "medium"))) {
    assert.notEqual(g.cost, 1.65);
    assert.equal(g.priceInfo.tag, "API 回退");
  }

  const hideRes = evaluatedWith({ ...pv.profile, unmatched: "hide" }, sCleared);
  assert.equal(findModel(hideRes.analysis.matched, "Gemini 4 Neon", "high"), undefined);
  assert.ok(findModel(hideRes.analysis.matched, "Gemini 4 Neon", "medium"));
  for (const g of hideRes.analysis.matched.filter((m) => m.provider === "Google")) {
    assert.ok(g.model === "Gemini 4 Neon" && g.effort === "medium");
  }
});

test("B4 字段级拒绝重复厂商、重复规则、负数、零利用率、同级多字段、错型号/版本/凭据/重复键，零值合法", () => {
  const base = JSON.parse(officialExampleText);
  const badCases = [
    ["plans[1].provider", (o) => { o.plans[1].provider = "OpenAI"; }],
    ["plans[0].overrides[2]", (o) => { o.plans[0].overrides.push({ model: "GPT-6.3 Astra", effort: "high", taskCost: 1 }); }],
    ["plans[0].monthlyPrice", (o) => { o.plans[0].monthlyPrice = -1; }],
    ["plans[0].utilization", (o) => { o.plans[0].utilization = 0; }],
    ["plans[0].overrides[0]", (o) => { o.plans[0].overrides[0].taskCost = 1; }],
    ["plans[0].overrides[0].model", (o) => { o.plans[0].overrides[0].model = "GPT-999 不存在"; }],
    ["version", (o) => { o.version = 2; }],
    ["plans[0].monthlyPrice", (o) => { o.plans[0].monthlyPrice = "¥368"; }],
    ["apiKey", (o) => { o.apiKey = "sk-secret"; }],
    ["extraField", (o) => { o.extraField = 1; }],
  ];
  for (const [expectedPath, mutate] of badCases) {
    const obj = structuredClone(base);
    mutate(obj);
    const text = JSON.stringify(obj);
    assert.throws(
      () => previewProfileChange(text, rawModels, initial, DEFAULT_PROFILE),
      (err) => {
        assert.ok(err.field, `expected field path on ${expectedPath}, got ${err.message}`);
        assert.ok(err.field.includes(expectedPath), `field ${err.field} should locate ${expectedPath}`);
        return true;
      },
    );
    const beforeProfile = cloneProfile(DEFAULT_PROFILE);
    const beforeS = { ...initial };
    try { previewProfileChange(text, rawModels, beforeS, beforeProfile); } catch { /* ignore */ }
    assert.deepEqual(beforeProfile, DEFAULT_PROFILE);
    assert.deepEqual(beforeS, initial);
  }

  assert.throws(() => previewProfileChange('{"version":1,"version":1}', rawModels, initial, DEFAULT_PROFILE), /重复键/);
  assert.throws(() => previewProfileChange('{"version":1,"__proto__":{"x":1}}', rawModels, initial, DEFAULT_PROFILE), /原型|危险|未知|字段/);
  assert.throws(() => previewProfileChange('{"version":1,"plans":[{"provider":"OpenAI","name":"x","monthlyPrice":1e400}]}', rawModels, initial, DEFAULT_PROFILE));
  assert.throws(() => {
    const o = structuredClone(base);
    delete o.plans[0].overrides[0].monthlyApiEquivalent;
    o.plans[0].overrides[0].taskCost = 1;
    previewProfileChange(JSON.stringify(o), rawModels, initial, DEFAULT_PROFILE);
  }, (err) => err.field === "plans[0].overrides[0].effort");

  assert.throws(() => previewProfileChange(JSON.stringify({ plans: [] }), rawModels, initial, DEFAULT_PROFILE));
  assert.throws(() => previewProfileChange(JSON.stringify({ kind: "view", plans: [] }), rawModels, initial, DEFAULT_PROFILE));

  const zeroObj = {
    version: 1,
    currency: "CNY",
    usdToCurrency: 7.2,
    pricing: "personal",
    unmatched: "api",
    plans: [{
      provider: "OpenAI",
      name: "零月费测试",
      monthlyPrice: 0,
      coveredModels: ["GPT-6.3 Astra"],
      monthlyApiEquivalent: 1000,
      overrides: [{ model: "GPT-6 Luna", effort: "high", taskCost: 0 }],
    }],
  };
  const zpv = previewProfileChange(JSON.stringify(zeroObj), rawModels, initial, DEFAULT_PROFILE);
  const zPriced = applyPricing(rawModels, zpv.profile);
  assert.equal(findModel(zPriced, "GPT-6 Luna", "high").cost, 0);
  const zLog = analyze(zPriced, initial);
  assert.ok(!zLog.points.some((m) => m.priceInfo?.ruleType === "taskCost" && m.cost === 0));
  const zLin = analyze(zPriced, { ...initial, log: false });
  assert.ok(zLin.points.some((m) => m.priceInfo?.ruleType === "taskCost" && m.cost === 0));
  assert.ok(zLin.ranked.some((m) => m.cost === 0));

  const luna = rawModels.find((m) => m.model === "GPT-6 Luna" && m.effort === "high");
  const astraHighRaw = rawModels.find((m) => m.model === "GPT-6.3 Astra" && m.effort === "high");
  const missingC = [{ ...luna, id: "no-c", cost: null }, { ...astraHighRaw, id: "no-c-2", cost: null }];
  const missingPriced = applyPricing(missingC, zpv.profile);
  assert.equal(missingPriced[0].cost, 0);
  assert.equal(missingPriced[0].priceInfo.coverage, "plan");
  assert.equal(missingPriced[1].cost, null);
  assert.equal(missingPriced[1].priceInfo.coverage, "plan");
});

test("B5 提示词无残留占位符、默认隐私保护、v1 导出再导入字节一致且点集前沿一致", () => {
  const goalEmptyPrompt = buildResearchPrompt({ models: rawModels, s: initial, profile: DEFAULT_PROFILE, goal: "", includePrivate: false, scope: "view" });
  assert.ok(!goalEmptyPrompt.includes("{{用户目标及主动选择分享的信息}}"));
  assert.ok(!goalEmptyPrompt.includes("{{目录与视图}}"));
  assert.ok(!goalEmptyPrompt.includes("{{v1字段规则与示例}}"));
  assert.ok(goalEmptyPrompt.includes("待确认"));
  assert.ok(goalEmptyPrompt.includes('"provider"') && goalEmptyPrompt.includes('"effort"') && goalEmptyPrompt.includes('"id"'));
  assert.ok(!goalEmptyPrompt.includes('"maxCost": ""'));

  const pv = previewProfileChange(officialExampleText, rawModels, initial, DEFAULT_PROFILE);
  const privatePrompt = buildResearchPrompt({ models: rawModels, s: pv.s, profile: pv.profile, goal: "我的预算", includePrivate: false });
  assert.ok(!privatePrompt.includes("\"monthlyPrice\": 368"), "default prompt must not attach user profile monthlyPrice");
  assert.ok(!privatePrompt.includes(JSON.stringify(pv.profile.plans)), "default prompt must not embed saved plans");
  const withPrivate = buildResearchPrompt({ models: rawModels, s: pv.s, profile: pv.profile, goal: "我的预算", includePrivate: true });
  assert.ok(withPrivate.includes("monthlyPrice"));

  const exp1 = buildV1Export(pv.profile, pv.s, rawModels);
  const exp1Str = JSON.stringify(exp1);
  assert.ok(!/apiKey|Authorization|sk-/i.test(exp1Str));
  const pv2 = previewProfileChange(exp1Str, rawModels, initial, pv.profile);
  assert.equal(JSON.stringify(buildV1Export(pv2.profile, pv2.s, rawModels)), exp1Str);
  const a1 = evaluatedWith(pv.profile, pv.s).analysis;
  const a2 = evaluatedWith(pv2.profile, pv2.s).analysis;
  assert.deepEqual(a2.points.map((m) => m.id), a1.points.map((m) => m.id));
  assert.deepEqual(a2.edge.map((m) => m.id), a1.edge.map((m) => m.id));

  const shared = encodeShareState({ s: { ...pv.s, maxCost: "2", maxTime: "5" }, selectedId: a1.points[0].id, usesPlan: true });
  assert.ok(!shared.includes("368"));
  const decoded = decodeShareState("#" + shared, rawModels);
  assert.equal(decoded.usesPlan, true);
  assert.equal(decoded.s.maxCost, "");
  assert.equal(decoded.s.maxTime, "5");

  const plain = encodeShareState({ s: { ...initial, maxCost: "3", maxTime: "8", minScore: "42", x: "time", y: "cost" }, usesPlan: false });
  const plainDec = decodeShareState("#" + plain, rawModels);
  assert.equal(plainDec.usesPlan, false);
  assert.equal(plainDec.s.maxCost, "3");
  assert.equal(plainDec.s.maxTime, "8");
  assert.equal(plainDec.s.minScore, "42");
  assert.deepEqual(analyze(rawModels, plainDec.s).points.map((m) => m.id), analyze(rawModels, { ...initial, maxCost: "3", maxTime: "8", minScore: "42", x: "time", y: "cost" }).points.map((m) => m.id));
});

test("B6 空套餐 + 隐藏 → 全隐藏空态（候选为 0），恢复 API 原价后 AA 原值不变；view 省略保留当前视图", () => {
  const emptyHide = { version: 1, currency: "CNY", usdToCurrency: 7.2, pricing: "personal", unmatched: "hide", plans: [] };
  const pv = previewProfileChange(JSON.stringify(emptyHide), rawModels, initial, DEFAULT_PROFILE);
  const ev = evaluatedWith(pv.profile, pv.s);
  assert.equal(ev.pool.length, 0);
  assert.equal(ev.analysis.points.length, 0);
  assert.equal(ev.stats.hidden, 105);
  const restored = evaluatedWith({ ...pv.profile, pricing: "api", unmatched: "api" }, pv.s);
  assert.equal(restored.analysis.points.length, analyze(rawModels, pv.s).points.length);
  for (const m of restored.priced) assert.equal(m.cost, m.usdCost == null ? null : m.usdCost * 7.2);

  const curS = { ...initial, x: "time", y: "tokens", maxCost: "" };
  const noViewInput = JSON.stringify({ version: 1, currency: "USD", usdToCurrency: 1, pricing: "api", unmatched: "api", plans: [] });
  const noView = previewProfileChange(noViewInput, rawModels, curS, DEFAULT_PROFILE);
  assert.deepEqual(noView.s, curS);
  assert.equal(validateProfileV1(JSON.parse(noViewInput), rawModels).s, null);
});

test("v1 严格校验补充：带版本对象缺 version 或字段缺省报错，CSV 带 BOM 与防公式注入", () => {
  const valid = { version: 1, currency: "USD", usdToCurrency: 1, pricing: "api", unmatched: "api", plans: [] };
  assert.throws(() => validateProfileV1({ ...valid, currency: "USD", usdToCurrency: 1.01 }, rawModels), /usdToCurrency/);
  assert.throws(() => validateProfileV1({ ...valid, view: { x: "cost", y: "apiCost" } }, rawModels), /一对轴|API/);
  assert.throws(() => validateProfileV1({ ...valid, view: { x: "score", y: "score" } }, rawModels), /不能相同/);
  assert.throws(() => validateProfileV1({ ...valid, view: { pinnedIds: ["not-an-id"] } }, rawModels), /不在|无效|未知/);
  const withPinned = validateProfileV1({ ...valid, view: { pinnedIds: [rawModels[0].id] } }, rawModels);
  assert.deepEqual(withPinned.s.pinned, [rawModels[0].id]);

  const inj = [{ ...rawModels[0], model: "=HYPERLINK(1)" }];
  const csv = toCsv(inj, () => "", { currency: "USD" });
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("'=HYPERLINK"));
});

// ---------------- A8 BYOK 边界与 A9 接口校验 ----------------

test("A8 BYOK 白名单、显式调用计数、401 与坏 JSON 可恢复且不改动原视图", async () => {
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ config: { maxCost: 1 }, summary: "预算 1 美元" }) } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  assert.throws(() => verifyBaseUrl("https://evil.example.com/v1"));
  assert.throws(() => verifyBaseUrl("https://api.openai.com/v1?x=1"));
  assert.throws(() => verifyBaseUrl("https://user:pass@api.openai.com/v1"));
  assert.equal(verifyBaseUrl("https://api.openai.com/v1/"), "https://api.openai.com/v1");

  const viewBefore = { ...initial };
  const next = await callOptionalModel({
    baseUrl: "https://api.openai.com/v1",
    apiKey: "sk-test-only-memory",
    model: "gpt-4o-mini",
    prompt: "1 美元内",
    currentConfig: viewBefore,
    models: rawModels,
    fetchImpl: mockFetch,
  });
  assert.equal(calls, 1);
  assert.equal(Number(next.next.maxCost), 1);
  assert.deepEqual(viewBefore, initial);

  await assert.rejects(callOptionalModel({
    baseUrl: "https://api.openai.com/v1",
    apiKey: "bad-key",
    model: "gpt-4o-mini",
    currentConfig: initial,
    models: rawModels,
    fetchImpl: async () => { throw Object.assign(new Error("401"), { status: 401 }); },
  }));

  await assert.rejects(callOptionalModel({
    baseUrl: "https://api.openai.com/v1",
    apiKey: "bad-key",
    model: "gpt-4o-mini",
    currentConfig: initial,
    models: rawModels,
    fetchImpl: async () => new Response("unauthorized", { status: 401 }),
  }), /HTTP 401/);

  await assert.rejects(callOptionalModel({
    baseUrl: "https://api.openai.com/v1",
    apiKey: "k",
    model: "gpt-4o-mini",
    currentConfig: initial,
    models: rawModels,
    fetchImpl: async () => new Response("not json", { status: 200 }),
  }), /JSON/);
  assert.deepEqual(viewBefore, initial);
});

test("A9 刷新调度与快照结构校验：stale 15 分钟复查、每日 08:15（00:15 UTC）窗口、坏载荷拒绝", () => {
  assert.equal(nextRefreshDelay("stale"), 15 * 60 * 1000);
  assert.equal(nextRefreshDelay("refreshing"), 15 * 60 * 1000);
  assert.equal(nextRefreshDelay("current", Date.parse("2026-12-30T00:00:00Z")), 15 * 60 * 1000);
  assert.equal(nextRefreshDelay("current", Date.parse("2026-12-30T01:00:00Z")), 23 * 60 * 60 * 1000 + 15 * 60 * 1000);
  assert.throws(() => validateSnapshotPayload({ models: [] }), /无效/);
  assert.throws(() => validateSnapshotPayload({ updated: "not-date", models: [{ id: "a", model: "b", score: 1 }] }), /无效/);
  assert.equal(validateSnapshotPayload(rawSnapshot).models.length, 105);
});
