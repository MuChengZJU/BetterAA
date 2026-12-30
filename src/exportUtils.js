import { configure, initial, metaFor, validateConfig } from "./core.js";

export function downloadBlob(name, type, content) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

const csvCell = (v) => {
  const s = String(v ?? "");
  const safe = typeof v === "string" && /^[=+@-]/.test(s) ? "'" + s : s;
  return '"' + safe.replaceAll('"', '""') + '"';
};

export function toCsv(models, excludeReason = () => "", options = {}) {
  const currency = options.currency || "USD";
  const header = [
    "模型原名",
    "厂商",
    "系列",
    "子系列",
    "型号",
    "思考档位",
    "智能指数",
    `当前费用 ${currency}/任务`,
    "AA 原始费用 USD/任务",
    `换算 API 费用 ${currency}/任务`,
    "计价方式标签",
    "命中规则级别",
    "套餐名称",
    "价格来源说明",
    "估值日期",
    "单任务耗时 秒",
    "单任务输入 Token",
    "单任务输出 Token",
    "思考 Token",
    "回答 Token",
    "评测总费用 USD",
    "输入单价 USD/百万Token",
    "输出单价 USD/百万Token",
    "是否开放权重",
    "当前图状态",
    "配置 ID",
    "型号 slug",
    "AA 型号链接",
  ];
  const rows = models.map((m) =>
    [
      m.name,
      m.provider,
      m.family,
      metaFor(m).subFamily,
      m.model,
      m.effort,
      m.score,
      m.cost,
      m.usdCost ?? m.cost,
      m.apiCost ?? m.cost,
      m.priceInfo?.tag || "API 原价",
      m.priceInfo?.levelLabel || "",
      m.priceInfo?.planName || "",
      m.priceInfo?.source || "",
      m.priceInfo?.asOf || "日期未知",
      m.time,
      m.inputTokens,
      m.tokens?.output,
      m.tokens?.reasoning,
      m.tokens?.answer,
      m.evalCost,
      m.inputPrice,
      m.outputPrice,
      m.open ? "是" : "否",
      excludeReason(m) || "已入图",
      m.id,
      m.slug,
      `https://artificialanalysis.ai/models/${m.slug}`,
    ].map(csvCell),
  );
  return "\uFEFF" + [header.map(csvCell).join(","), ...rows.map((r) => r.join(","))].join("\r\n");
}

export function viewExportObject(s, data) {
  return {
    app: "BetterAA",
    kind: "view",
    snapshot: { updated: data?.updated || null, version: data?.version || null },
    config: s,
  };
}

export function parseViewExport(text, models) {
  const obj = JSON.parse(text);
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw Error("文件不是有效的视图 JSON");
  const cfg = obj.kind === "view" && obj.config ? obj.config : obj;
  return validateConfig(cfg, models);
}

function bytesToBase64Url(bytes) {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64url");
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function base64UrlToBytes(str) {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(str, "base64url"));
  const b64 = str.replaceAll("-", "+").replaceAll("_", "/");
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const SHARE_VIEW_KEYS = [
  "x", "y", "sort", "log", "only", "open", "labels", "opacity", "line",
  "connections", "tokenMetric", "query", "families", "models", "efforts", "hidden", "pinned",
];

export function encodeShareState({ s, selectedId, updated, includeUpdated = true, usesPlan = false }) {
  const c = {};
  for (const k of SHARE_VIEW_KEYS) {
    if (JSON.stringify(s[k]) !== JSON.stringify(initial[k])) c[k] = s[k];
  }
  if (!usesPlan && s.maxCost !== "" && s.maxCost != null) c.maxCost = s.maxCost;
  for (const k of ["maxTime", "minScore"]) {
    if (s[k] !== "" && s[k] != null) c[k] = s[k];
  }
  const payload = {
    v: 1,
    c,
    ...(usesPlan ? { up: 1 } : {}),
    ...(selectedId ? { sel: selectedId } : {}),
    ...(includeUpdated && updated ? { su: updated } : {}),
  };
  return "view=" + bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function decodeShareState(hash, models) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return null;
  if (raw.startsWith("view=")) {
    const encoded = raw.slice(5).split("&")[0];
    const obj = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encoded)));
    if (!obj || obj.v !== 1 || typeof obj.c !== "object") throw Error("分享链接格式无效");
    const usesPlan = obj.up === 1;
    const cfg = { x: initial.x, ...obj.c };
    if (usesPlan) cfg.maxCost = "";
    return {
      s: validateConfig(cfg, models, { pricing: "api" }),
      selectedId: typeof obj.sel === "string" ? obj.sel : null,
      updated: typeof obj.su === "string" ? obj.su : null,
      usesPlan,
    };
  }
  return { s: configure(decodeURIComponent(raw), models), selectedId: null, updated: null, usesPlan: false };
}

export async function exportChartSvg(svgEl, data, fallbackName = "BetterAA.svg") {
  const clone = svgEl.cloneNode(true);
  const rect = svgEl.getBoundingClientRect();
  const style = getComputedStyle(svgEl);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", Math.round(rect.width));
  clone.setAttribute("height", Math.round(rect.height));
  clone.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
  clone.querySelectorAll("*").forEach((node) => {
    node.removeAttribute("tabindex");
    node.removeAttribute("class");
  });
  let xml = new XMLSerializer().serializeToString(clone).replace(/var\((--[\w-]+)(?:,\s*[^)]+)?\)/g, (_, name) => style.getPropertyValue(name).trim() || "#0f172a");
  const bg = style.getPropertyValue("--bg").trim() || "#f6f8fb";
  const titleEl = `<title>BetterAA · 数据快照 ${data?.updated || "未知"} · 指数 v${data?.version || "—"}</title>`;
  xml = xml.replace(/<title>.*?<\/title>/s, "").replace(">", `>${titleEl}<rect width="100%" height="100%" fill="${bg}"/>`);
  downloadBlob(fallbackName, "image/svg+xml;charset=utf-8", xml);
}
