import { familyColors, colorFor } from "./brands.js";
import {
  EFFORT_ORDER,
  EFFORT_LABELS,
  compareVersions,
  effortLabel,
  effortRank,
  parseTaxonomy,
  versionTuple,
} from "./taxonomy.js";

export const axes = {
  cost: "单任务费用",
  apiCost: "API 原价费用",
  time: "单任务耗时",
  tokens: "Token 消耗",
  score: "智能指数",
};

export const axisUnits = {
  cost: "当前币种 / 任务",
  apiCost: "当前币种 / 任务（API）",
  time: "秒 / 任务",
  tokens: "Token / 任务",
  score: "AA 指数",
};

export const isCostAxis = (k) => k === "cost" || k === "apiCost";

export const currencySymbol = (currency = "USD") =>
  ({
    USD: "$",
    CNY: "¥",
    JPY: "¥",
    EUR: "€",
    GBP: "£",
    HKD: "HK$",
    KRW: "₩",
    SGD: "S$",
    AUD: "A$",
    CAD: "C$",
  }[currency] || `${currency} `);

export const axisUnitFor = (key, currency = "USD") => {
  if (key === "cost") return `${currency} / 任务`;
  if (key === "apiCost") return `${currency} / 任务（API）`;
  return axisUnits[key] || "";
};

export const tokenValue = (m, tokenMetric = "total") => {
  if (!m) return undefined;
  if (tokenMetric === "input") return Number.isFinite(m.inputTokens) ? m.inputTokens : undefined;
  if (tokenMetric === "output") return Number.isFinite(m.tokens?.output) ? m.tokens.output : undefined;
  if (tokenMetric === "reasoning") return Number.isFinite(m.tokens?.reasoning) ? m.tokens.reasoning : undefined;
  if (tokenMetric === "answer") return Number.isFinite(m.tokens?.answer) ? m.tokens.answer : undefined;
  return Number.isFinite(m.inputTokens) && Number.isFinite(m.tokens?.output)
    ? m.inputTokens + m.tokens.output
    : undefined;
};

export const metricOf = (m, key, s) => {
  if (!m) return undefined;
  if (key === "tokens") return tokenValue(m, s?.tokenMetric || "total");
  if (key === "apiCost") return m.apiCost === undefined ? m.cost : m.apiCost;
  return m[key];
};

export const axisDirection = (k) =>
  k === "score" ? "越高越好 ↑" : "越低越好 ←";

export const efforts = EFFORT_LABELS;

export const colors = {
  ...familyColors,
  其他: "#94a3b8",
};

export const group = (m) => m.family || m.provider || "其他";
export const effort = (m) => effortLabel(typeof m === "string" ? m : m?.effort);
export const effortIndex = (m) => effortRank(typeof m === "string" ? m : m?.effort);

export const money = (n) => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return "$0.00";
  if (n < 0.01) return "$" + n.toPrecision(2);
  if (n < 0.1) return "$" + n.toFixed(3);
  if (n < 10) return "$" + n.toFixed(2);
  return "$" + n.toFixed(n < 100 ? 2 : 0);
};

export const moneyIn = (n, currency = "USD") => {
  const sym = currencySymbol(currency);
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return sym + "0.00";
  if (n < 0.01) return sym + n.toPrecision(2);
  if (n < 0.1) return sym + n.toFixed(3);
  if (n < 10) return sym + n.toFixed(2);
  return sym + n.toFixed(n < 100 ? 2 : 0);
};

export const fmt = (k, n) => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (k === "score") return n.toFixed(1);
  if (isCostAxis(k)) return money(n);
  if (k === "tokens") return formatTokens(n) + " Token";
  if (n === 0) return "0 秒";
  return n < 60 ? Math.round(n) + " 秒" : (n / 60).toFixed(n < 600 ? 1 : 0) + " 分钟";
};

export const fmtAxis = (k, n, currency = "USD") => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (isCostAxis(k)) return moneyIn(n, currency);
  return fmt(k, n);
};

export const shortTime = (n) => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n < 60) return Math.round(n) + "s";
  return (n / 60).toFixed(n < 600 ? 1 : 0) + "m";
};

export const shortMoney = (n) => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return "$0";
  if (n < 0.01) return "$" + n.toFixed(4);
  if (n < 1) return "$" + n.toFixed(2);
  return "$" + (n < 10 ? n.toFixed(2) : n.toFixed(1));
};

export const formatTokens = (n) => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + "k";
  return Math.round(n) + "";
};

export const initial = {
  x: "cost",
  y: "score",
  log: true,
  providers: [],
  families: [],
  subFamilies: [],
  models: [],
  efforts: [],
  modelEfforts: {},
  hidden: [],
  pinned: [],
  query: "",
  minScore: "",
  maxCost: "",
  maxTime: "",
  only: false,
  open: false,
  latestOnly: false,
  line: "虚线",
  opacity: 85,
  frontierColor: "#2563eb",
  frontierWidth: 2.2,
  connections: false,
  effortLine: { on: true, color: "", width: 1.8, opacity: 68, dash: "实线" },
  genLine: { on: true, color: "", width: 1.6, opacity: 62, dash: "点线" },
  genConnections: false,
  labels: "智能",
  sizeByThird: false,
  sort: "score",
  tokenMetric: "total",
};

export const uniq = (a) => [...new Set(a)];
export const toggle = (list, v) =>
  list.includes(v) ? list.filter((s) => s !== v) : [...list, v];
export const better = (key, n) => (key === "score" ? -n : n);

const cloneInitial = () =>
  JSON.parse(JSON.stringify(initial));

const metaCache = new WeakMap();
export function metaFor(m) {
  if (metaCache.has(m)) return metaCache.get(m);
  const tax = m.subFamily
    ? {
        subFamily: m.subFamily,
        subKey: m.subKey || `${m.family}::${m.subFamily}`,
        generation: m.generation,
        version: m.version || versionTuple(m.model),
      }
    : (() => {
        const t = parseTaxonomy(m.provider, m.model, m.family);
        return {
          ...t,
          subKey: `${m.family || t.family}::${t.subFamily}`,
        };
      })();
  const meta = { ...tax, effortRank: effortRank(m.effort) };
  metaCache.set(m, meta);
  return meta;
}

function latestIds(models) {
  const best = new Map();
  for (const m of models) {
    const meta = metaFor(m);
    const key = `${m.provider}::${meta.subKey}`;
    const prev = best.get(key);
    if (!prev || compareVersions(meta.version, prev.version) > 0) best.set(key, m.id);
  }
  return new Set(best.values());
}

export function select(models, s) {
  const q = String(s.query || "").toLowerCase().trim();
  const latest = s.latestOnly ? latestIds(models) : null;
  const customEfforts = s.modelEfforts || {};
  return models.filter((m) => {
    const meta = metaFor(m);
    if (s.providers?.length && !s.providers.includes(m.provider)) return false;
    if (s.families?.length && !s.families.includes(m.family)) return false;
    if (s.subFamilies?.length && !s.subFamilies.includes(meta.subKey)) return false;
    if (s.models?.length && !s.models.includes(m.model)) return false;
    if (s.efforts?.length && !s.efforts.includes(m.effort)) return false;
    if (s.latestOnly && !latest.has(m.id)) return false;
    if (s.hidden?.includes(group(m))) return false;
    if (s.open && !m.open) return false;
    const specific = customEfforts[m.model];
    if (Array.isArray(specific) && specific.length && !specific.includes(m.effort))
      return false;
    if (
      q &&
      ![m.name, m.model, m.provider, m.family, meta.subFamily, effort(m)]
        .join(" ")
        .toLowerCase()
        .includes(q)
    )
      return false;
    if (s.minScore !== "" && s.minScore != null) {
      if (!(Number.isFinite(m.score) && m.score >= Number(s.minScore))) return false;
    }
    if (s.maxTime !== "" && s.maxTime != null) {
      if (!(Number.isFinite(m.time) && m.time <= Number(s.maxTime) * 60)) return false;
    }
    if (s.maxCost !== "" && s.maxCost != null) {
      if (!(Number.isFinite(m.cost) && m.cost >= 0 && m.cost <= Number(s.maxCost)))
        return false;
    }
    return true;
  });
}

export function frontier(items, x, y, tokenMetric = "total") {
  const tm = typeof tokenMetric === "string" ? tokenMetric : tokenMetric?.tokenMetric || "total";
  const val = (m, k) => (k === "tokens" ? tokenValue(m, tm) : k === "apiCost" ? m.apiCost === undefined ? m.cost : m.apiCost : m?.[k]);
  const valid = items.filter(
    (m) => Number.isFinite(val(m, x)) && Number.isFinite(val(m, y)),
  );
  return valid
    .filter(
      (a) =>
        !valid.some((b) => {
          const dx = better(x, val(b, x)) - better(x, val(a, x));
          const dy = better(y, val(b, y)) - better(y, val(a, y));
          return dx <= 0 && dy <= 0 && (dx < 0 || dy < 0);
        }),
    )
    .sort((a, b) => val(a, x) - val(b, x));
}

export function analyze(models, s) {
  const matched = select(models, s);
  const canPlot = (m) =>
    [s.x, s.y].every((k) => {
      const v = metricOf(m, k, s);
      return Number.isFinite(v) && (!isCostAxis(k) || !s.log || v > 0);
    });
  const eligible = matched.filter(canPlot);
  const edge = frontier(eligible, s.x, s.y, s.tokenMetric);
  const edgeIds = new Set(edge.map((m) => m.id));
  const plotted = s.only ? edge : eligible;
  const pinnedSet = new Set(s.pinned || []);
  const plottedIds = new Set(plotted.map((m) => m.id));
  const contextPoints = models.filter(
    (m) => pinnedSet.has(m.id) && !plottedIds.has(m.id) && canPlot(m),
  );
  const ranked = [...(s.only ? edge : matched)].sort((a, b) => {
    const av = metricOf(a, s.sort, s);
    const bv = metricOf(b, s.sort, s);
    if (!Number.isFinite(av)) return Number.isFinite(bv) ? 1 : 0;
    if (!Number.isFinite(bv)) return -1;
    return better(s.sort, av) - better(s.sort, bv);
  });
  return {
    matched,
    points: plotted,
    eligible,
    edge,
    edgeIds,
    contextPoints,
    ranked,
    excluded: matched.length - eligible.length,
  };
}

const dashOptions = ["虚线", "实线", "点线", "隐藏"];
const lineDashOptions = ["虚线", "实线", "点线"];

function validateLineStyle(value, fallback, label) {
  if (value == null || typeof value !== "object" || Array.isArray(value))
    throw Error(`${label} 线型格式无效`);
  const out = { ...fallback };
  const keys = ["on", "color", "width", "opacity", "dash"];
  for (const k of Object.keys(value)) {
    if (!keys.includes(k)) throw Error(`${label} 包含未知字段 ${k}`);
  }
  if ("on" in value) {
    if (typeof value.on !== "boolean") throw Error(`${label}.on 应为布尔值`);
    out.on = value.on;
  }
  if ("color" in value) {
    if (typeof value.color !== "string" || (value.color !== "" && !/^#[0-9a-f]{6}$/i.test(value.color)))
      throw Error(`${label}.color 颜色格式无效`);
    out.color = value.color;
  }
  for (const k of ["width", "opacity"]) {
    if (k in value) {
      const n = Number(value[k]);
      const max = k === "width" ? 8 : 100;
      const min = k === "width" ? 0.5 : 0;
      if (!Number.isFinite(n) || n < min || n > max) throw Error(`${label}.${k} 超出范围`);
      out[k] = n;
    }
  }
  if ("dash" in value) {
    if (!lineDashOptions.includes(value.dash)) throw Error(`${label}.dash 无效`);
    out.dash = value.dash;
  }
  return out;
}

export function validateConfig(input, models, opts = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("配置必须是 JSON 对象");
  if (!Object.keys(input).length) throw Error("配置为空");
  const s = cloneInitial();
  const allowed = {
    providers: uniq(models.map((m) => m.provider)),
    families: uniq(models.map((m) => m.family)),
    subFamilies: uniq(models.map((m) => metaFor(m).subKey)),
    models: uniq(models.map((m) => m.model)),
    efforts: uniq(models.map((m) => m.effort)),
  };
  const options = {
    x: Object.keys(axes),
    y: Object.keys(axes),
    sort: Object.keys(axes),
    labels: ["智能", "密集", "关闭"],
    line: dashOptions,
  };
  options.tokenMetric = ["total", "input", "output", "reasoning", "answer"];
  const booleans = [
    "log",
    "only",
    "open",
    "connections",
    "latestOnly",
    "sizeByThird",
  ];

  for (const [k, v] of Object.entries(input)) {
    if (!Object.hasOwn(initial, k)) throw Error("未知配置项 " + k);
    if (allowed[k]) {
      if (!Array.isArray(v) || v.some((t) => typeof t !== "string" || !allowed[k].includes(t)))
        throw Error("无效配置项 " + k);
      s[k] = uniq(v);
    } else if (k === "hidden" || k === "pinned") {
      if (!Array.isArray(v) || v.some((t) => typeof t !== "string")) throw Error("无效配置项 " + k);
      s[k] = uniq(v);
    } else if (k === "modelEfforts") {
      if (!v || typeof v !== "object" || Array.isArray(v)) throw Error("modelEfforts 应为对象");
      s.modelEfforts = {};
      for (const [model, list] of Object.entries(v)) {
        if (!allowed.models.includes(model) || !Array.isArray(list) || list.some((e) => !allowed.efforts.includes(e)))
          throw Error("无效的分型号档位配置 " + model);
        if (list.length) s.modelEfforts[model] = uniq(list);
      }
    } else if (options[k]) {
      if (!options[k].includes(v)) throw Error("无效配置项 " + k);
      s[k] = v;
    } else if (booleans.includes(k)) {
      if (typeof v !== "boolean") throw Error("无效配置项 " + k);
      s[k] = v;
    } else if (["minScore", "maxCost", "maxTime", "opacity", "frontierWidth"].includes(k)) {
      if (!(v === "" && k !== "opacity" && k !== "frontierWidth")) {
        if (
          (typeof v !== "number" && typeof v !== "string") ||
          v === "" ||
          !Number.isFinite(Number(v)) ||
          Number(v) < (k === "frontierWidth" ? 0.5 : 0) ||
          (k === "opacity" && Number(v) > 100) ||
          (k === "frontierWidth" && Number(v) > 8)
        )
          throw Error("数值范围无效 " + k);
        s[k] = v;
      } else s[k] = "";
    } else if (k === "query" || k === "frontierColor") {
      if (typeof v !== "string" || (k === "frontierColor" && !/^#[0-9a-f]{6}$/i.test(v)))
        throw Error("无效配置项 " + k);
      s[k] = v;
    } else if (k === "effortLine" || k === "genLine") {
      s[k] = validateLineStyle(v, initial[k], k);
    }
  }
  if (s.x === s.y) throw Error("横纵轴不能相同");
  if (opts.pricing === "api" && isCostAxis(s.x) && isCostAxis(s.y)) {
    throw Error("API 模式下当前费用与 API 费用轴不能成对使用");
  }
  return s;
}

export function compactConfig(s) {
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (JSON.stringify(v) !== JSON.stringify(initial[k])) out[k] = v;
  }
  return out;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseQuickFilter(input, models) {
  const q = String(input || "").trim();
  if (!q) throw Error("请输入筛选条件或 JSON");
  if (q.startsWith("{")) return configure(q, models);
  if (/^(重置|清空|全部|默认|reset|clear)$/i.test(q)) return cloneInitial();

  const lower = q.toLowerCase();
  const s = cloneInitial();
  const hasWord = (w) =>
    w.length >= 2 && new RegExp(`(^|[^a-z0-9])${escapeRe(w.toLowerCase())}($|[^a-z0-9])`, "i").test(q);

  s.providers = uniq(models.map((m) => m.provider)).filter(
    (v) => hasWord(v) || lower.includes(v.toLowerCase()),
  );
  const familyAliases = {
    GPT: ["gpt", "openai", "chatgpt"],
    Claude: ["claude", "anthropic"],
    Gemini: ["gemini", "google"],
    Qwen: ["qwen", "千问", "通义", "alibaba", "阿里"],
    DeepSeek: ["deepseek", "深度求索"],
    Kimi: ["kimi", "月之暗面"],
    Muse: ["muse", "meta"],
    Grok: ["grok", "xai"],
    GLM: ["glm", "智谱"],
  };
  s.families = uniq(models.map((m) => m.family)).filter((f) => {
    const aliases = familyAliases[f] || [f.toLowerCase()];
    return aliases.some((a) => (a.length <= 3 ? hasWord(a) : lower.includes(a))) || lower.includes(f.toLowerCase());
  });
  const subKeys = uniq(models.map((m) => metaFor(m).subKey));
  s.subFamilies = subKeys.filter((key) => {
    const sub = key.split("::")[1];
    return sub.length >= 3 && hasWord(sub);
  });
  const allModelNames = uniq(models.map((m) => m.model)).sort((a, b) => b.length - a.length);
  s.models = allModelNames.filter((n) => lower.includes(n.toLowerCase()));
  if (s.models.length) {
    s.families = uniq(
      models.filter((m) => s.models.includes(m.model)).map((m) => m.family),
    );
    s.providers = [];
  }
  s.efforts = Object.keys(EFFORT_LABELS).filter((v) => {
    if (v === "non-reasoning") return /non-reasoning|非推理/.test(lower);
    if (v === "reasoning") return /未知档位/.test(lower);
    if (v === "high") return /\bhigh\b|高思考/.test(lower) && !/xhigh/i.test(lower);
    if (v === "xhigh") return /\bxhigh\b|超高思考/i.test(lower);
    if (v === "max") return /\bmax\b/i.test(lower) && !/qwen4 max|savant max/i.test(lower);
    return new RegExp(`\\b${v}\\b`, "i").test(lower);
  });
  if (/全档位|所有档位|所有思考/.test(q)) s.efforts = [];
  s.maxCost =
    q.match(/(?:≤|<=|不超过|以内|以下|低于|小于|封顶|预算|费用|成本|max\s*cost|budget)\D{0,8}?\$?\s*(\d+(?:\.\d+)?)\s*(?:美元|刀|usd|块)?/i)?.[1] ??
    q.match(/\$\s*(\d+(?:\.\d+)?)\s*(?:以内|以下|封顶)/)?.[1] ??
    q.match(/(\d+(?:\.\d+)?)\s*(?:美元|刀)\s*(?:以内|以下|封顶)/)?.[1] ??
    "";
  s.minScore =
    q.match(/(?:≥|>=|至少|以上|起|最低分?|指数|得分|评分)\D{0,6}?(\d+(?:\.\d+)?)\s*分?(?!钟)/)?.[1] ??
    q.match(/(\d+(?:\.\d+)?)\s*分(?:以上|起)/)?.[1] ??
    "";
  const minMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:分钟|mins?)\D{0,5}/i);
  const secMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:秒|seconds?)\D{0,5}/i);
  s.maxTime = minMatch ? String(Number(minMatch[1])) : secMatch ? String(Number(secMatch[1]) / 60) : "";
  if (s.maxCost !== "" && !/(费用|成本|预算|\$|美元|成本|budget|cost)/i.test(q)) {
    const costPrefix = q.match(/(?:≤|<=)\s*\$?\s*(\d+(?:\.\d+)?)\s*(?:美元|刀)/);
    if (costPrefix) s.maxCost = costPrefix[1];
  }
  if (/耗时轴|时间轴/.test(q) || (/耗时|时间/.test(q) && s.maxCost === "")) s.x = "time";
  if (/费用轴|成本轴/.test(q)) s.x = "cost";
  if (/线性/.test(q)) s.log = false;
  if (/只.*前沿|仅前沿|帕累托/.test(q)) s.only = true;
  if (/开放权重|开源/.test(q)) s.open = true;
  if (/最新一代|最新代际|仅最新/.test(q)) s.latestOnly = true;

  const recognized =
    s.providers.length ||
    s.families.length ||
    s.subFamilies.length ||
    s.models.length ||
    s.efforts.length ||
    s.maxCost !== "" ||
    s.minScore !== "" ||
    s.maxTime !== "" ||
    s.only ||
    s.open ||
    s.latestOnly ||
    s.x !== initial.x ||
    !s.log;
  if (!recognized) throw Error("未识别条件，请参考示例或粘贴 JSON");
  return s;
}

export function configure(input, models) {
  const str = typeof input === "string" ? input.trim() : input;
  if (typeof str !== "string") return validateConfig(str, models);
  if (!str) throw Error("配置为空");
  if (str.startsWith("{")) {
    let obj;
    try {
      obj = JSON.parse(str);
    } catch {
      throw Error("JSON 格式错误，请检查括号与引号");
    }
    return validateConfig(obj, models);
  }
  return parseQuickFilter(str, models);
}

export function presets(models, key) {
  const base = cloneInitial();
  if (key === "all") return base;
  if (key === "frontier") return { ...base, only: true };
  if (key === "gpt")
    return {
      ...base,
      families: models.some((m) => m.family === "GPT") ? ["GPT"] : [],
      connections: true,
    };
  if (key === "budget")
    return { ...base, maxCost: "1", maxTime: "10", minScore: "40", sort: "score" };
  return base;
}

export function lineDash(dash, scale = 1) {
  if (dash === "虚线") return `${6 * scale} ${4 * scale}`;
  if (dash === "点线") return `1.5 ${4.5 * scale}`;
  return "";
}

export { colorFor };
