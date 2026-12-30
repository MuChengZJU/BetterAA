import { analyze, compactConfig, configure, validateConfig } from "./core.js";

export const AI_PROVIDERS = [
  {
    id: "openai",
    label: "OpenAI 官方 API",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    models: ["gpt-4o-mini", "gpt-4o"],
  },
  {
    id: "deepseek",
    label: "DeepSeek 官方 API",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    models: ["deepseek-chat", "deepseek-reasoner"],
  },
  {
    id: "openrouter",
    label: "OpenRouter 兼容接口",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini",
    models: [],
  },
];

export function verifyBaseUrl(baseUrl) {
  let u;
  try {
    u = new URL(baseUrl);
  } catch {
    throw Error("接口地址无效");
  }
  const match = AI_PROVIDERS.find((p) => p.baseUrl === u.origin + u.pathname.replace(/\/$/, ""));
  if (!match || u.protocol !== "https:" || u.username || u.password || u.search || u.hash)
    throw Error("仅允许向已列出的官方/已验证服务商地址发送密钥，禁止任意代理转发");
  return match.baseUrl;
}

export function buildAiScope(models, s) {
  const a = analyze(models, s);
  const rows = a.matched.slice(0, 80).map((m) => ({
    model: m.model,
    effort: m.effort,
    family: m.family,
    score: Number.isFinite(m.score) ? Number(m.score.toFixed(4)) : null,
    cost: Number.isFinite(m.cost) ? Number(m.cost.toFixed(6)) : null,
    timeSec: Number.isFinite(m.time) ? Number(m.time.toFixed(2)) : null,
  }));
  return {
    config: compactConfig(s),
    dataScope: `当前筛选匹配的 ${Math.min(80, a.matched.length)}/${a.matched.length} 条配置（仅型号、档位、系列、分数、单任务费用、耗时）`,
    rows,
  };
}

export function buildExternalPrompt(models, s) {
  const scope = buildAiScope(models, s);
  return [
    "你是模型选型助手。下面 BetterAA 配置与真实数据仅供分析。",
    "如需调整 BetterAA 视图，请只返回一个 JSON 配置对象，字段可含 families、models、efforts、maxCost(美元)、maxTime(分钟)、minScore、x、y、log、only、open。数组为空表示不限。",
    scope.dataScope,
    JSON.stringify(scope, null, 2),
  ].join("\n\n");
}

const SYSTEM_PROMPT = `You translate a user request into BetterAA view settings.
Return ONLY a JSON object with keys:
- config: a JSON object containing ONLY these optional fields: families, models, efforts, maxCost (USD per task), maxTime (minutes per task), minScore, x ("cost"|"time"|"score"), y ("cost"|"time"|"score"), log (boolean), only (boolean), open (boolean), latestOnly (boolean), labels ("智能"|"密集"|"关闭"). Empty array means no restriction on that level.
- summary: one short Chinese sentence explaining the recommendation.
Use only exact model/family/effort strings from the supplied catalog. Never invent model names.`;

function extractJsonObject(text) {
  if (typeof text !== "string") throw Error("模型未返回文本内容");
  const clean = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(clean);
  } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(clean.slice(start, end + 1));
      } catch {
        throw Error("模型返回的 JSON 无法解析，原视图未改动");
      }
    }
    throw Error("模型响应中未找到 JSON，原视图未改动");
  }
}

export async function callOptionalModel({
  baseUrl,
  apiKey,
  model,
  prompt,
  currentConfig,
  models,
  fetchImpl = globalThis.fetch,
  timeoutMs = 30000,
}) {
  const safeBase = verifyBaseUrl(baseUrl);
  if (typeof apiKey !== "string" || !apiKey.trim()) throw Error("请先输入 API Key（仅保存在本次页面内存）");
  if (typeof model !== "string" || !model.trim() || model.length > 120) throw Error("请填写有效的模型名");
  const scope = buildAiScope(models, currentConfig);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetchImpl(`${safeBase}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: model.trim(),
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: JSON.stringify({
              request: String(prompt || "").slice(0, 4000),
              current: scope.config,
              allowedFamilies: [...new Set(models.map((m) => m.family))],
              allowedModels: [...new Set(models.map((m) => m.model))],
              allowedEfforts: [...new Set(models.map((m) => m.effort))],
              candidates: scope.rows,
            }),
          },
        ],
      }),
    });
  } catch (e) {
    if (e?.name === "AbortError") throw Error("模型请求超时（30 秒），原视图未改动");
    throw Error("模型网络请求失败：" + (e?.message || "连接异常"));
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const err = new Error(`模型服务返回 HTTP ${res.status}，请检查 Key、额度或模型名；原视图未改动`);
    err.status = res.status;
    throw err;
  }
  let payload;
  try {
    payload = await res.json();
  } catch {
    throw Error("模型服务未返回有效 JSON");
  }
  const content = payload?.choices?.[0]?.message?.content;
  const parsed = extractJsonObject(content);
  const patch = parsed.config && typeof parsed.config === "object" ? parsed.config : parsed;
  const next = validateConfig({ ...compactConfig(currentConfig), ...patch }, models);
  return {
    next,
    summary: typeof parsed.summary === "string" ? parsed.summary.slice(0, 300) : "模型返回了一份经过校验的视图配置",
    scope,
  };
}

export function previewConfigPatch(current, next, models) {
  const before = analyze(models, current);
  const after = analyze(models, next);
  const labels = {
    x: "横轴",
    y: "纵轴",
    log: "对数费用轴",
    families: "系列",
    providers: "厂商",
    subFamilies: "子系列",
    models: "型号",
    efforts: "思考档位",
    modelEfforts: "分型号线档位",
    maxCost: "费用上限",
    maxTime: "耗时上限(分)",
    minScore: "最低指数",
    only: "仅前沿",
    open: "开放权重",
    latestOnly: "仅最新代际",
    labels: "标签密度",
    line: "前沿线型",
    connections: "全量档位连线",
  };
  const changed = [];
  for (const k of Object.keys(labels)) {
    if (JSON.stringify(current[k]) !== JSON.stringify(next[k]))
      changed.push(`${labels[k]} → ${formatVal(next[k])}`);
  }
  return {
    changed: changed.length ? changed : ["样式或显示设置调整"],
    beforeCount: before.matched.length,
    afterCount: after.matched.length,
    beforeEdge: before.edge.length,
    afterEdge: after.edge.length,
  };
}

function formatVal(v) {
  if (Array.isArray(v)) return v.length ? v.join("、") : "不限";
  if (v === "" || v == null) return "不限";
  return String(v);
}

export function parsePastedConfig(text, models) {
  return configure(text, models);
}
