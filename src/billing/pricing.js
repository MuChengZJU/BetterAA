import { EFFORT_LABELS } from "./taxonomy.js";
import { analyze as analyzePool, axes, initial, select as selectModels, tokenValue, uniq, validateConfig } from "./core.js";
import { profileExample, profileSchema, PROMPT_TEMPLATE } from "./profileData.js";

export { profileExample, profileSchema };

export const PLAN_PROVIDERS = ["OpenAI", "Anthropic", "Google"];
export const PRICING_MODES = ["api", "full", "personal"];
export const UNMATCHED_MODES = ["api", "hide"];
export const TOKEN_METRICS = ["total", "input", "output", "reasoning", "answer"];
export const AXIS_KEYS = ["score", "cost", "apiCost", "time", "tokens"];
export const AXIS_LABELS = {
  score: "智能指数",
  cost: "当前费用",
  apiCost: "API 原价费用",
  time: "耗时",
  tokens: "Token 消耗",
};
export const TOKEN_METRIC_LABELS = {
  total: "总 Token（输入 + 总输出）",
  input: "输入 Token",
  output: "输出 Token（含思考）",
  reasoning: "思考 Token",
  answer: "回答 Token",
};
export const MODE_LABELS = { api: "API 原价", full: "订阅用满", personal: "个人实际" };

export const DEFAULT_PROFILE = Object.freeze({
  version: 1,
  currency: "USD",
  usdToCurrency: 1,
  pricing: "api",
  unmatched: "api",
  plans: [],
});

export function cloneProfile(profile) {
  return JSON.parse(JSON.stringify(profile || DEFAULT_PROFILE));
}

export class ProfileValidationError extends Error {
  constructor(message, path = "", candidates = null) {
    super(path ? `${path}：${message}` : message);
    this.name = "ProfileValidationError";
    this.field = path || "(root)";
    this.reason = message;
    this.candidates = candidates || null;
  }

  toSafePayload() {
    return {
      field: this.field,
      error: this.reason,
      ...(this.candidates ? { validCandidates: this.candidates } : {}),
      hint: "请只修正该字段，保持合法 v1 JSON 格式，不要加入额外字段或凭据。",
    };
  }
}

const CREDENTIAL_KEYS = new Set([
  "apikey", "key", "token", "tokens", "accesstoken", "refreshtoken", "idtoken",
  "secret", "clientsecret", "password", "passwd", "authorization", "cookie",
  "cookies", "credential", "credentials", "privatekey", "sessionkey", "sessiontoken",
  "accountid", "bearer",
]);
const DANGEROUS_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const normKey = (k) => String(k).toLowerCase().replace(/[-_\s]/g, "");

function checkSafeKey(key, path) {
  if (DANGEROUS_KEYS.has(key)) throw new ProfileValidationError("包含危险原型键，已拒绝", path);
  if (CREDENTIAL_KEYS.has(normKey(key))) {
    throw new ProfileValidationError("禁止携带密钥、令牌、账户标识或 Cookie 字段", path);
  }
}

export function strictParseJson(text) {
  if (typeof text !== "string") throw new ProfileValidationError("配置内容必须是 JSON 文本", "");
  let str = text.trim();
  const fence = str.match(/^```(?:json)?\s*\n([\s\S]*?)\n?```$/i);
  if (fence) str = fence[1].trim();
  let pos = 0;

  const fail = (msg) => {
    throw new ProfileValidationError(msg, `$ (字符位置 ${pos})`);
  };
  const ws = () => { while (pos < str.length && /\s/.test(str[pos])) pos++; };

  const parseValue = (path) => {
    ws();
    if (pos >= str.length) fail("JSON 意外结束");
    const ch = str[pos];
    if (ch === "{") return parseObject(path);
    if (ch === "[") return parseArray(path);
    if (ch === '"') return parseString();
    if (str.startsWith("true", pos)) { pos += 4; return true; }
    if (str.startsWith("false", pos)) { pos += 5; return false; }
    if (str.startsWith("null", pos)) { pos += 4; return null; }
    return parseNumber();
  };

  const parseString = () => {
    if (str[pos] !== '"') fail("字符串必须使用双引号");
    pos++;
    let out = "";
    while (pos < str.length) {
      const c = str[pos++];
      if (c === '"') return out;
      if (c.charCodeAt(0) < 0x20) fail("字符串包含未转义的控制字符");
      if (c === "\\") {
        if (pos >= str.length) fail("字符串转义不完整");
        const e = str[pos++];
        if (e === '"' || e === "\\" || e === "/") out += e;
        else if (e === "b") out += "\b";
        else if (e === "f") out += "\f";
        else if (e === "n") out += "\n";
        else if (e === "r") out += "\r";
        else if (e === "t") out += "\t";
        else if (e === "u") {
          const hex = str.slice(pos, pos + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("Unicode 转义无效");
          pos += 4;
          out += String.fromCharCode(parseInt(hex, 16));
        } else fail(`无效转义 \\${e}`);
      } else out += c;
    }
    return fail("字符串未闭合");
  };

  const parseNumber = () => {
    const start = pos;
    if (str[pos] === "-") pos++;
    if (str[pos] === "0") pos++;
    else if (str[pos] >= "1" && str[pos] <= "9") { while (str[pos] >= "0" && str[pos] <= "9") pos++; }
    else fail("无效数值（金额必须使用 JSON 数字，不能带币种符号或引号）");
    if (str[pos] === ".") {
      pos++;
      if (!(str[pos] >= "0" && str[pos] <= "9")) fail("小数点后的数字缺失");
      while (str[pos] >= "0" && str[pos] <= "9") pos++;
    }
    if (str[pos] === "e" || str[pos] === "E") {
      pos++;
      if (str[pos] === "+" || str[pos] === "-") pos++;
      if (!(str[pos] >= "0" && str[pos] <= "9")) fail("指数格式无效");
      while (str[pos] >= "0" && str[pos] <= "9") pos++;
    }
    const token = str.slice(start, pos);
    const n = Number(token);
    if (!Number.isFinite(n)) fail(`数值非有限（${token}），已拒绝`);
    return n;
  };

  const parseObject = (path) => {
    pos++;
    const obj = {};
    ws();
    if (str[pos] === "}") { pos++; return obj; }
    while (true) {
      ws();
      if (str[pos] !== '"') fail("对象键必须是双引号字符串");
      const key = parseString();
      const keyPath = path ? `${path}.${key}` : key;
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        throw new ProfileValidationError(`重复键 "${key}" 已拒绝`, keyPath);
      }
      checkSafeKey(key, keyPath);
      ws();
      if (str[pos] !== ":") fail(`字段 ${key} 后缺少冒号`);
      pos++;
      obj[key] = parseValue(keyPath);
      ws();
      if (str[pos] === ",") { pos++; continue; }
      if (str[pos] === "}") { pos++; return obj; }
      fail("对象缺少逗号或右花括号");
    }
  };

  const parseArray = (path) => {
    pos++;
    const arr = [];
    ws();
    if (str[pos] === "]") { pos++; return arr; }
    while (true) {
      arr.push(parseValue(`${path}[${arr.length}]`));
      ws();
      if (str[pos] === ",") { pos++; continue; }
      if (str[pos] === "]") { pos++; return arr; }
      fail("数组缺少逗号或右中括号");
    }
  };

  ws();
  const root = parseValue("");
  ws();
  if (pos !== str.length) fail("只接受单个 JSON 对象，末尾存在多余内容");
  if (!root || typeof root !== "object" || Array.isArray(root)) {
    throw new ProfileValidationError("根节点必须是 JSON 对象", "(root)");
  }
  return root;
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function checkKeys(obj, allowed, path) {
  if (!isObj(obj)) throw new ProfileValidationError("应为 JSON 对象", path || "(root)");
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) throw new ProfileValidationError(`未知字段 "${k}"（不允许附加字段）`, path ? `${path}.${k}` : k, allowed);
  }
}

function reqNum(obj, key, path, { min = 0, max = Infinity, exclusiveMin = false, required = true } = {}) {
  if (!(key in obj)) {
    if (required) throw new ProfileValidationError("缺少必填字段", `${path}.${key}`);
    return undefined;
  }
  const v = obj[key];
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new ProfileValidationError("必须是 JSON 数字（不能是字符串、货币符号或 null）", `${path}.${key}`);
  }
  const bad = exclusiveMin ? v <= min : v < min;
  if (bad || v > max) {
    throw new ProfileValidationError(
      exclusiveMin ? `必须大于 ${min}${max < Infinity ? ` 且不超过 ${max}` : ""}` : `必须在 [${min}, ${max}] 范围内`,
      `${path}.${key}`,
    );
  }
  return v;
}

function checkStr(v, path, { pattern = /\S/, label = "非空字符串" } = {}) {
  if (typeof v !== "string" || !pattern.test(v)) throw new ProfileValidationError(`应为${label}`, path);
  return v;
}

function checkDate(v, path) {
  checkStr(v, path);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ProfileValidationError("日期格式必须为 YYYY-MM-DD", path);
  const d = new Date(v + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    throw new ProfileValidationError("无效的日历日期", path);
  }
  return v;
}

function checkUniqueStrArray(v, path, { minItems = 0, catalogSet = null, candidatesLabel = null } = {}) {
  if (!Array.isArray(v)) throw new ProfileValidationError("应为字符串数组", path);
  if (v.length < minItems) throw new ProfileValidationError(`数组至少需要 ${minItems} 项`, path);
  const seen = new Set();
  v.forEach((item, i) => {
    checkStr(item, `${path}[${i}]`);
    if (seen.has(item)) throw new ProfileValidationError(`数组项 "${item}" 重复（要求唯一）`, `${path}[${i}]`);
    seen.add(item);
    if (catalogSet && !catalogSet.has(item)) {
      throw new ProfileValidationError(`"${item}" 不在当前目录中`, `${path}[${i}]`, candidatesLabel || [...catalogSet].slice(0, 40));
    }
  });
  return [...v];
}

function validIsoCurrency(cur, path) {
  if (typeof cur !== "string" || !/^[A-Z]{3}$/.test(cur)) {
    throw new ProfileValidationError("币种必须是三位大写 ISO 4217 代码（如 CNY、USD）", path);
  }
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency: cur });
  } catch {
    throw new ProfileValidationError(`"${cur}" 不是有效的 ISO 4217 货币代码`, path);
  }
  return cur;
}

const ROOT_KEYS = ["version", "currency", "usdToCurrency", "pricing", "unmatched", "plans", "view"];
const PLAN_KEYS = ["provider", "name", "monthlyPrice", "utilization", "coveredModels", "monthlyApiEquivalent", "costFactor", "overrides", "source", "asOf"];
const OVERRIDE_KEYS = ["model", "effort", "monthlyApiEquivalent", "costFactor", "taskCost", "source", "asOf"];
const VIEW_KEYS = [
  "x", "y", "sort", "families", "models", "efforts", "hidden", "pinnedIds",
  "log", "connections", "open", "only", "maxCost", "maxTime", "minScore", "query",
  "labels", "opacity", "line", "tokenMetric",
];

export function isLegacyViewObject(obj) {
  if (!isObj(obj)) return false;
  if ("version" in obj || "plans" in obj || "pricing" in obj || "currency" in obj || "usdToCurrency" in obj || "unmatched" in obj) return false;
  if (obj.kind === "view" && isObj(obj.config)) return true;
  const legacyKeys = Object.keys(initial);
  return Object.keys(obj).some((k) => legacyKeys.includes(k));
}

export function validateProfileV1(input, models) {
  checkKeys(input, ROOT_KEYS, "");
  for (const k of ["version", "currency", "usdToCurrency", "pricing", "unmatched", "plans"]) {
    if (!(k in input)) throw new ProfileValidationError("缺少根必填字段", k);
  }
  if (input.version !== 1) {
    throw new ProfileValidationError(`不支持的配置版本 ${JSON.stringify(input.version)}（仅支持 version: 1）`, "version", [1]);
  }
  const currency = validIsoCurrency(input.currency, "currency");
  const usdToCurrency = reqNum(input, "usdToCurrency", "", { min: 0, exclusiveMin: true });
  if (currency === "USD" && usdToCurrency !== 1) {
    throw new ProfileValidationError("currency 为 USD 时 usdToCurrency 必须为 1", "usdToCurrency", [1]);
  }
  if (!PRICING_MODES.includes(input.pricing)) {
    throw new ProfileValidationError("计价模式无效", "pricing", PRICING_MODES);
  }
  if (!UNMATCHED_MODES.includes(input.unmatched)) {
    throw new ProfileValidationError("未配套餐策略无效", "unmatched", UNMATCHED_MODES);
  }
  if (!Array.isArray(input.plans)) throw new ProfileValidationError("plans 必须是数组（可为空数组）", "plans");

  const catalog = {
    providers: new Set(models.map((m) => m.provider)),
    families: new Set(models.map((m) => m.family)),
    models: new Set(models.map((m) => m.model)),
    efforts: new Set(models.map((m) => m.effort)),
    ids: new Set(models.map((m) => m.id)),
  };
  const modelByName = new Map();
  for (const m of models) if (!modelByName.has(m.model)) modelByName.set(m.model, m);

  const seenProviders = new Set();
  const cleanPlans = input.plans.map((p, pi) => {
    const path = `plans[${pi}]`;
    checkKeys(p, PLAN_KEYS, path);
    if (!("provider" in p)) throw new ProfileValidationError("缺少 provider", `${path}.provider`, PLAN_PROVIDERS);
    if (!PLAN_PROVIDERS.includes(p.provider)) {
      throw new ProfileValidationError(`首版套餐厂商仅支持 ${PLAN_PROVIDERS.join("、")}`, `${path}.provider`, PLAN_PROVIDERS);
    }
    if (seenProviders.has(p.provider)) {
      throw new ProfileValidationError(`厂商 ${p.provider} 出现重复套餐；同厂商对比不同实付价请保存为两套方案切换`, `${path}.provider`);
    }
    seenProviders.add(p.provider);
    if (!("name" in p)) throw new ProfileValidationError("缺少套餐名称 name", `${path}.name`);
    const name = checkStr(p.name, `${path}.name`, { label: "非空套餐名称" });

    const out = { provider: p.provider, name };
    const monthlyPrice = reqNum(p, "monthlyPrice", path, { min: 0, required: false });
    if (monthlyPrice !== undefined) out.monthlyPrice = monthlyPrice;
    const utilization = reqNum(p, "utilization", path, { min: 0, max: 1, exclusiveMin: true, required: false });
    if (utilization !== undefined) out.utilization = utilization;
    const monthlyApiEquivalent = reqNum(p, "monthlyApiEquivalent", path, { min: 0, exclusiveMin: true, required: false });
    if (monthlyApiEquivalent !== undefined) out.monthlyApiEquivalent = monthlyApiEquivalent;
    const costFactor = reqNum(p, "costFactor", path, { min: 0, required: false });
    if (costFactor !== undefined) out.costFactor = costFactor;

    const hasCovered = "coveredModels" in p;
    const hasDefaultValue = "monthlyApiEquivalent" in p || "costFactor" in p;
    if (hasCovered || hasDefaultValue) {
      if (!hasCovered || !hasDefaultValue) {
        throw new ProfileValidationError(
          "套餐默认规则需同时给出非空 coveredModels，且 monthlyApiEquivalent 与 costFactor 二选一",
          `${path}.coveredModels`,
        );
      }
      if ("monthlyApiEquivalent" in p && "costFactor" in p) {
        throw new ProfileValidationError("同一规则只能选 monthlyApiEquivalent、costFactor 之一，不能同时填写", path);
      }
      out.coveredModels = checkUniqueStrArray(p.coveredModels, `${path}.coveredModels`, { minItems: 1 });
      for (const mName of out.coveredModels) {
        const cm = modelByName.get(mName);
        if (cm.provider !== p.provider) {
          throw new ProfileValidationError(`型号 "${mName}" 属于 ${cm.provider}，不属于套餐厂商 ${p.provider}`, `${path}.coveredModels`, models.filter((m) => m.provider === p.provider).map((m) => m.model));
        }
      }
      out.coveredModels = uniq(out.coveredModels);
      if (out.monthlyApiEquivalent !== undefined && out.monthlyPrice === undefined) {
        throw new ProfileValidationError("使用月等值规则时必须在套餐层给出本币 monthlyPrice", `${path}.monthlyPrice`);
      }
    } else if (!("overrides" in p)) {
      throw new ProfileValidationError("没有默认规则的套餐必须提供非空 overrides 数组", `${path}.overrides`);
    }

    if ("overrides" in p) {
      if (!Array.isArray(p.overrides) || !p.overrides.length) {
        throw new ProfileValidationError("overrides 若提供必须是非空数组", `${path}.overrides`);
      }
      const seenTargets = new Map();
      out.overrides = p.overrides.map((o, oi) => {
        const op = `${path}.overrides[${oi}]`;
        checkKeys(o, OVERRIDE_KEYS, op);
        if (!("model" in o)) throw new ProfileValidationError("缺少 model", `${op}.model`);
        const model = checkStr(o.model, `${op}.model`);
        const cm = modelByName.get(model);
        if (!cm) {
          throw new ProfileValidationError(`型号 "${model}" 不在目录中（必须逐字匹配）`, `${op}.model`, [...catalog.models].slice(0, 40));
        }
        if (cm.provider !== p.provider) {
          throw new ProfileValidationError(`型号 "${model}" 属于 ${cm.provider}，与套餐厂商 ${p.provider} 不一致`, `${op}.model`);
        }
        const co = { model };
        if ("effort" in o) {
          const effort = checkStr(o.effort, `${op}.effort`);
          const validEfforts = uniq(models.filter((m) => m.model === model).map((m) => m.effort));
          if (!validEfforts.includes(effort)) {
            throw new ProfileValidationError(
              `档位 "${effort}" 在型号 ${model} 下不存在`,
              `${op}.effort`,
              validEfforts.map((e) => ({ effort: e, label: EFFORT_LABELS[e] || e })),
            );
          }
          co.effort = effort;
        }
        const ruleFields = ["monthlyApiEquivalent", "costFactor", "taskCost"].filter((k) => k in o);
        if (ruleFields.length !== 1) {
          throw new ProfileValidationError(
            ruleFields.length ? "同一条 override 规则只能选 monthlyApiEquivalent、costFactor、taskCost 之一" : "缺少计价字段（三选一）",
            op,
            ["monthlyApiEquivalent", "costFactor", "taskCost"],
          );
        }
        const rf = ruleFields[0];
        co[rf] = reqNum(o, rf, op, { min: 0, exclusiveMin: rf === "monthlyApiEquivalent" });
        if (rf === "taskCost" && !co.effort) {
          throw new ProfileValidationError("taskCost（固定单价）必须指定档位 effort", `${op}.effort`);
        }
        if (rf === "monthlyApiEquivalent" && out.monthlyPrice === undefined) {
          throw new ProfileValidationError("override 使用月等值规则时必须在套餐层给出本币 monthlyPrice", `${path}.monthlyPrice`);
        }
        if ("source" in o) co.source = checkStr(o.source, `${op}.source`);
        if ("asOf" in o) co.asOf = checkDate(o.asOf, `${op}.asOf`);

        const targetKey = `${co.model}::${co.effort || "*"}`;
        if (seenTargets.has(targetKey)) {
          throw new ProfileValidationError("同优先级重复目标规则（同型号同档位重复），存在歧义已拒绝", `${op}.model`);
        }
        seenTargets.set(targetKey, op);
        return co;
      });
    }

    if ("source" in p) out.source = checkStr(p.source, `${path}.source`);
    if ("asOf" in p) out.asOf = checkDate(p.asOf, `${path}.asOf`);
    return out;
  });

  const profile = { version: 1, currency, usdToCurrency, pricing: input.pricing, unmatched: input.unmatched, plans: cleanPlans };

  let view = null;
  let s = null;
  if ("view" in input) {
    view = input.view;
    checkKeys(view, VIEW_KEYS, "view");
    const vs = JSON.parse(JSON.stringify(initial));
    const enumFields = {
      x: AXIS_KEYS, y: AXIS_KEYS, sort: AXIS_KEYS,
      labels: ["智能", "密集", "关闭"], line: ["实线", "虚线", "点线", "隐藏"],
      tokenMetric: TOKEN_METRICS,
    };
    for (const [k, opts] of Object.entries(enumFields)) {
      if (k in view) {
        if (!opts.includes(view[k])) throw new ProfileValidationError(`无效枚举值 ${JSON.stringify(view[k])}`, `view.${k}`, opts);
        vs[k] = view[k];
      }
    }
    for (const b of ["log", "only", "open", "connections"]) {
      if (b in view) {
        if (typeof view[b] !== "boolean") throw new ProfileValidationError("应为布尔值 true 或 false", `view.${b}`);
        vs[b] = view[b];
      }
    }
    for (const n of ["maxCost", "maxTime", "minScore"]) {
      if (n in view) vs[n] = String(reqNum(view, n, "view", { min: 0 }));
    }
    if ("opacity" in view) vs.opacity = reqNum(view, "opacity", "view", { min: 0, max: 100 });
    if ("query" in view) {
      if (typeof view.query !== "string") throw new ProfileValidationError("query 应为字符串", "view.query");
      vs.query = view.query;
    }
    for (const arrKey of ["families", "models", "efforts", "hidden"]) {
      if (arrKey in view) {
        vs[arrKey] = checkUniqueStrArray(view[arrKey], `view.${arrKey}`, {
          catalogSet: arrKey === "hidden" ? catalog.families : arrKey === "families" ? catalog.families : arrKey === "models" ? catalog.models : arrKey === "efforts" ? catalog.efforts : null,
        });
      }
    }
    if ("pinnedIds" in view) {
      vs.pinned = checkUniqueStrArray(view.pinnedIds, "view.pinnedIds", { catalogSet: catalog.ids });
    }
    if (vs.x === vs.y) throw new ProfileValidationError("横轴 x 与纵轴 y 不能相同", "view.y", AXIS_KEYS.filter((k) => k !== vs.x));
    if (profile.pricing === "api" && isCostPair(vs.x, vs.y)) {
      throw new ProfileValidationError("API 原价模式下当前费用与 API 费用语义相同，不能同时作为 X/Y 一对轴", "view.x", AXIS_KEYS.filter((k) => !isCostAxisKey(k)));
    }
    s = vs;
  }
  return { profile, view, s };
}

const isCostPair = (x, y) => (x === "cost" && y === "apiCost") || (x === "apiCost" && y === "cost");
const isCostAxisKey = (k) => k === "cost" || k === "apiCost";

export function viewFromS(s) {
  const out = {
    x: s.x,
    y: s.y,
    log: !!s.log,
    families: [...(s.families || [])],
    models: [...(s.models || [])],
    efforts: [...(s.efforts || [])],
    hidden: [...(s.hidden || [])],
    open: !!s.open,
    only: !!s.only,
    pinnedIds: [...(s.pinned || [])],
    sort: s.sort || "score",
    tokenMetric: s.tokenMetric || "total",
    line: s.line || "虚线",
    opacity: Number(s.opacity ?? 85),
    connections: !!s.connections,
    labels: s.labels || "智能",
    query: String(s.query || ""),
  };
  for (const k of ["maxCost", "maxTime", "minScore"]) {
    if (s[k] !== "" && s[k] != null && Number.isFinite(Number(s[k]))) out[k] = Number(s[k]);
  }
  return out;
}

export function buildV1Export(profile, s, models) {
  const v = {
    version: 1,
    currency: profile.currency,
    usdToCurrency: profile.usdToCurrency,
    pricing: profile.pricing,
    unmatched: profile.unmatched,
    plans: JSON.parse(JSON.stringify(profile.plans || [])),
    ...(s ? { view: viewFromS(s) } : {}),
  };
  const checked = models?.length ? validateProfileV1(v, models) : null;
  if (checked) {
    if (s && checked.s) return { ...v, view: viewFromS(checked.s) };
    return v;
  }
  return v;
}

export function validateV1Object(obj, models) {
  const { profile, s } = validateProfileV1(obj, models);
  if (s) validateConfig(s, models, { pricing: profile.pricing });
  return { profile, s };
}

export function parseProfileInput(input, models, currentS) {
  const obj = typeof input === "string" ? strictParseJson(input) : input;
  if (!isObj(obj)) throw new ProfileValidationError("根节点必须是单个 JSON 对象", "(root)");
  for (const k of Object.keys(obj)) checkSafeKey(k, k);

  const hasV1Marker = "version" in obj || "plans" in obj || "pricing" in obj || "currency" in obj || "usdToCurrency" in obj || "unmatched" in obj;
  if (!hasV1Marker && isLegacyViewObject(obj)) {
    const cfg = obj.kind === "view" && obj.config ? obj.config : obj;
    const s = validateConfig(cfg, models, { pricing: "api" });
    return {
      kind: "legacy",
      s,
      profilePatch: { currency: "USD", usdToCurrency: 1, pricing: "api", unmatched: "api" },
      warnings: [],
    };
  }
  if (!("version" in obj)) {
    throw new ProfileValidationError("套餐或配置文件缺少 version: 1 字段（不能按旧版平铺视图导入）", "version", [1]);
  }
  const { profile, s: viewS } = validateProfileV1(obj, models);
  const s = viewS || JSON.parse(JSON.stringify(currentS || initial));
  if (s.x === s.y) throw new ProfileValidationError("横纵轴相同", "view.y", AXIS_KEYS.filter((k) => k !== s.x));
  if (profile.pricing === "api" && isCostPair(s.x, s.y)) {
    throw new ProfileValidationError("API 模式下 cost 与 apiCost 不能成对作为横纵轴", "view.x", AXIS_KEYS.filter((k) => !isCostAxisKey(k)));
  }
  validateConfig(s, models, { pricing: profile.pricing });
  return { kind: "v1", profile, s, viewProvided: "view" in obj, warnings: [] };
}

function findRuleForModel(plan, m) {
  if (!plan) return null;
  const overrides = plan.overrides || [];
  const exact = overrides.find((o) => o.model === m.model && o.effort && o.effort === m.effort);
  if (exact) return { rule: exact, level: "model-effort" };
  const modelRule = overrides.find((o) => o.model === m.model && !o.effort);
  if (modelRule) return { rule: modelRule, level: "model" };
  if (plan.coveredModels?.includes(m.model) && (plan.monthlyApiEquivalent != null || plan.costFactor != null)) {
    return { rule: plan, level: "default" };
  }
  return null;
}

const LEVEL_LABELS = {
  "model-effort": "型号+档位覆盖",
  model: "型号覆盖",
  default: "套餐默认范围",
};

export function applyPricing(models, profile, s = initial) {
  const prof = profile || DEFAULT_PROFILE;
  const R = Number.isFinite(prof.usdToCurrency) ? prof.usdToCurrency : 1;
  const subMode = prof.pricing !== "api";
  const plansByProvider = new Map((prof.plans || []).map((p) => [p.provider, p]));
  void s;

  return models.map((m) => {
    const usdCost = Number.isFinite(m.cost) ? m.cost : null;
    const apiCost = usdCost == null ? null : usdCost * R;
    let cost = apiCost;
    let priceInfo;
    const plan = plansByProvider.get(m.provider);
    const hit = subMode ? findRuleForModel(plan, m) : null;

    if (!subMode) {
      priceInfo = {
        coverage: "api",
        hidden: false,
        ruleType: "api",
        tag: "API 原价",
        levelLabel: "",
        planName: "",
        source: "",
        asOf: null,
        fixed: false,
      };
    } else if (!hit) {
      priceInfo = {
        coverage: "fallback",
        hidden: prof.unmatched === "hide",
        ruleType: "unmatched",
        tag: prof.unmatched === "hide" ? "未配套餐（已隐藏）" : "API 回退",
        levelLabel: "未命中套餐",
        planName: "",
        source: "",
        asOf: null,
        fixed: false,
      };
      cost = apiCost;
    } else {
      const { rule, level } = hit;
      let ruleType = null;
      let tag = "";
      let fixed = false;
      if (rule.taskCost != null) {
        cost = rule.taskCost;
        ruleType = "taskCost";
        tag = "固定单价";
        fixed = true;
      } else if (rule.costFactor != null) {
        cost = usdCost == null ? null : usdCost * rule.costFactor;
        ruleType = "costFactor";
        tag = "固定换算";
        fixed = true;
      } else {
        const V = rule.monthlyApiEquivalent;
        const P = plan.monthlyPrice;
        const u = plan.utilization ?? 1;
        cost = usdCost == null ? null : prof.pricing === "full" ? (usdCost * P) / V : (usdCost * P) / (V * u);
        ruleType = "monthly";
        tag = prof.pricing === "full" ? "订阅用满" : "个人实际";
      }
      if (!Number.isFinite(cost)) cost = null;
      priceInfo = {
        coverage: "plan",
        hidden: false,
        ruleType,
        tag,
        levelLabel: LEVEL_LABELS[level] || level,
        planName: plan.name,
        source: rule.source || plan.source || "",
        asOf: rule.asOf || plan.asOf || null,
        fixed,
        utilization: ruleType === "monthly" ? plan.utilization ?? 1 : undefined,
      };
    }

    return {
      ...m,
      usdCost,
      apiCost,
      cost,
      priceInfo,
    };
  });
}

export function candidatePool(pricedModels) {
  return pricedModels.filter((m) => !m.priceInfo?.hidden);
}

export function summarizePricing(pricedModels, profile) {
  const sub = profile?.pricing !== "api";
  const s = { total: pricedModels.length, kept: 0, hit: 0, fallback: 0, hidden: 0, api: 0 };
  for (const m of pricedModels) {
    const pi = m.priceInfo || {};
    if (pi.hidden && sub) { s.hidden++; continue; }
    s.kept++;
    if (pi.coverage === "plan") s.hit++;
    else if (sub && pi.coverage === "fallback") s.fallback++;
    else s.api++;
  }
  return s;
}

export function findStaleRules(profile, models) {
  const issues = [];
  (profile?.plans || []).forEach((p, pi) => {
    (p.coveredModels || []).forEach((name) => {
      if (!models.some((m) => m.provider === p.provider && m.model === name)) {
        issues.push({ path: `plans[${pi}].coveredModels`, model: name, effort: null, message: `型号 ${name} 已不在当前目录，对应默认覆盖已自动停用（不跨版本改名映射）` });
      }
    });
    (p.overrides || []).forEach((o, oi) => {
      const found = models.some((m) => m.provider === p.provider && m.model === o.model && (!o.effort || m.effort === o.effort));
      if (!found) {
        issues.push({ path: `plans[${pi}].overrides[${oi}]`, model: o.model, effort: o.effort || null, message: `型号/档位 ${o.model}${o.effort ? ` (${o.effort})` : ""} 已不在当前目录，该规则已自动停用` });
      }
    });
  });
  return issues;
}

const VIEW_DIFF_LABELS = {
  families: "系列", models: "型号", efforts: "档位", hidden: "图例隐藏", pinnedIds: "固定点",
  x: "横轴", y: "纵轴", sort: "排序", log: "对数轴", only: "仅前沿", open: "开放权重",
  connections: "档位连线", maxCost: "预算上限", maxTime: "耗时上限(分钟)", minScore: "最低指数",
  labels: "标签密度", opacity: "前沿透明度", line: "前沿线型", tokenMetric: "Token 口径", query: "搜索词",
};

export function previewProfileChange(input, models, currentS, currentProfile) {
  const parsed = parseProfileInput(input, models, currentS);
  const nextProfile = parsed.kind === "legacy"
    ? { ...cloneProfile(currentProfile || DEFAULT_PROFILE), ...parsed.profilePatch }
    : parsed.profile;
  const nextS = parsed.s;
  const pricedAll = applyPricing(models, nextProfile, nextS);
  const pool = candidatePool(pricedAll);
  const analysis = analyzePool(pool, nextS);
  const viewScopedPriced = selectModels(pricedAll, nextS);
  const stats = summarizePricing(viewScopedPriced, nextProfile);

  const beforeView = viewFromS(currentS || initial);
  const afterView = viewFromS(nextS);
  const changedView = [];
  for (const k of Object.keys(afterView)) {
    if (JSON.stringify(beforeView[k]) !== JSON.stringify(afterView[k])) {
      changedView.push({ key: k, label: VIEW_DIFF_LABELS[k] || k, from: beforeView[k], to: afterView[k] });
    }
  }

  const warnings = [];
  if (nextProfile.pricing !== "api" && stats.hit === 0) {
    warnings.push("当前套餐规则在目录与视图条件下 0 命中；可预览，建议检查厂商、型号与档位拼写或默认覆盖范围。");
  }
  if (analysis.points.length === 0) {
    warnings.push("筛选后入图点数为 0（允许预览）；应用后画布会提供一键恢复入口，也可立即改回未覆盖策略或预算。");
  }
  if (nextProfile.unmatched === "hide" && nextProfile.pricing !== "api" && stats.hidden > 0) {
    warnings.push(`unmatched="hide" 将隐藏 ${stats.hidden} 条未配套餐配置；它们不会进入图、榜单、推荐、前沿、计数或 CSV 导出。`);
  }
  const stale = findStaleRules(nextProfile, models);
  for (const st of stale) warnings.push(st.message);

  const sampleTargets = [];
  const seenSample = new Set();
  for (const p of nextProfile.plans) {
    for (const o of p.overrides || []) {
      const found = pricedAll.filter((m) => m.model === o.model && (!o.effort || m.effort === o.effort));
      for (const m of found.slice(0, 3)) if (!seenSample.has(m.id)) { seenSample.add(m.id); sampleTargets.push(m); }
    }
    for (const name of p.coveredModels || []) {
      const found = pricedAll.filter((m) => m.model === name);
      for (const m of found.slice(0, 1)) if (!seenSample.has(m.id)) { seenSample.add(m.id); sampleTargets.push(m); }
    }
  }
  for (const m of pool) {
    if (sampleTargets.length >= 8) break;
    if (!seenSample.has(m.id)) { seenSample.add(m.id); sampleTargets.push(m); }
  }

  return {
    kind: parsed.kind,
    profile: nextProfile,
    s: nextS,
    pricedAll,
    pool,
    analysis,
    stats,
    changedView,
    warnings,
    samples: sampleTargets.slice(0, 8),
    monthlyPrices: nextProfile.plans.map((p) => ({ name: p.name, provider: p.provider, monthlyPrice: p.monthlyPrice ?? null })),
  };
}

export function canonicalV1KeyOrder(profile) {
  const orderedPlans = [...profile.plans].sort((a, b) => PLAN_PROVIDERS.indexOf(a.provider) - PLAN_PROVIDERS.indexOf(b.provider));
  return { ...profile, plans: orderedPlans };
}

export function buildFieldRulesText() {
  const viewProps = profileSchema.$defs.view.properties;
  return [
    "【根字段】version=1（必填）、currency（3位大写 ISO 4217，必填）、usdToCurrency（1 美元兑本币数，>0；USD 时必须为 1，必填）、pricing（api/full/personal，必填）、unmatched（api/hide，必填）、plans（数组，可空，最多3项，必填）、view（可选；缺省保留当前视图，给出则从默认视图合并）。",
    "【plans[]】provider ∈ OpenAI/Anthropic/Google（同厂商最多一个套餐），name 非空；可选 monthlyPrice（本币税后实付月费，>=0，年付除以12）、utilization（0<u<=1，默认1，仅月等值规则用）、coveredModels（非空型号数组）、monthlyApiEquivalent（>0 月等值美元）或 costFactor（>=0 系数）、overrides、source、asOf（YYYY-MM-DD）。",
    "默认规则条件：coveredModels + (monthlyApiEquivalent 或 costFactor) 同时出现，且 monthlyApiEquivalent 与 costFactor 互斥。无默认规则时必须给非空 overrides。使用任一 monthlyApiEquivalent（含 overrides 内）时必须在套餐层给 monthlyPrice。",
    "【overrides[]】model 必填且逐字匹配目录型号（厂商归属需一致）；effort 可选但必须是该型号目录中真实档位；taskCost 必须指定 effort。monthlyApiEquivalent(>0) / costFactor(>=0) / taskCost(>=0) 三选一。优先级：型号+档位 → 型号 → coveredModels 默认 → 未覆盖策略。禁止前缀猜测，只命中一条。",
    "【view 字段与枚举】" + Object.entries(viewProps).map(([k, v]) => `${k}${v.enum ? "=" + JSON.stringify(v.enum) : v.type === "array" ? "(字符串数组)" : v.type === "number" ? "(数字)" : "(布尔/字符串)"}`).join("，") + "。pinnedIds 对应配置 ID。maxTime 单位分钟，maxCost 为当前币种/任务。空数组表示不限，不设阈值就省略字段。",
    "【公式】C=AA原始美元/任务，R=usdToCurrency，P=monthlyPrice，V=monthlyApiEquivalent，u=utilization。pricing=api 时 cost=C×R；full 命中月等值用 C×P/V，personal 用 C×P/(V×u)；costFactor 用 C×costFactor（标固定换算）；taskCost 直接取 taskCost（标固定单价，C 缺失也可用）。三种本币金额均不再乘汇率。未命中时 unmatched=api 用 C×R，hide 全部视图隐藏。",
    "【禁止】任何额外字段、注释、Markdown 围栏、重复键、非有限数、带符号金额字符串、API Key/Cookie/凭据字段。以下示例金额仅为格式演示，不是用户数据：",
    JSON.stringify(profileExample),
  ].join("\n");
}

export function buildResearchPrompt({ models, s, profile, goal, includePrivate = false, scope = "view", pickedModels = null }) {
  const safeGoal = String(goal || "").trim() || "待确认";
  const goalLines = [safeGoal];
  goalLines.push(`当前计价模式偏好：pricing="${profile?.pricing || "api"}"，unmatched="${profile?.unmatched || "api"}"，币种 currency="${profile?.currency || "USD"}"，usdToCurrency=${profile?.usdToCurrency ?? 1}。`);

  if (includePrivate && profile) {
    goalLines.push("我主动选择附上的套餐参数（包含实付月费与利用率，供你校准，不要原样当成未核实市场规则）：");
    goalLines.push(JSON.stringify({
      currency: profile.currency,
      usdToCurrency: profile.usdToCurrency,
      pricing: profile.pricing,
      unmatched: profile.unmatched,
      plans: profile.plans,
    }, null, 2));
  } else {
    goalLines.push("（用户未选择分享实付月费、个人用量明细或已存方案参数；需要时请集中提问。）");
  }

  const chosenNames = Array.isArray(pickedModels) && pickedModels.length ? new Set(pickedModels) : null;
  let catalogModels;
  if (scope === "all") catalogModels = models;
  else if (chosenNames) catalogModels = models.filter((m) => chosenNames.has(m.model));
  else if (scope === "single" && s?.models?.length) catalogModels = models.filter((m) => s.models.includes(m.model));
  else {
    const selectedFamilySet = s?.families?.length ? new Set(s.families) : null;
    const explicitModels = s?.models?.length ? new Set(s.models) : null;
    catalogModels = models.filter((m) => (!selectedFamilySet || selectedFamilySet.has(m.family)) && (!explicitModels || explicitModels.has(m.model)));
    if (!catalogModels.length) catalogModels = models;
  }

  const groupMap = new Map();
  for (const m of catalogModels) {
    if (!groupMap.has(m.model)) groupMap.set(m.model, { model: m.model, provider: m.provider, family: m.family, configs: [] });
    groupMap.get(m.model).configs.push({ model: m.model, provider: m.provider, family: m.family, effort: m.effort, id: m.id, cost: m.cost });
  }
  const grouped = [...groupMap.values()];

  const view = viewFromS(s || initial);
  // PRD 5.2: convert empty-string (unbounded) thresholds to omitted fields; viewFromS already omits empty thresholds.
  const viewContext = {
    view,
    pricing: profile?.pricing || "api",
    unmatched: profile?.unmatched || "api",
    currency: profile?.currency || "USD",
    note: "maxTime 单位为分钟，maxCost 为当前币种/任务；cost 字段在目录条目中为 AA 原始 USD/任务。",
  };
  const catalogText = [
    `目录来源：已加载 /models.json（共 ${models.length} 条配置，本次附上 ${catalogModels.length} 条，按型号分组）。金额 cost 单位 USD/任务。`,
    JSON.stringify({ viewContext, catalogByModel: grouped }, null, 2),
  ].join("\n");

  const out = PROMPT_TEMPLATE
    .replace("{{用户目标及主动选择分享的信息}}", goalLines.join("\n"))
    .replace("{{目录与视图}}", catalogText)
    .replace("{{v1字段规则与示例}}", buildFieldRulesText());
  for (const ph of ["{{用户目标及主动选择分享的信息}}", "{{目录与视图}}", "{{v1字段规则与示例}}"]) {
    if (out.includes(ph)) throw new Error("提示词模板占位符未完全替换");
  }
  return out;
}

export { axes, tokenValue };
