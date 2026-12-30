import "./helium.css";
import "./billing/panel.css";
import "./integration.css";
import { LOGOS, colors } from "./symbols.js";
import {
  initial,
  select,
  currencySymbol,
  metricOf,
  isCostAxis,
  formatTokens,
  frontier,
} from "./billing/core.js";
import { decorateModels } from "./billing/taxonomy.js";
import {
  tokenValue,
  applyPricing,
  candidatePool,
  DEFAULT_PROFILE,
  validateProfileV1,
  MODE_LABELS,
} from "./billing/pricing.js";
import { mountBilling } from "./billing/Drawer.jsx";

let catalog = [],
  priced = [],
  MODELS = [],
  snapshot,
  offline = false;
const defaults = { ...initial, connections: true, line: "实线", opacity: 74 };
let profile = DEFAULT_PROFILE,
  view = { ...defaults };
const profileKey = "betteraa.profile.v1";
const axisShort = {
  tokens: "Token",
  time: "耗时",
  cost: "费用",
  apiCost: "API 价",
  score: "指数",
};
const tokenShort = () =>
  ({
    total: "总 Token",
    input: "输入",
    output: "输出",
    answer: "回答",
    reasoning: "思考",
  })[view.tokenMetric];
const axisTitle = (k) =>
  (k === "tokens"
    ? tokenShort() + " ↓"
    : k === "score"
      ? "智能指数 ↑"
      : isCostAxis(k)
        ? (k === "cost" ? MODE_LABELS[profile.pricing] : "API") +
          " " +
          profile.currency +
          " ↓"
        : "耗时 ↓") + (isLog(k) ? " · 对数" : "");
const sortKey = () =>
  ({ intel: "score", speed: "time", value: "score" })[state.rankSort] ||
  state.rankSort;
const formatMetric = (key, n) =>
  !Number.isFinite(n)
    ? "—"
    : key === "tokens"
      ? formatTokens(n)
      : key === "score"
        ? String(+n.toFixed(1))
        : key === "time"
          ? fmtTime(n)
          : fmtCost(n);

/* ── Real Effort Hierarchy (verified across all 102 configs!) ── */
const EFFORT_TABLE = [
  { key: "reasoning", short: "R", full: "Reasoning · 档位未知", rank: -1 },
  { key: "non-reasoning", short: "none", full: "Non-reasoning", rank: 0 },
  { key: "minimal", short: "MIN", full: "Minimal", rank: 1 },
  { key: "low", short: "L", full: "Low", rank: 2 },
  { key: "medium", short: "MID", full: "Medium", rank: 3 },
  { key: "high", short: "H", full: "High", rank: 4 },
  { key: "xhigh", short: "XH", full: "XHigh", rank: 5 },
  { key: "max", short: "MX", full: "Max", rank: 6 },
  { key: "persistent", short: "persist", full: "Persistent", rank: 7 },
];
const EFF_MAP = Object.fromEntries(EFFORT_TABLE.map((e) => [e.key, e]));
const effRank = (e) => EFF_MAP[e]?.rank ?? -1;
const effShort = (e) => EFF_MAP[e]?.short ?? (e || "");
const effFull = (e) =>
  EFF_MAP[e] ? `${EFF_MAP[e].full} (${EFF_MAP[e].short})` : e || "Standard";

const BRAND_COLORS = {
  Anthropic: "#cc785c",
  OpenAI: "#1f1f1f",
  Meta: "#0089f4",
  Google: "#16a34a",
  DeepSeek: "#2563eb",
  Kimi: "#0284c7",
  Alibaba: "#ea580c",
  "Z.ai": "#4f46e5",
  Mistral: "#dc2626",
  MiniMax: "#db2777",
  SpaceXAI: "#6d28d9",
};
const LINE_DASHES = ["", "7 3", "2 3 7 3", "3 3"];
function brandColor(m) {
  const c = BRAND_COLORS[m.creator] || m.color || "#475569";
  const h = c.replace("#", "");
  if (h.length === 6) {
    const r = parseInt(h.slice(0, 2), 16),
      g = parseInt(h.slice(2, 4), 16),
      b = parseInt(h.slice(4, 6), 16);
    if (0.299 * r + 0.587 * g + 0.114 * b > 180) return "#0f766e";
  }
  return c;
}
function seriesStyle(slug, grpIdx, allGrps) {
  const base = brandColor(allGrps[grpIdx][0]);
  const sameCreatorBefore = allGrps
    .slice(0, grpIdx)
    .filter((g) => g[0].creator === allGrps[grpIdx][0].creator).length;
  return {
    color: base,
    dash: LINE_DASHES[sameCreatorBefore % LINE_DASHES.length],
    variantIdx: sameCreatorBefore,
  };
}
function hexRgba(hex, a) {
  const h = (hex || "#475569").replace("#", "");
  const n = parseInt(
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h,
    16,
  );
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function esc(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function cleanName(m) {
  return (m.releaseName || m.shortName).replace(/\s*\(default fallback\)/i, "");
}
function canvasName(m) {
  return cleanName(m)
    .replace(/^Claude\s+/i, "")
    .replace(/^Gemini\s+\d+\s+/i, "Gemini ")
    .replace(/^DeepSeek\s+/i, "DS ")
    .replace(/\s+\d{4}$/, "")
    .replace(/\s+Preview$/i, "");
}
function shortMatrixName(m, col) {
  const n = cleanName(m);
  if (col === "Claude") return n.replace(/^Claude\s+/i, "");
  if (col === "GPT") return n.replace(/^GPT-/i, "");
  if (col === "Gemini") return n.replace(/^Gemini\s+(?:4\s+)?/i, "");
  return n
    .replace(/^DeepSeek\s+/i, "DS ")
    .replace(/\s+\d{4}$/, "")
    .replace(/\s+Flash$/i, "");
}
function fmtCost(v) {
  if (!Number.isFinite(v)) return "—";
  return (
    currencySymbol(profile.currency) +
    (v === 0 ? "0" : v < 0.1 ? Number(v.toPrecision(3)) : v.toFixed(2))
  );
}
function fmtTime(s) {
  if (!Number.isFinite(s)) return "—";
  return s < 60
    ? Math.round(s) + "s"
    : s < 600
      ? (s / 60).toFixed(1) + "m"
      : Math.round(s / 60) + "m";
}

/* ── Build Family Hierarchy & Anomaly Audit (maxEffort vs maxScore vs maxCost!) ── */
let FAMILY_AUDIT, HIERARCHY, MAX_EFFORT_IDS, MAX_SCORE_IDS, MAX_COST_IDS;
function buildFamilies() {
  FAMILY_AUDIT = Object.create(null);
  HIERARCHY = (() => {
    const byCreator = Object.create(null);
    MODELS.forEach((m) => {
      byCreator[m.creator] = byCreator[m.creator] || Object.create(null);
      (byCreator[m.creator][m.releaseSlug] =
        byCreator[m.creator][m.releaseSlug] || []).push(m);
    });
    return Object.entries(byCreator)
      .map(([creator, slugMap]) => {
        const families = Object.entries(slugMap)
          .map(([slug, arr]) => {
            arr.sort(
              (a, b) =>
                effRank(a.effort) - effRank(b.effort) || a.cost - b.cost,
            );
            const maxEffort = [...arr].sort(
              (a, b) =>
                effRank(b.effort) - effRank(a.effort) || b.intel - a.intel,
            )[0];
            const maxScore = [...arr].sort(
              (a, b) => b.intel - a.intel || a.cost - b.cost,
            )[0];
            const maxCost = [...arr].sort((a, b) => b.cost - a.cost)[0];
            const anomaly =
              maxEffort.id !== maxScore.id || maxEffort.id !== maxCost.id;
            FAMILY_AUDIT[slug] = {
              maxEffort,
              maxScore,
              maxCost,
              anomaly,
              count: arr.length,
            };
            return {
              slug,
              name: arr[0].releaseName,
              models: arr,
              ...FAMILY_AUDIT[slug],
            };
          })
          .sort((a, b) => b.maxScore.intel - a.maxScore.intel);
        return {
          creator,
          color:
            BRAND_COLORS[creator] || families[0].models[0].color || "#475569",
          families,
          count: families.reduce((s, f) => s + f.count, 0),
        };
      })
      .sort((a, b) => b.count - a.count);
  })();
  MAX_EFFORT_IDS = new Set(
    Object.values(FAMILY_AUDIT).map((a) => a.maxEffort.id),
  );
  MAX_SCORE_IDS = new Set(
    Object.values(FAMILY_AUDIT).map((a) => a.maxScore.id),
  );
  MAX_COST_IDS = new Set(Object.values(FAMILY_AUDIT).map((a) => a.maxCost.id));
}
/* ── Application State (Separates Family Highlight vs Exact Locked Config vs Viewport Zoom!) ── */
const state = {
  vpMode: "desktop", // 'desktop' | 'compact-port' | 'compact-land'
  is4k: false,
  nodeStyle: "logo", // 'logo' | 'dot'
  logoScale: 1.0,
  fontScale: 1.0,
  xAxis: "cost", // 'cost' | 'time'
  timeScale: "linear", // 'linear' | 'log'
  timeProj: "dual", // 'dual' | 'proj'
  showAllTimeLines: false,
  search: "",
  enabledIds: new Set(MODELS.map((m) => m.id)),
  enabledEfforts: new Set(EFFORT_TABLE.map((e) => e.key)),
  onlyFrontier: false,
  presetMode: null, // null | 'maxEffort' | 'maxScore' | 'maxCost'
  xClip: [0, 1],
  yClip: [0, 1],
  pinnedSlugs: new Set(), // family trajectory multi-select
  pinnedModelId: null, // EXACT configuration lock (never jumps back to Max!)
  primarySlug: null, // which compared family owns the right Y-axis pills
  hoverId: null,
  leftDrawer: null, // null | 'filter' | 'hist' | 'pricing' | 'cmp'
  rankOpen: false,
  rankSort: "intel", // 'intel' | 'value' | 'speed'
  matrixOpen: true,
  expandedVendors: { Anthropic: true, OpenAI: true, Google: true },
  expandedFamilies: {},
  selected: new Map(),
};

let lastPad = { t: 74, r: 80, b: 100, l: 74 };
let lastHitPts = [];
let lastSvgBox = { w: 1440, h: 900 };
let lastLabelStats = {
  visibleFamilies: 0,
  labeledFamilies: 0,
  unlabeledFamilies: [],
  overlaps: 0,
};

const isLog = (k) => (isCostAxis(k) ? view.log : k === "time");
const transform = (k, v) => (isLog(k) ? Math.log10(v) : v);
const inverse = (k, v) => (isLog(k) ? 10 ** v : v);
const xVal = (m) => metricOf(m, state.xAxis, view);
const yVal = (m) => transform(view.y, metricOf(m, view.y, view));
function isZoomed() {
  return (
    state.xClip[0] > 0.004 ||
    state.xClip[1] < 0.996 ||
    state.yClip[0] > 0.004 ||
    state.yClip[1] < 0.996
  );
}
function positiveRange(values) {
  const pos = values.filter((n) => Number.isFinite(n) && n > 0);
  return pos.length
    ? [Math.min(...pos) * 0.8, Math.max(...pos) * 1.15]
    : [0.001, 50];
}
function domain(k, clip) {
  const vs = MODELS.map((m) => metricOf(m, k, view))
    .filter((n) => Number.isFinite(n) && (!isLog(k) || n > 0))
    .map((n) => transform(k, n));
  let a = vs.length ? Math.min(...vs) : 0,
    b = vs.length ? Math.max(...vs) : 1;
  const margin = Math.max((b - a) * 0.047, Math.abs(b) * 0.01, 0.00001);
  a -= margin;
  b += margin;
  if (k === "score") {
    a = Math.min(6, a);
    b = Math.max(69, b);
  }
  if (!isLog(k) && k !== "score") a = Math.max(0, a);
  return clip.map((f) => a + (b - a) * f);
}
function getDomain() {
  const [logMin, logMax] = domain(state.xAxis, state.xClip),
    [yMin, yMax] = domain(view.y, state.yClip);
  return { logMin, logMax, yMin, yMax };
}
function ticks(k, min, max, size, vertical = false) {
  const values = [];
  if (isLog(k)) {
    for (let exp = Math.floor(min); exp <= Math.ceil(max); exp++)
      for (const n of [1, 2, 5]) {
        const t = Math.log10(n) + exp;
        if (t >= min && t <= max) values.push(t);
      }
  }
  if (values.length < 2) {
    values.length = 0;
    const raw = (max - min) / Math.max(2, size / (vertical ? 50 : 78)),
      unit = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].find((v) => v * unit >= raw) * unit;
    for (
      let i = Math.ceil(min / step);
      i <= Math.floor(max / step) && values.length < 200;
      i++
    )
      values.push(step * i);
  }
  let prev = -Infinity;
  return values
    .filter((v) => {
      if (((v - prev) * size) / (max - min) < (vertical ? 26 : 40))
        return false;
      prev = v;
      return true;
    })
    .map((v) => (vertical ? v : inverse(k, v)));
}
function getBaseFiltered() {
  return select(MODELS, { ...view, query: state.search, efforts: [] }).filter(
    (m) => state.enabledIds.has(m.id) && state.enabledEfforts.has(m.effort),
  );
}
function computeParetoIds(list) {
  return new Set(
    frontier(list, state.xAxis, view.y, view.tokenMetric).map((m) => m.id),
  );
}
function getFiltered() {
  const base = getBaseFiltered().filter(
    (m) =>
      Number.isFinite(xVal(m)) &&
      Number.isFinite(metricOf(m, view.y, view)) &&
      Number.isFinite(transform(state.xAxis, xVal(m))) &&
      Number.isFinite(yVal(m)),
  );
  if (!state.onlyFrontier) return base;
  const ids = computeParetoIds(base);
  return base.filter((m) => ids.has(m.id));
}

/* ── Text width estimation & exact Liang-Barsky segment-AABB test ── */
const _measureCtx = document.createElement("canvas").getContext("2d");
function measurePx(txt, fs, weight = "600") {
  _measureCtx.font = `${weight} ${fs}px -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif`;
  return _measureCtx.measureText(txt).width;
}
function rectHit(a, b) {
  return !(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3]);
}
function segRectHit(x1, y1, x2, y2, r) {
  let t0 = 0,
    t1 = 1;
  const dx = x2 - x1,
    dy = y2 - y1;
  const checks = [
    [-dx, x1 - r[0]],
    [dx, r[2] - x1],
    [-dy, y1 - r[1]],
    [dy, r[3] - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}
function linePath(pts) {
  return pts
    .map(
      (p, i) => `${i === 0 ? "M" : "L"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`,
    )
    .join(" ");
}
function timeColor(sec) {
  const r = Math.max(
    0,
    Math.min(
      1,
      (Math.log10(Math.max(25, sec)) - Math.log10(30)) /
        (Math.log10(3000) - Math.log10(30)),
    ),
  );
  const stops = [
    [56, 189, 248],
    [16, 185, 129],
    [245, 158, 11],
    [234, 88, 12],
    [220, 38, 38],
  ];
  const p = r * (stops.length - 1),
    i = Math.min(stops.length - 2, Math.floor(p)),
    f = p - i;
  const a = stops[i],
    b = stops[i + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}

/* ── True Viewport Mode Detection ── */
function detectViewport() {
  const w = window.innerWidth,
    h = window.innerHeight;
  state.is4k = w >= 2400;
  if (h <= 520 && w >= h) state.vpMode = "compact-land";
  else if (w < 680) state.vpMode = "compact-port";
  else state.vpMode = "desktop";

  document.body.classList.toggle("is-desktop", state.vpMode === "desktop");
  document.body.classList.toggle("is-compact", state.vpMode !== "desktop");
  document.body.classList.toggle(
    "is-compact-land",
    state.vpMode === "compact-land",
  );
  document.body.classList.toggle(
    "is-compact-port",
    state.vpMode === "compact-port",
  );
  document.body.classList.toggle("is-4k", state.is4k);

  if (state.vpMode === "desktop" && w < 1160 && state.matrixOpen) {
    // Only auto-collapse if user didn't force expand at wide width
    if (!state._matrixUserForced) state.matrixOpen = false;
  }
}

/* ── Compute Active Focus Groups & Exact Locked Config ── */
function getFocusContext(filtered) {
  const groups = new Map();
  for (const m of filtered) {
    if (!groups.has(m.releaseSlug)) groups.set(m.releaseSlug, []);
    groups.get(m.releaseSlug).push(m);
  }
  const hovModel = filtered.find((m) => m.id === state.hoverId);
  const focusSlugs = [...state.pinnedSlugs].filter((s) => groups.has(s));
  const locked = focusSlugs.length > 0;
  if (!locked && hovModel) focusSlugs.push(hovModel.releaseSlug);
  const focusGroups = focusSlugs.map((s) =>
    groups
      .get(s)
      .sort((a, b) => effRank(a.effort) - effRank(b.effort) || a.cost - b.cost),
  );
  const primaryGroup =
    groups.get(state.primarySlug) && focusSlugs.includes(state.primarySlug)
      ? groups.get(state.primarySlug)
      : focusGroups[0];
  const exactModel = primaryGroup?.find(
    (m) => state.selected.get(m.releaseSlug) === m.id,
  );
  const activeModel =
    (!locked && hovModel) || exactModel || primaryGroup?.at(-1);
  return {
    exactModel,
    hovModel,
    locked,
    focusSlugs,
    focusGroups,
    isMulti: focusGroups.length > 1,
    isFocusing: !!focusGroups.length,
    primaryGroup,
    activeModel,
  };
}
function renderMatrix() {
  const el = document.getElementById("desktopMatrix");
  if (!el) return;
  if (state.vpMode !== "desktop" || state.leftDrawer) {
    el.style.display = "none";
    return;
  }
  el.style.display = "flex";
  const open = state.matrixOpen;
  el.classList.toggle("collapsed", !open);

  const getFams = (pred) =>
    Object.values(FAMILY_AUDIT)
      .filter((a) => pred(a.maxScore))
      .sort((a, b) => b.maxScore.intel - a.maxScore.intel);
  const cols = [
    {
      name: "Claude",
      color: "#cc785c",
      items: getFams((m) => m.creator === "Anthropic").slice(0, 4),
    },
    {
      name: "GPT",
      color: "#1f1f1f",
      items: getFams((m) => m.creator === "OpenAI").slice(0, 4),
    },
    {
      name: "Gemini",
      color: "#16a34a",
      items: getFams((m) => m.creator === "Google").slice(0, 4),
    },
    {
      name: "其他",
      color: "#475569",
      items: getFams(
        (m) =>
          !["Anthropic", "OpenAI", "Google"].includes(m.creator) &&
          /kimi|minimax|deepseek|ember|qwen/i.test(m.releaseName),
      ).slice(0, 4),
    },
  ];
  const selCnt =
    state.pinnedSlugs.size +
    (state.pinnedModelId &&
    !state.pinnedSlugs.has(
      MODELS.find((x) => x.id === state.pinnedModelId)?.releaseSlug,
    )
      ? 1
      : 0);
  const zoomed = isZoomed();
  const unlbl = lastLabelStats.unlabeledFamilies.length;

  const acts =
    selCnt || zoomed
      ? `<div class="dm-acts">
    ${selCnt ? `<button class="mini-chip gray" id="dmClr">已选 ${selCnt} · 清空</button>` : ""}
    ${zoomed ? `<button class="mini-chip" id="dmReset">↺ 复位视野</button>` : ""}
  </div>`
      : "";

  el.innerHTML = `
    <div class="dm-hd">
      <button class="dm-toggle" id="dmToggle"><span>${open ? "▾" : "▸"}</span><span>家族对比${!open && selCnt ? ` (${selCnt})` : ""}</span></button>
      ${!open && unlbl > 0 ? `<button class="mini-chip gray" id="dmOpenRank" title="展开榜单定位全部模型">未标 ${unlbl}</button>` : ""}
    </div>
    ${open ? acts : ""}
    ${
      open
        ? `<div class="dm-grid">${cols
            .map(
              (col) => `
      <div class="dm-col">
        <div class="dm-col-hd" style="color:${col.color};"><i style="background:${col.color};"></i>${col.name}</div>
        ${col.items
          .map((a) => {
            const m = a.maxScore,
              s = m.releaseSlug,
              act =
                state.pinnedSlugs.has(s) ||
                (state.pinnedModelId &&
                  MODELS.find((x) => x.id === state.pinnedModelId)
                    ?.releaseSlug === s);
            return `<button class="dm-pill ${act ? "active" : ""}" data-slug="${s}" style="color:${act ? "#fff" : brandColor(m)};" title="${esc(cleanName(m))} · 最高分 ${m.intel.toFixed(1)} (${effShort(m.effort)})">
            <span>${esc(shortMatrixName(m, col.name))}</span><span class="sc">${m.intel.toFixed(0)}</span>
          </button>`;
          })
          .join("")}
      </div>`,
            )
            .join("")}</div>`
        : ""
    }
    ${open ? `<div class="dm-note"><span>已标 ${lastLabelStats.labeledFamilies}/${lastLabelStats.visibleFamilies} 系列</span>${unlbl > 0 ? `<button class="mini-chip gray" id="dmOpenRank">查剩余 ${unlbl}</button>` : "<span>全部可辨</span>"}</div>` : ""}`;

  el.querySelector("#dmToggle").onclick = (e) => {
    e.stopPropagation();
    state.matrixOpen = !state.matrixOpen;
    state._matrixUserForced = state.matrixOpen;
    renderAll();
  };
  const dr = el.querySelector("#dmReset");
  if (dr)
    dr.onclick = (e) => {
      e.stopPropagation();
      resetView();
    };
  const dc = el.querySelector("#dmClr");
  if (dc)
    dc.onclick = (e) => {
      e.stopPropagation();
      clearSelection();
    };
  const dor = el.querySelector("#dmOpenRank");
  if (dor)
    dor.onclick = (e) => {
      e.stopPropagation();
      state.rankOpen = true;
      renderAll();
    };
  el.querySelectorAll("[data-slug]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        toggleFamily(b.getAttribute("data-slug"));
      }),
  );
}

/* ── Comparison Readout Strip (Exact Model Values + Switch Primary + Anomaly Note!) ── */
function renderCompareStrip(ctx) {
  const el = document.getElementById("compareStrip");
  if (!el) return;
  if (!ctx.locked || !ctx.focusGroups.length) {
    el.classList.remove("show");
    el.innerHTML = "";
    return;
  }
  el.classList.add("show");
  const cards = ctx.focusGroups
    .map((grp, idx) => {
      const slug = grp[0].releaseSlug;
      const sty = seriesStyle(slug, idx, ctx.focusGroups);
      const isPrim =
        ctx.primaryGroup && ctx.primaryGroup[0].releaseSlug === slug;
      const isExactHere = grp.find((m) => state.selected.get(slug) === m.id);
      const shown = isExactHere || grp.at(-1);
      const aud = FAMILY_AUDIT[slug];
      const dashCss = sty.dash
        ? `border-top:2.2px dashed ${sty.color};background:transparent;`
        : `background:${sty.color};`;
      const anomTxt =
        aud?.maxScore.id !== aud?.maxEffort.id
          ? `最高分 ${effShort(aud.maxScore.effort)} ${aud.maxScore.intel.toFixed(1)} ≠ ${effShort(aud.maxEffort.effort)}`
          : "";
      return `<div class="cmp-card ${isPrim ? "primary" : ""}" data-prim="${slug}" style="--cc:${sty.color};">
      <div class="cmp-hd">
        <div class="left">
          <span class="cmp-line" style="${dashCss}"></span>
          <span class="nm" style="color:${sty.color};">${esc(canvasName(shown))}</span>
        </div>
        <button class="cmp-x" data-rm="${slug}" title="移除该系列">×</button>
      </div>
      <div class="cmp-vals">
        <select class="ef" aria-label="${esc(canvasName(shown))} 思考档位">${grp.map((m) => `<option value="${esc(m.id)}" ${shown.id === m.id ? "selected" : ""}>${esc(effShort(m.effort))}</option>`).join("")}</select>
        <span class="sc">${shown.intel.toFixed(1)}</span>
        <span>${fmtCost(shown.cost)}</span>
        <span style="color:#ea580c;">${fmtTime(shown.time)}</span>
      </div>
      <div class="cmp-meta">${esc(shown.priceInfo.tag)} · ${esc(tokenShort())} ${formatTokens(tokenValue(shown, view.tokenMetric))}</div>
      ${anomTxt ? `<div class="cmp-sub">${esc(anomTxt)}</div>` : isExactHere ? `<div class="cmp-sub" style="color:#0071e3;">已锁定此档位 · ${isPrim ? "主轴" : "点击设主轴"}</div>` : ctx.isMulti ? `<div class="cmp-sub" style="color:#6e6e73;">${isPrim ? "主耗时轴" : "点此设为主耗时轴"}</div>` : ""}
    </div>`;
    })
    .join("");

  const multiToggle = ctx.isMulti
    ? `<div class="cmp-tools"><button class="pill-btn glass" id="btnAllTime" style="padding:5px 9px;font-size:10px;min-height:34px;">${state.showAllTimeLines ? "仅主耗时线" : "显示全部耗时线"}</button></div>`
    : "";
  el.innerHTML = cards + multiToggle;

  el.querySelectorAll(".cmp-card select").forEach(
    (sel) => (sel.onchange = () => lockExactConfig(sel.value, true)),
  );
  el.querySelectorAll("[data-prim]").forEach(
    (card) =>
      (card.onclick = (e) => {
        if (e.target.closest("[data-rm],select")) return;
        e.stopPropagation();
        state.primarySlug = card.getAttribute("data-prim");
        renderChartOnly();
        renderCompareStrip(getFocusContext(getFiltered()));
      }),
  );
  el.querySelectorAll("[data-rm]").forEach(
    (btn) =>
      (btn.onclick = (e) => {
        e.stopPropagation();
        const s = btn.getAttribute("data-rm");
        state.selected.delete(s);
        state.pinnedSlugs.delete(s);
        if (ctx.exactModel && ctx.exactModel.releaseSlug === s)
          state.pinnedModelId = null;
        if (state.primarySlug === s) state.primarySlug = null;
        renderAll();
      }),
  );
  const atb = el.querySelector("#btnAllTime");
  if (atb)
    atb.onclick = (e) => {
      e.stopPropagation();
      state.showAllTimeLines = !state.showAllTimeLines;
      renderChartOnly();
      renderCompareStrip(getFocusContext(getFiltered()));
    };
}

/* ── Compact Family Comparison Drawer (Mobile Portrait & Landscape) ── */
function renderCompactCmpDrawer() {
  const el = document.getElementById("compactCmpDrawer");
  const open = state.vpMode !== "desktop" && state.leftDrawer === "cmp";
  el.classList.toggle("open", open);
  document.getElementById("btnCmpToggle").classList.toggle("active", open);
  if (!open) return;

  const getFams = (pred) =>
    Object.values(FAMILY_AUDIT)
      .filter((a) => pred(a.maxScore))
      .sort((a, b) => b.maxScore.intel - a.maxScore.intel);
  const cols = [
    {
      name: "Claude",
      color: "#cc785c",
      items: getFams((m) => m.creator === "Anthropic").slice(0, 4),
    },
    {
      name: "GPT",
      color: "#1f1f1f",
      items: getFams((m) => m.creator === "OpenAI").slice(0, 4),
    },
    {
      name: "Gemini",
      color: "#16a34a",
      items: getFams((m) => m.creator === "Google").slice(0, 4),
    },
    {
      name: "其他",
      color: "#475569",
      items: getFams(
        (m) =>
          !["Anthropic", "OpenAI", "Google"].includes(m.creator) &&
          /kimi|minimax|deepseek|ember|qwen/i.test(m.releaseName),
      ).slice(0, 4),
    },
  ];
  el.innerHTML = `
    <div class="d-hd">
      <div class="tg"><h3>家族对比 · 多选</h3><span class="d-badge">${state.pinnedSlugs.size}</span></div>
      <div style="display:flex;gap:6px;align-items:center;">
        ${state.pinnedSlugs.size || state.pinnedModelId ? `<button class="link-btn" id="ccClr">清空</button>` : ""}
        <button class="d-close" id="ccClose">×</button>
      </div>
    </div>
    <div class="sec"><div class="dm-grid" style="border-top:none;padding-top:0;">${cols
      .map(
        (col) => `
      <div class="dm-col">
        <div class="dm-col-hd" style="color:${col.color};"><i style="background:${col.color};"></i>${col.name}</div>
        ${col.items
          .map((a) => {
            const m = a.maxScore,
              s = m.releaseSlug,
              act = state.pinnedSlugs.has(s);
            return `<button class="dm-pill ${act ? "active" : ""}" data-ccslug="${s}" style="color:${act ? "#fff" : brandColor(m)};min-height:36px;">
            <span>${esc(shortMatrixName(m, col.name))}</span><span class="sc">${m.intel.toFixed(0)}</span>
          </button>`;
          })
          .join("")}
      </div>`,
      )
      .join("")}</div></div>
    <div class="sec" style="padding:7px 9px;">
      <div class="sec-lbl"><span>视图选项</span></div>
      <div class="chips">
        <button class="chip ${state.nodeStyle === "logo" ? "active" : ""}" id="ccLogo">Logo</button>
        <button class="chip ${state.nodeStyle === "dot" ? "active" : ""}" id="ccDot">圆点</button>
        <button class="chip ${state.timeScale === "linear" ? "active" : ""}" id="ccLin">耗时线性</button>
        <button class="chip ${state.timeScale === "log" ? "active" : ""}" id="ccLog">耗时对数</button>
        <button class="chip ${state.xAxis === "cost" ? "active" : ""}" id="ccXCost">X费用</button>
        <button class="chip ${state.xAxis === "time" ? "active" : ""}" id="ccXTime">X耗时</button>
      </div>
    </div>`;
  el.querySelector("#ccClose").onclick = () => {
    state.leftDrawer = null;
    renderAll();
  };
  const clr = el.querySelector("#ccClr");
  if (clr) clr.onclick = () => clearSelection();
  el.querySelectorAll("[data-ccslug]").forEach(
    (b) => (b.onclick = () => toggleFamily(b.getAttribute("data-ccslug"))),
  );
  el.querySelector("#ccLogo").onclick = () => {
    state.nodeStyle = "logo";
    renderAll();
  };
  el.querySelector("#ccDot").onclick = () => {
    state.nodeStyle = "dot";
    renderAll();
  };
  el.querySelector("#ccLin").onclick = () => {
    state.timeScale = "linear";
    renderAll();
  };
  el.querySelector("#ccLog").onclick = () => {
    state.timeScale = "log";
    renderAll();
  };
  el.querySelector("#ccXCost").onclick = () => {
    changeAxis("cost");
  };
  el.querySelector("#ccXTime").onclick = () => {
    changeAxis("time");
  };
}

/* ── Unified Filter Drawer (Full effort labels + distinct maxEffort / maxScore / maxCost!) ── */
function renderFilterDrawer() {
  const el = document.getElementById("filterDrawer");
  const open = state.leftDrawer === "filter";
  el.classList.toggle("open", open);
  document.getElementById("btnFilter").classList.toggle("active", open);
  const filtered = getFiltered();
  document.getElementById("filterCnt").textContent =
    state.vpMode === "desktop"
      ? `${filtered.length}/${MODELS.length}`
      : `${filtered.length}`;
  if (!open) return;

  const treeHtml = HIERARCHY.map((v) => {
    const vIds = v.families.flatMap((f) => f.models.map((m) => m.id));
    const vOn = vIds.filter((id) => state.enabledIds.has(id)).length;
    const vExp = !!state.expandedVendors[v.creator];
    const famsHtml = vExp
      ? `<div class="ft-children">${v.families
          .map((f) => {
            const fOn = f.models.filter((m) =>
              state.enabledIds.has(m.id),
            ).length;
            const fExp = !!state.expandedFamilies[f.slug];
            const leavesHtml = fExp
              ? `<div class="ft-children">${f.models
                  .map(
                    (m) => `
        <div class="ft-row leaf">
          <input type="checkbox" data-chk-id="${m.id}" ${state.enabledIds.has(m.id) ? "checked" : ""} />
          <span class="nm" data-lock-id="${m.id}">${esc(effFull(m.effort))}</span>
          <span class="cnt">${m.intel.toFixed(1)} · ${fmtCost(m.cost)} · ${fmtTime(m.time)}</span>
        </div>`,
                  )
                  .join("")}</div>`
              : "";
            return `<div>
        <div class="ft-row">
          <button class="exp" data-exp-fam="${f.slug}">${fExp ? "▾" : "▸"}</button>
          <input type="checkbox" data-chk-fam="${f.slug}" ${fOn === f.count ? "checked" : ""} data-indet="${fOn > 0 && fOn < f.count ? "1" : "0"}" />
          <span class="nm" data-exp-fam="${f.slug}">${esc(f.name)}</span>
          ${f.anomaly ? `<span class="ft-warn" title="最高分 ${effShort(f.maxScore.effort)} ≠ 最高档 ${effShort(f.maxEffort.effort)} / 最贵 ${effShort(f.maxCost.effort)}">档位异常</span>` : ""}
          <button class="ft-only" data-only-fam="${f.slug}">仅</button>
          <span class="cnt">${fOn}/${f.count}</span>
        </div>${leavesHtml}</div>`;
          })
          .join("")}</div>`
      : "";
    return `<div>
      <div class="ft-row">
        <button class="exp" data-exp-v="${esc(v.creator)}">${vExp ? "▾" : "▸"}</button>
        <input type="checkbox" data-chk-v="${esc(v.creator)}" ${vOn === vIds.length ? "checked" : ""} data-indet="${vOn > 0 && vOn < vIds.length ? "1" : "0"}" />
        <span style="width:7px;height:7px;border-radius:50%;background:${v.color};flex-shrink:0;"></span>
        <span class="nm" data-exp-v="${esc(v.creator)}">${esc(v.creator)}</span>
        <button class="ft-only" data-only-v="${esc(v.creator)}">仅</button>
        <span class="cnt">${vOn}/${vIds.length}</span>
      </div>${famsHtml}</div>`;
  }).join("");

  el.innerHTML = `
    <div class="d-hd">
      <div class="tg"><h3>筛选模型</h3><span class="d-badge">${filtered.length}/${MODELS.length}</span></div>
      <button class="d-close" id="fpClose">×</button>
    </div>
    <div class="sec">
      <div class="sec-lbl"><span>快捷筛选（前沿按当前筛选集与 X 轴重算）</span><div><button class="link-btn" id="fpAll">全选</button><button class="link-btn" id="fpInv">反选</button><button class="link-btn" id="fpNone">清空</button></div></div>
      <div class="chips">
        <button class="chip ${state.onlyFrontier ? "active" : ""}" id="fpFront">仅前沿</button>
        <button class="chip ${state.presetMode === "maxEffort" ? "active" : ""}" data-pm="maxEffort">各系列最高档</button>
        <button class="chip ${state.presetMode === "maxScore" ? "active" : ""}" data-pm="maxScore">各系列最高分</button>
        <button class="chip ${state.presetMode === "maxCost" ? "active" : ""}" data-pm="maxCost">各系列最贵</button>
        <button class="chip brand" data-only-v="Anthropic"><i style="background:#cc785c;"></i>Claude</button>
        <button class="chip brand" data-only-v="OpenAI"><i style="background:#1f1f1f;"></i>GPT</button>
        <button class="chip brand" data-only-v="Google"><i style="background:#16a34a;"></i>Gemini</button>
        <button class="chip brand" data-only-v="Meta"><i style="background:#0089f4;"></i>Muse</button>
      </div>
    </div>
    <div class="sec">
      <div class="sec-lbl"><span>思考强度（完整名 · 括号缩写）</span><button class="link-btn" id="fpEffAll">全档</button></div>
      <div class="eff-grid">${EFFORT_TABLE.map((e) => `<button class="chip ${state.enabledEfforts.has(e.key) ? "active" : ""}" data-eff="${e.key}"><span>${e.full}</span><span class="code">(${e.short})</span></button>`).join("")}</div>
    </div>
    <div class="sec">
      <div class="sec-lbl"><span>厂商 → 系列 → 档位校验（点档位名直接锁定）</span><span>${filtered.length} 显示</span></div>
      <div>${treeHtml}</div>
    </div>`;

  el.querySelectorAll('input[data-indet="1"]').forEach((cb) => {
    cb.indeterminate = true;
  });
  el.querySelector("#fpClose").onclick = () => {
    state.leftDrawer = null;
    renderAll();
  };
  el.querySelector("#fpAll").onclick = () => {
    resetFilters();
    state.enabledIds = new Set(MODELS.map((m) => m.id));
    state.enabledEfforts = new Set(EFFORT_TABLE.map((e) => e.key));
    state.onlyFrontier = false;
    state.presetMode = null;
    renderAll();
  };
  el.querySelector("#fpNone").onclick = () => {
    state.enabledIds = new Set();
    state.onlyFrontier = false;
    state.presetMode = null;
    renderAll();
  };
  el.querySelector("#fpInv").onclick = () => {
    const nx = new Set();
    MODELS.forEach((m) => {
      if (!state.enabledIds.has(m.id)) nx.add(m.id);
    });
    state.enabledIds = nx;
    state.presetMode = null;
    renderAll();
  };
  el.querySelector("#fpFront").onclick = () => {
    state.onlyFrontier = !state.onlyFrontier;
    renderAll();
  };
  el.querySelector("#fpEffAll").onclick = () => {
    state.enabledEfforts = new Set(EFFORT_TABLE.map((e) => e.key));
    renderAll();
  };
  el.querySelectorAll("[data-pm]").forEach(
    (b) =>
      (b.onclick = () => {
        const pm = b.getAttribute("data-pm");
        if (state.presetMode === pm) {
          state.presetMode = null;
          state.enabledIds = new Set(MODELS.map((m) => m.id));
        } else {
          state.presetMode = pm;
          state.enabledEfforts = new Set(EFFORT_TABLE.map((e) => e.key));
          state.enabledIds = new Set(
            pm === "maxEffort"
              ? MAX_EFFORT_IDS
              : pm === "maxScore"
                ? MAX_SCORE_IDS
                : MAX_COST_IDS,
          );
        }
        renderAll();
      }),
  );
  el.querySelectorAll("[data-eff]").forEach(
    (b) =>
      (b.onclick = () => {
        const k = b.getAttribute("data-eff");
        if (state.enabledEfforts.has(k)) state.enabledEfforts.delete(k);
        else state.enabledEfforts.add(k);
        state.presetMode = null;
        renderAll();
      }),
  );
  el.querySelectorAll("[data-only-v]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        const c = b.getAttribute("data-only-v");
        state.enabledIds = new Set(
          MODELS.filter((m) => m.creator === c).map((m) => m.id),
        );
        state.expandedVendors[c] = true;
        state.presetMode = null;
        renderAll();
      }),
  );
  el.querySelectorAll("[data-only-fam]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        const s = b.getAttribute("data-only-fam");
        state.enabledIds = new Set(
          MODELS.filter((m) => m.releaseSlug === s).map((m) => m.id),
        );
        state.pinnedSlugs = new Set([s]);
        state.primarySlug = s;
        state.presetMode = null;
        renderAll();
      }),
  );
  el.querySelectorAll("[data-exp-v]").forEach(
    (b) =>
      (b.onclick = () => {
        const c = b.getAttribute("data-exp-v");
        state.expandedVendors[c] = !state.expandedVendors[c];
        renderFilterDrawer();
      }),
  );
  el.querySelectorAll("[data-exp-fam]").forEach(
    (b) =>
      (b.onclick = () => {
        const s = b.getAttribute("data-exp-fam");
        state.expandedFamilies[s] = !state.expandedFamilies[s];
        renderFilterDrawer();
      }),
  );
  el.querySelectorAll("[data-chk-v]").forEach(
    (cb) =>
      (cb.onchange = () => {
        const c = cb.getAttribute("data-chk-v");
        MODELS.filter((m) => m.creator === c).forEach((m) =>
          cb.checked
            ? state.enabledIds.add(m.id)
            : state.enabledIds.delete(m.id),
        );
        state.presetMode = null;
        renderAll();
      }),
  );
  el.querySelectorAll("[data-chk-fam]").forEach(
    (cb) =>
      (cb.onchange = () => {
        const s = cb.getAttribute("data-chk-fam");
        MODELS.filter((m) => m.releaseSlug === s).forEach((m) =>
          cb.checked
            ? state.enabledIds.add(m.id)
            : state.enabledIds.delete(m.id),
        );
        state.presetMode = null;
        renderAll();
      }),
  );
  el.querySelectorAll("[data-chk-id]").forEach(
    (cb) =>
      (cb.onchange = () => {
        const id = cb.getAttribute("data-chk-id");
        cb.checked ? state.enabledIds.add(id) : state.enabledIds.delete(id);
        state.presetMode = null;
        renderAll();
      }),
  );
  el.querySelectorAll("[data-lock-id]").forEach(
    (sp) =>
      (sp.onclick = () => {
        lockExactConfig(sp.getAttribute("data-lock-id"));
      }),
  );
}

/* ── FULL Uncapped Leaderboard (ALL matching rows, ZERO 60-item cap!) ── */
function renderRankDrawer() {
  const el = document.getElementById("rankDrawer");
  const open = state.rankOpen;
  el.classList.toggle("open", open);
  document.getElementById("btnRank").classList.toggle("active", open);
  const ids = new Set(getFiltered().map((m) => m.id));
  const filtered = state.onlyFrontier ? getFiltered() : getBaseFiltered();
  document.getElementById("rankCnt").textContent = `${filtered.length}`;
  if (!open) return;

  if (state.rankSort === "intel")
    filtered.sort((a, b) => b.intel - a.intel || a.cost - b.cost);
  else if (state.rankSort === "value") {
    const ratio = (m) =>
      m.cost == null ? -Infinity : m.intel / Math.max(Number.EPSILON, m.cost);
    filtered.sort((a, b) => ratio(b) - ratio(a));
  } else
    filtered.sort(
      (a, b) =>
        (metricOf(a, sortKey(), view) ?? Infinity) -
        (metricOf(b, sortKey(), view) ?? Infinity),
    );

  const rowsHtml = filtered.length
    ? filtered
        .map((m, i) => {
          const logo = LOGOS[m.logoKey] || LOGOS[m.creator];
          const isExact = state.selected.get(m.releaseSlug) === m.id;
          const isFam = state.pinnedSlugs.has(m.releaseSlug);
          const rightVal = ["intel", "value"].includes(state.rankSort)
            ? fmtCost(m.cost)
            : formatMetric(sortKey(), metricOf(m, sortKey(), view));
          return `<div class="rk-row ${isExact ? "pinned-exact" : isFam ? "active" : ""}" data-rk-id="${m.id}" data-rk-slug="${m.releaseSlug}">
      <span class="num">${i + 1}</span>
      ${logo ? `<img src="${logo}"/>` : "<span></span>"}
      <span class="nm" style="color:${brandColor(m)};"><span class="nm-t">${ids.has(m.id) ? "" : "未入图 · "}${esc(cleanName(m))}</span><span class="ef">${esc(effShort(m.effort))}</span></span>
      <span class="sc">${m.intel.toFixed(1)}</span>
      <span class="cs">${rightVal}</span>
    </div>`;
        })
        .join("")
    : `<div style="padding:18px 8px;text-align:center;font-size:11px;color:var(--muted);">当前筛选无匹配配置<br/><button class="link-btn" id="rkResetEmpty" style="margin-top:6px;">恢复全量筛选</button></div>`;

  el.innerHTML = `
    <div class="d-hd">
      <div class="tg"><h3>完整榜单</h3><span class="d-badge">${filtered.length} 条（无截断）</span></div>
      <button class="d-close" id="rkClose">×</button>
    </div>
    <div class="rk-tabs">
      <button class="${state.rankSort === "intel" ? "active" : ""}" data-rs="intel">智能 ↓</button>
      <button class="${state.rankSort === "value" ? "active" : ""}" data-rs="value">性价比</button>
      <button class="${state.rankSort === "speed" ? "active" : ""}" data-rs="speed">最快 ↑</button>
      ${["cost", "apiCost", "tokens"].map((k) => `<button class="${state.rankSort === k ? "active" : ""}" data-rs="${k}">${axisShort[k]}</button>`).join("")}
    </div>
    <div class="sec-lbl">${esc(MODE_LABELS[profile.pricing])} · ${profile.currency} / 任务 · ${tokenShort()}</div><div class="rk-rows">${rowsHtml}</div>`;

  el.querySelector("#rkClose").onclick = () => {
    state.rankOpen = false;
    renderAll();
  };
  const re = el.querySelector("#rkResetEmpty");
  if (re)
    re.onclick = () => {
      resetFilters();
      renderAll();
    };
  el.querySelectorAll("[data-rs]").forEach(
    (b) =>
      (b.onclick = () => {
        state.rankSort = b.getAttribute("data-rs");
        renderRankDrawer();
      }),
  );
  el.querySelectorAll("[data-rk-id]").forEach((row) => {
    const id = row.getAttribute("data-rk-id");
    row.onmouseenter = () => {
      if (state.vpMode === "desktop") {
        state.hoverId = id;
        renderChartOnly();
      }
    };
    row.onmouseleave = () => {
      if (state.vpMode === "desktop" && state.hoverId === id) {
        state.hoverId = null;
        renderChartOnly();
      }
    };
    row.onclick = (e) => {
      e.stopPropagation();
      if (!ids.has(id))
        return notify(
          "当前坐标缺值或对数轴不支持零值。可在计价面板更换指标或改用线性费用轴",
        );
      lockExactConfig(id, e.shiftKey || e.metaKey || e.ctrlKey);
    };
  });
}

/* ── Histogram Drawer ── */
function buildHistSvg(
  values,
  minV,
  maxV,
  bins,
  color,
  activeVal,
  fmtFn,
  isLog,
) {
  const W = 286,
    H = 52,
    counts = new Array(bins).fill(0);
  const toN = (v) =>
    isLog
      ? (Math.log10(v) - Math.log10(minV)) /
        (Math.log10(maxV) - Math.log10(minV))
      : (v - minV) / (maxV - minV);
  values.forEach((v) => {
    counts[Math.max(0, Math.min(bins - 1, Math.floor(toN(v) * bins)))]++;
  });
  const maxC = Math.max(1, ...counts),
    ab =
      activeVal != null
        ? Math.max(0, Math.min(bins - 1, Math.floor(toN(activeVal) * bins)))
        : -1,
    bw = W / bins;
  const bars = counts
    .map(
      (c, i) =>
        `<rect x="${(i * bw + 1).toFixed(1)}" y="${(H - 14 - (c / maxC) * (H - 16)).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${((c / maxC) * (H - 16)).toFixed(1)}" rx="2" fill="${i === ab ? "#0071e3" : color}" opacity="${i === ab ? 1 : ab >= 0 ? 0.34 : 0.78}"/>`,
    )
    .join("");
  return `<svg class="hist-svg" viewBox="0 0 ${W} ${H}">${bars}<text x="0" y="${H - 2}" font-size="8.5" fill="#6e6e73">${fmtFn(minV)}</text><text x="${W / 2}" y="${H - 2}" text-anchor="middle" font-size="8.5" fill="#6e6e73">${fmtFn(isLog ? Math.sqrt(minV * maxV) : (minV + maxV) / 2)}</text><text x="${W}" y="${H - 2}" text-anchor="end" font-size="8.5" fill="#6e6e73">${fmtFn(maxV)}</text></svg>`;
}
function renderHistDrawer(activeModel) {
  const el = document.getElementById("histDrawer");
  const open = state.leftDrawer === "hist";
  el.classList.toggle("open", open);
  document.getElementById("btnHist").classList.toggle("active", open);
  if (!open) return;
  const src = getFiltered(),
    use = src,
    tLog = state.timeScale === "log";
  el.innerHTML = `
    <div class="d-hd"><div class="tg"><h3>分布直方图</h3><span class="d-badge">${use.length}</span></div><button class="d-close" id="hsClose">×</button></div>
    <div class="sec"><div class="sec-lbl"><strong>智能指数</strong><span>${activeModel ? activeModel.intel.toFixed(1) : ""}</span></div>${buildHistSvg(
      use.map((m) => m.intel),
      5,
      68,
      16,
      "#0071e3",
      activeModel?.intel,
      (v) => Math.round(v),
      false,
    )}</div>
    <div class="sec"><div class="sec-lbl"><strong>单任务费用 (对数分箱)</strong><span>${activeModel ? fmtCost(activeModel.cost) : ""}</span></div>${buildHistSvg(
      use.map((m) => m.cost).filter((v) => v > 0),
      ...positiveRange(use.map((m) => m.cost)),
      16,
      "#1f1f1f",
      activeModel?.cost,
      fmtCost,
      true,
    )}</div>
    <div class="sec"><div class="sec-lbl"><strong>单任务耗时 (${tLog ? "对数" : "线性"}分箱)</strong><span>${activeModel ? fmtTime(activeModel.time) : ""}</span></div>${buildHistSvg(
      use.map((m) => m.time).filter((v) => v > 0),
      tLog ? 25 : 0,
      tLog ? 3300 : 3200,
      16,
      "#cc785c",
      activeModel?.time,
      fmtTime,
      tLog,
    )}</div>`;
  el.querySelector("#hsClose").onclick = () => {
    state.leftDrawer = null;
    renderAll();
  };
}

const $ = (id) => document.getElementById(id);
let toastTimer;
function notify(message) {
  const out = $("notice");
  out.hidden = false;
  out.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (out.hidden = true), 3400);
}
function resetFilters() {
  view = {
    ...view,
    models: [],
    families: [],
    subFamilies: [],
    providers: [],
    hidden: [],
    open: false,
    latestOnly: false,
    modelEfforts: {},
    minScore: "",
    maxCost: "",
    maxTime: "",
    query: "",
    efforts: [],
    only: false,
  };
  state.search = $("searchInput").value = "";
  state.enabledIds = new Set(catalog.map((m) => m.id));
  state.enabledEfforts = new Set(EFFORT_TABLE.map((e) => e.key));
  state.onlyFrontier = false;
  state.presetMode = null;
}
function currentView() {
  const efforts = EFFORT_TABLE.filter((e) =>
    state.enabledEfforts.has(e.key),
  ).map((e) => e.key);
  const chosen = catalog.filter((m) => state.enabledIds.has(m.id));
  const models = [...new Set(chosen.map((m) => m.model))];
  const modelEfforts = { ...view.modelEfforts };
  if (chosen.length !== catalog.length)
    for (const name of models) {
      const allowed = chosen
        .filter((m) => m.model === name)
        .map((m) => m.effort);
      if (allowed.length < catalog.filter((m) => m.model === name).length)
        modelEfforts[name] = [
          ...new Set(
            allowed.filter(
              (e) =>
                !modelEfforts[name]?.length || modelEfforts[name].includes(e),
            ),
          ),
        ];
    }
  return {
    ...view,
    modelEfforts,
    x: state.xAxis,
    sort: sortKey(),
    query: state.search,
    only: state.onlyFrontier,
    models:
      state.enabledIds.size === catalog.length
        ? view.models
        : models.filter((m) => !view.models.length || view.models.includes(m)),
    efforts: efforts.length === EFFORT_TABLE.length ? [] : efforts,
    pinned: [...state.pinnedSlugs]
      .map(
        (slug) => state.selected.get(slug) || FAMILY_AUDIT[slug]?.maxEffort.id,
      )
      .filter(Boolean),
  };
}
function rebuild() {
  priced = applyPricing(catalog, profile);
  MODELS = candidatePool(priced);
  buildFamilies();
}
function loadView(s) {
  view = { ...defaults, ...s };
  if (profile.pricing === "api" && isCostAxis(view.x) && isCostAxis(view.y)) {
    view[view.x === "cost" ? "y" : "x"] = "score";
    notify("两轴费用相同，已保留当前费用并恢复智能指数");
  }
  state.search = $("searchInput").value = view.query;
  state.xAxis = view.x;
  state.rankSort = { score: "intel", time: "speed" }[view.sort] || view.sort;
  state.onlyFrontier = view.only;
  state.presetMode = null;
  state.enabledIds = new Set(catalog.map((m) => m.id));
  state.enabledEfforts = new Set(
    view.efforts.length ? view.efforts : EFFORT_TABLE.map((e) => e.key),
  );
  state.selected.clear();
  state.pinnedSlugs.clear();
  for (const id of view.pinned || []) {
    const m = catalog.find((x) => x.id === id);
    if (m) {
      state.pinnedSlugs.add(m.slug);
      state.selected.set(m.slug, id);
    }
  }
  state.primarySlug = state.pinnedSlugs.values().next().value || null;
  state.xClip = [0, 1];
  state.yClip = [0, 1];
  state.hoverId = null;
}
const historyStack = [];
function changeProfile(next, s, opts = {}) {
  if (!opts.undo) {
    historyStack.push({
      profile,
      view: currentView(),
      ids: [...state.enabledIds],
      axes: [state.xClip, state.yClip],
    });
    if (historyStack.length > 16) historyStack.shift();
  }
  profile = next;
  try {
    localStorage.setItem(profileKey, JSON.stringify(profile));
  } catch {
    notify("本机存储不可用，配置仅在本页生效");
  }
  rebuild();
  if (s) loadView(s);
  else {
    if (
      profile.pricing === "api" &&
      isCostAxis(state.xAxis) &&
      isCostAxis(view.y)
    ) {
      if (state.xAxis === "cost") view.y = "score";
      else state.xAxis = "score";
      notify("两轴费用相同，已恢复智能指数");
    }
    state.xClip = [0, 1];
    state.yClip = [0, 1];
  }
  if (opts.restore) {
    state.enabledIds = new Set(opts.restore.ids);
    [state.xClip, state.yClip] = opts.restore.axes;
  }
  if (opts.label) {
    state.leftDrawer = null;
    notify(opts.label);
  }
  renderAll();
}
function undo() {
  const prev = historyStack.pop();
  if (!prev) return notify("还没有可撤销的变更");
  changeProfile(prev.profile, prev.view, {
    undo: true,
    restore: prev,
    label: "已撤销上次变更",
  });
}
function changeAxis(key, dir = "x") {
  const other = dir === "x" ? view.y : state.xAxis;
  if (
    other === key ||
    (profile.pricing === "api" && isCostAxis(key) && isCostAxis(other))
  ) {
    const fallback = key === "score" ? "cost" : "score";
    if (dir === "x") view.y = fallback;
    else state.xAxis = fallback;
  }
  if (dir === "x") state.xAxis = key;
  else view.y = key;
  resetView();
}
let lastView;
function renderPricingDrawer() {
  const open = state.leftDrawer === "pricing",
    el = $("pricingDrawer");
  el.classList.toggle("open", open);
  $("btnPricing").classList.toggle("active", open);
  if (!open) return;
  const next = currentView();
  if (JSON.stringify(next) !== JSON.stringify(lastView)) lastView = next;
  mountBilling(el, {
    models: catalog,
    pricedModels: priced,
    profile,
    s: lastView,
    applyProfile: changeProfile,
    changePricingMode: (pricing) => changeProfile({ ...profile, pricing }),
    changeUnmatched: (unmatched) => changeProfile({ ...profile, unmatched }),
    notify,
    undo,
    close: () => {
      state.leftDrawer = null;
      renderAll();
    },
    changeAxis,
    update: (patch) => {
      Object.assign(view, patch);
      resetView();
    },
    status: statusText(),
    refresh: fetchData,
    active: getFocusContext(getFiltered()).activeModel,
  });
}
function statusText() {
  if (!snapshot) return "正在加载";
  const time = new Date(snapshot.updated).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${offline ? "读取失败，沿用上次数据" : snapshot.sync === "stale" ? "数据待更新" : "AA v" + snapshot.version} · ${time} 北京时间`;
}
function updateStatus(filtered) {
  const box = $("empty");
  box.hidden = filtered.length > 0;
  if (!filtered.length) {
    box.innerHTML =
      '当前筛选或坐标下没有可绘制的数据 <button class="chip">恢复全量 API 原价</button>';
    box.querySelector("button").onclick = () =>
      changeProfile({ ...profile, pricing: "api" }, defaults, {
        label: "已恢复默认视图，保留套餐",
      });
  }
  const missing = getBaseFiltered().length - filtered.length;
  const info =
    statusText() +
    (missing && !state.onlyFrontier
      ? " · " + missing + " 条缺值或不适用于对数轴"
      : "");
  $("scopeReadout").title = info;
  document.querySelector(".brand").title = info;
  if (offline || snapshot.sync === "stale")
    $("scopeReadout").textContent = "待更新 · " + $("scopeReadout").textContent;
  const btn = $("mBtnPricing");
  btn.textContent =
    profile.pricing === "api" ? "计价/导入" : MODE_LABELS[profile.pricing];
  $("btnPricing").lastElementChild.textContent =
    profile.pricing === "api" ? "计价/导入" : MODE_LABELS[profile.pricing];
}
function refreshCatalog(d) {
  const previous = catalog;
  const all =
    previous.length === 0 || previous.every((m) => state.enabledIds.has(m.id));
  const allEfforts = state.enabledEfforts.size === EFFORT_TABLE.length;
  catalog = decorateModels(d.models).map((m) => {
    const effort = m.effort || "unknown";
    if (!Object.hasOwn(EFF_MAP, effort)) {
      const entry = { key: effort, short: effort, full: effort, rank: -1 };
      EFFORT_TABLE.push(entry);
      EFF_MAP[effort] = entry;
      if (allEfforts) state.enabledEfforts.add(effort);
    }
    return {
      ...m,
      effort,
      shortName: m.name,
      releaseName: m.model,
      releaseSlug: m.slug,
      creator: m.provider,
      intel: m.score,
      logoKey:
        { Anthropic: "claude", Google: "gemini" }[m.provider] || m.provider,
      color: colors[m.provider] || "#556681",
    };
  });
  if (!snapshot) {
    try {
      const saved = localStorage.getItem(profileKey);
      if (saved)
        profile = validateProfileV1(JSON.parse(saved), catalog).profile;
    } catch {
      notify("保存的配置未通过当前目录校验，已使用 API 原价");
    }
  }
  snapshot = d;
  state.enabledIds = new Set(
    catalog.filter((m) => all || state.enabledIds.has(m.id)).map((m) => m.id),
  );
  rebuild();
  renderAll();
}
let loading = false,
  timer;
async function fetchData() {
  if (loading) return;
  loading = true;
  clearTimeout(timer);
  try {
    const response = await fetch("./models.json", {
      cache: "no-store",
      signal: AbortSignal.timeout(18000),
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    const d = await response.json();
    if (
      !Array.isArray(d.models) ||
      !d.models.length ||
      !Number.isFinite(Date.parse(d.updated)) ||
      d.models.some(
        (m) =>
          !m ||
          !Number.isFinite(m.score) ||
          ![m.provider, m.name, m.model, m.id, m.slug, m.effort].every(
            (v) => typeof v === "string" && !/[<>"&]/.test(v),
          ) ||
          !/^[-a-zA-Z0-9_.]+$/.test(m.slug),
      )
    )
      throw Error("数据格式错误");
    offline = false;
    if (d.updated !== snapshot?.updated) refreshCatalog(d);
    else {
      snapshot = d;
      renderAll();
    }
  } catch (e) {
    console.error(e);
    offline = true;
    if (!snapshot) {
      $("empty").innerHTML =
        '暂时无法读取模型数据 <button class="chip">重新加载</button>';
      $("empty").querySelector("button").onclick = fetchData;
    } else renderAll();
  } finally {
    loading = false;
    const time = Date.now() % 86400000;
    timer = setTimeout(
      fetchData,
      offline || snapshot?.sync === "stale"
        ? 900000
        : (86400000 + 900000 - time) % 86400000 || 86400000,
    );
  }
}
function startData() {
  if (window.aaSnapshot) return refreshCatalog(window.aaSnapshot);
  fetchData();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) fetchData();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      state.leftDrawer = null;
      state.rankOpen = false;
      hideDisambig();
      if (snapshot) renderAll();
    }
  });
}

function renderBottomDock() {
  const dock = document.getElementById("bottomDock");
  dock.innerHTML = `
    <span class="lbl">样式</span>
    <button class="td-btn ${state.nodeStyle === "logo" ? "active" : ""}" data-act="nstyle" data-val="logo">Logo</button>
    <button class="td-btn ${state.nodeStyle === "dot" ? "active" : ""}" data-act="nstyle" data-val="dot">圆点</button>
    <span class="stepper"><button data-act="lscale" data-val="-1">−</button><span>${Math.round(state.logoScale * 100)}%</span><button data-act="lscale" data-val="1">+</button></span>
    <span class="stepper"><button data-act="fscale" data-val="-1">A-</button><span>${Math.round(state.fontScale * 100)}%</span><button data-act="fscale" data-val="1">A+</button></span>
    <span class="sep"></span>
    <button class="td-btn ${isZoomed() ? "active" : ""}" data-act="focusview">聚焦主力</button>
    <span class="sep"></span>
    <button class="td-btn scale ${state.timeScale === "linear" ? "active" : ""}" data-act="tscale" data-val="linear">线性</button>
    <button class="td-btn scale ${state.timeScale === "log" ? "active" : ""}" data-act="tscale" data-val="log">对数</button>
    <button class="td-btn proj ${state.timeProj === "dual" ? "active" : ""}" data-act="tproj" data-val="dual">双轴</button>
    <button class="td-btn proj ${state.timeProj === "proj" ? "active" : ""}" data-act="tproj" data-val="proj">投影</button>
    <span class="sep"></span>
    <button class="td-btn axis ${state.xAxis === "cost" ? "active" : ""}" data-act="xaxis" data-val="cost">X费</button>
    <button class="td-btn axis ${state.xAxis === "time" ? "active" : ""}" data-act="xaxis" data-val="time">X时</button>
    <button class="td-btn axis ${state.xAxis === "tokens" ? "active" : ""}" data-act="xaxis" data-val="tokens">Token</button>`;
  dock.querySelectorAll("[data-act]").forEach(
    (el) =>
      (el.onclick = (e) => {
        e.stopPropagation();
        const act = el.getAttribute("data-act"),
          val = el.getAttribute("data-val");
        if (act === "nstyle") state.nodeStyle = val;
        if (act === "lscale")
          state.logoScale = Math.max(
            0.65,
            Math.min(1.8, +(state.logoScale + +val * 0.15).toFixed(2)),
          );
        if (act === "fscale")
          state.fontScale = Math.max(
            0.75,
            Math.min(1.5, +(state.fontScale + +val * 0.1).toFixed(2)),
          );
        if (act === "focusview") {
          if (isZoomed()) {
            state.xClip = [0, 1];
            state.yClip = [0, 1];
          } else {
            state.xClip = state.xAxis === "time" ? [0.22, 0.96] : [0.28, 0.88];
            state.yClip = [0.14, 0.99];
          }
        }
        if (act === "tscale") state.timeScale = val;
        if (act === "tproj") state.timeProj = val;
        if (act === "xaxis") return changeAxis(val);
        renderAll();
      }),
  );
}

/* ── Axis Brushes (Desktop) ── */
function layoutBrushes() {
  if (state.vpMode !== "desktop") return;
  const w = window.innerWidth,
    h = window.innerHeight,
    p = lastPad;
  const xb = document.getElementById("xBrush"),
    yb = document.getElementById("yBrush");
  xb.style.left = p.l + "px";
  xb.style.width = Math.max(60, w - p.l - p.r) + "px";
  xb.style.top = h - p.b + 24 + "px";
  yb.style.top = p.t + "px";
  yb.style.height = Math.max(60, h - p.t - p.b) + "px";
  yb.style.left = p.l - 58 + "px";

  document.getElementById("xFill").style.left = state.xClip[0] * 100 + "%";
  document.getElementById("xFill").style.width =
    (state.xClip[1] - state.xClip[0]) * 100 + "%";
  document.getElementById("xThumbLo").style.left = state.xClip[0] * 100 + "%";
  document.getElementById("xThumbHi").style.left = state.xClip[1] * 100 + "%";

  const yt = (1 - state.yClip[1]) * 100,
    ybPct = (1 - state.yClip[0]) * 100;
  document.getElementById("yFill").style.top = yt + "%";
  document.getElementById("yFill").style.height = ybPct - yt + "%";
  document.getElementById("yThumbHi").style.top = yt + "%";
  document.getElementById("yThumbLo").style.top = ybPct + "%";
}
function attachBrushDrag() {
  const drag = (el, fn) => {
    el.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const sx = e.clientX,
        sy = e.clientY,
        x0 = state.xClip[0],
        x1 = state.xClip[1],
        y0 = state.yClip[0],
        y1 = state.yClip[1];
      const mv = (ev) => {
        fn(ev.clientX - sx, ev.clientY - sy, x0, x1, y0, y1);
        layoutBrushes();
        renderChartOnly();
        updateScopeReadout();
      };
      const up = () => {
        el.removeEventListener("pointermove", mv);
        el.removeEventListener("pointerup", up);
      };
      el.addEventListener("pointermove", mv);
      el.addEventListener("pointerup", up);
    });
  };
  const xSpan = () => Math.max(80, window.innerWidth - lastPad.l - lastPad.r);
  const ySpan = () => Math.max(80, window.innerHeight - lastPad.t - lastPad.b);
  drag(document.getElementById("xThumbLo"), (dx, _, x0, x1) => {
    state.xClip[0] = Math.max(0, Math.min(x1 - 0.06, x0 + dx / xSpan()));
  });
  drag(document.getElementById("xThumbHi"), (dx, _, x0, x1) => {
    state.xClip[1] = Math.min(1, Math.max(x0 + 0.06, x1 + dx / xSpan()));
  });
  drag(document.getElementById("xFill"), (dx, _, x0, x1) => {
    const d = x1 - x0;
    const lo = Math.max(0, Math.min(1 - d, x0 + dx / xSpan()));
    state.xClip = [lo, lo + d];
  });
  drag(document.getElementById("yThumbHi"), (_, dy, __, ___, y0, y1) => {
    state.yClip[1] = Math.min(1, Math.max(y0 + 0.06, y1 - dy / ySpan()));
  });
  drag(document.getElementById("yThumbLo"), (_, dy, __, ___, y0, y1) => {
    state.yClip[0] = Math.max(0, Math.min(y1 - 0.06, y0 - dy / ySpan()));
  });
  drag(document.getElementById("yFill"), (_, dy, __, ___, y0, y1) => {
    const d = y1 - y0;
    const lo = Math.max(0, Math.min(1 - d, y0 - dy / ySpan()));
    state.yClip = [lo, lo + d];
  });
}

/* ── Main Chart SVG Renderer (NO fixed 20-label cap, true dynamic collision engine!) ── */
function renderChartOnly() {
  const host = document.getElementById("canvasHost");
  const w = window.innerWidth,
    h = window.innerHeight;
  lastSvgBox = { w, h };
  const isPort = state.vpMode === "compact-port";
  const isLand = state.vpMode === "compact-land";
  const isDesk = state.vpMode === "desktop";
  const s4k = state.is4k ? Math.min(1.85, w / 1960) : 1;

  const filtered = getFiltered();
  const ctx = getFocusContext(filtered);
  const showRightAxis =
    ctx.isFocusing &&
    view.y === "score" &&
    state.xAxis !== "time" &&
    ctx.focusGroups.every((g) => g.every((m) => m.time > 0));
  renderCompareStrip(ctx);
  const strip = document.getElementById("compareStrip");
  const stripHeight = ctx.locked
    ? Math.ceil(h - strip.getBoundingClientRect().top) + 28
    : 0;

  const pad = isPort
    ? { t: 62, r: showRightAxis ? 74 : 18, b: ctx.locked ? 132 : 82, l: 34 }
    : isLand
      ? { t: 66, r: showRightAxis ? 80 : 22, b: ctx.locked ? 102 : 30, l: 42 }
      : {
          t: state.is4k ? 84 : 70,
          r: state.rankOpen
            ? state.is4k
              ? 390
              : 334
            : showRightAxis
              ? 86
              : 42,
          b: state.is4k ? 116 : 98,
          l: state.is4k ? 98 : 74,
        };
  const inset = (k) =>
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--safe-" + k,
      ),
    ) || 0;
  pad.t += inset("t");
  pad.l += inset("l");
  pad.r += inset("r");
  pad.b += inset("b");
  if (isPort) pad.l = 42;
  if (view.y !== "score") pad.l += 21;
  if (state.is4k) {
    pad.r += 42;
    pad.t += 14;
  }
  if (ctx.locked) pad.b = Math.max(pad.b, stripHeight + (isDesk ? 30 : 0));
  lastPad = pad;

  const dom = getDomain();
  const pw = Math.max(40, w - pad.l - pad.r),
    ph = Math.max(40, h - pad.t - pad.b);
  const xOf = (v) =>
    pad.l +
    ((transform(state.xAxis, v) - dom.logMin) / (dom.logMax - dom.logMin)) * pw;
  const yOf = (v) => pad.t + (1 - (v - dom.yMin) / (dom.yMax - dom.yMin)) * ph;

  // Compute Pareto frontier on CURRENT filtered set & CURRENT X axis!
  const paretoSet = computeParetoIds(filtered);
  const paretoModels = filtered
    .filter((m) => paretoSet.has(m.id))
    .sort((a, b) => xVal(a) - xVal(b));
  const paretoPts = paretoModels.map((m) => [xOf(xVal(m)), yOf(yVal(m))]);

  const groups = {};
  filtered.forEach((m) => {
    (groups[m.releaseSlug] = groups[m.releaseSlug] || []).push(m);
  });
  const effortTrajs = Object.values(groups)
    .filter((a) => a.length >= 2)
    .map((a) => a.sort((x, y) => xVal(x) - xVal(y)));

  const tMin = state.timeScale === "log" ? 25 : 0;
  const tMax = state.timeScale === "log" ? 3400 : 3300;
  const yTimeOf = (sec) => {
    const r =
      state.timeScale === "log"
        ? (Math.log10(Math.max(25, sec)) - Math.log10(tMin)) /
          (Math.log10(tMax) - Math.log10(tMin))
        : (sec - tMin) / Math.max(1, tMax - tMin);
    return pad.t + (1 - Math.max(0, Math.min(1, r))) * ph;
  };

  let svg = `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
    <defs><clipPath id="plotClip"><rect x="${pad.l}" y="${pad.t}" width="${pw}" height="${ph}"/></clipPath></defs>`;

  const crossX =
    ctx.isFocusing && ctx.activeModel ? xOf(xVal(ctx.activeModel)) : -999;
  const crossY =
    ctx.isFocusing && ctx.activeModel ? yOf(yVal(ctx.activeModel)) : -999;

  // X Ticks
  const xTicks = ticks(state.xAxis, dom.logMin, dom.logMax, pw).map((v) => [
    v,
    formatMetric(state.xAxis, v),
  ]);
  const caption = axisTitle(view.y) + "  /  " + axisTitle(state.xAxis);
  svg += `<text text-anchor="middle" x="${pad.l + pw / 2}" y="${pad.t - 7}" fill="#64748b" font-size="${(isPort ? 8.6 : 10) * s4k}">${esc(caption)}</text>`;
  let lastTX = -999;
  const minTickGap = (isPort ? 52 : 61) * s4k;
  xTicks.forEach(([v, lbl]) => {
    const x = xOf(v);
    if (x < pad.l - 1 || x > w - pad.r + 1) return;
    svg += `<line x1="${x}" y1="${pad.t}" x2="${x}" y2="${h - pad.b}" stroke="rgba(0,0,0,0.048)" stroke-width="1"/>`;
    if (x - lastTX >= minTickGap && Math.abs(x - crossX) > 30) {
      lastTX = x;
      svg += `<text x="${x}" y="${h - pad.b + (isLand ? 13 : 16)}" text-anchor="middle" font-size="${(isPort ? 9 : 10) * s4k}" font-weight="500" fill="rgba(29,29,31,0.52)">${lbl}</text>`;
    }
  });

  // Y Ticks
  for (const it of ticks(view.y, dom.yMin, dom.yMax, ph, true)) {
    const y = yOf(it);
    svg += `<line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" stroke="rgba(0,0,0,0.048)" stroke-width="1"/>`;
    if (Math.abs(y - crossY) > 14) {
      svg += `<text x="${pad.l - 8}" y="${y + 3.5}" text-anchor="end" font-size="${(isPort ? 9 : 10) * s4k}" font-weight="500" fill="rgba(29,29,31,0.52)">${formatMetric(view.y, inverse(view.y, it))}</text>`;
    }
  }

  // Dynamic Right Y-Axis (Linear default! Cleanly shows PRIMARY series pills only so zero multi-line spaghetti!)
  if (showRightAxis && ctx.primaryGroup) {
    const rx = w - pad.r;
    svg += `<line x1="${rx}" y1="${pad.t}" x2="${rx}" y2="${h - pad.b}" stroke="rgba(234,88,12,0.55)" stroke-width="1.3"/>`;
    svg += `<text x="${rx}" y="${pad.t - 7}" text-anchor="end" font-size="${(isPort ? 8.2 : 9.5) * s4k}" font-weight="700" fill="#ea580c">↑ 耗时 (${state.timeScale === "linear" ? "线性" : "对数"})</text>`;

    const pIdx = ctx.focusGroups.indexOf(ctx.primaryGroup);
    const pSty = seriesStyle(
      ctx.primaryGroup[0].releaseSlug,
      Math.max(0, pIdx),
      ctx.focusGroups,
    );
    // Subtle tick markers for non-primary compared series
    if (ctx.isMulti) {
      ctx.focusGroups.forEach((g, gi) => {
        if (g === ctx.primaryGroup) return;
        const gc = seriesStyle(g[0].releaseSlug, gi, ctx.focusGroups).color;
        g.forEach((m) => {
          const ty = yTimeOf(m.time);
          svg += `<line x1="${rx - 4}" y1="${ty}" x2="${rx + 4}" y2="${ty}" stroke="${gc}" stroke-width="2"/>`;
        });
      });
    }
    const pills = ctx.primaryGroup
      .map((m) => ({ m, trueY: yTimeOf(m.time), pillY: yTimeOf(m.time) }))
      .sort((a, b) => b.trueY - a.trueY);
    const pillH = isPort || isLand ? 14 : 16;
    for (let i = 1; i < pills.length; i++)
      if (pills[i - 1].pillY - pills[i].pillY < pillH + 2)
        pills[i].pillY = pills[i - 1].pillY - pillH - 2;
    const occ = [];
    const pillW = isPort || isLand ? 62 : 70;
    pills.forEach(({ m, trueY, pillY }) => {
      const col = ctx.isMulti ? pSty.color : timeColor(m.time);
      occ.push(pillY, trueY);
      const isEx = state.selected.get(m.releaseSlug) === m.id;
      svg += `<path d="M ${rx} ${trueY} L ${rx + 4} ${trueY} L ${rx + 6} ${pillY}" fill="none" stroke="${col}" stroke-width="${isEx ? 2.2 : 1.3}"/>`;
      svg += `<rect x="${rx + 6}" y="${pillY - pillH / 2}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${col}" stroke="${isEx ? "#111" : "none"}" stroke-width="${isEx ? 1.5 : 0}"/>`;
      svg += `<text x="${rx + 6 + pillW / 2}" y="${pillY + 3}" text-anchor="middle" font-size="${(isPort || isLand ? 7.4 : 8.3) * s4k}" font-weight="700" fill="#fff">${esc(effShort(m.effort))} ${fmtTime(m.time)}</text>`;
    });
    const rTicks =
      state.timeScale === "log"
        ? [
            [30, "30s"],
            [60, "1m"],
            [300, "5m"],
            [600, "10m"],
            [1200, "20m"],
            [3000, "50m"],
          ]
        : [
            [0, "0m"],
            [600, "10m"],
            [1200, "20m"],
            [1800, "30m"],
            [2400, "40m"],
            [3000, "50m"],
          ];
    rTicks.forEach(([sec, lbl]) => {
      const ty = yTimeOf(sec);
      if (
        ty < pad.t - 2 ||
        ty > h - pad.b + 2 ||
        occ.some((o) => Math.abs(o - ty) < 16)
      )
        return;
      svg += `<text x="${rx + 8}" y="${ty + 3.2}" font-size="${(isPort ? 8 : 9.2) * s4k}" fill="rgba(234,88,12,0.72)">${lbl}</text>`;
    });
  }

  // Exact Crosshair Guides (locked to exact config!)
  if (ctx.isFocusing && ctx.activeModel) {
    const am = ctx.activeModel;
    const ax = xOf(xVal(am)),
      ay = yOf(yVal(am)),
      bCol = brandColor(am);
    if (ax >= pad.l && ax <= w - pad.r && ay >= pad.t && ay <= h - pad.b) {
      svg += `<line x1="${pad.l}" y1="${ay}" x2="${ax}" y2="${ay}" stroke="${hexRgba(bCol, 0.5)}" stroke-width="1" stroke-dasharray="3 3"/>`;
      svg += `<line x1="${ax}" y1="${ay}" x2="${ax}" y2="${h - pad.b}" stroke="${hexRgba(bCol, 0.5)}" stroke-width="1" stroke-dasharray="3 3"/>`;
      svg += `<rect x="${pad.l - 38}" y="${ay - 8}" width="34" height="16" rx="8" fill="${bCol}"/>`;
      svg += `<text x="${pad.l - 21}" y="${ay + 3}" text-anchor="middle" font-size="8.6" font-weight="700" fill="#fff">${formatMetric(view.y, metricOf(am, view.y, view))}</text>`;
      const xTxt = formatMetric(state.xAxis, xVal(am));
      svg += `<rect x="${ax - 26}" y="${h - pad.b + 2}" width="52" height="16" rx="8" fill="${bCol}"/>`;
      svg += `<text x="${ax}" y="${h - pad.b + 13}" text-anchor="middle" font-size="8.6" font-weight="700" fill="#fff">${xTxt}</text>`;
    }
  }

  svg += `<g clip-path="url(#plotClip)">`;

  // Quiet background trajectories
  const focusSlugSet = new Set(ctx.focusGroups.map((g) => g[0].releaseSlug));
  const paretoSegs = [];
  for (let i = 0; i < paretoPts.length - 1; i++)
    paretoSegs.push([
      paretoPts[i][0],
      paretoPts[i][1],
      paretoPts[i + 1][0],
      paretoPts[i + 1][1],
    ]);
  const trajSegs = [];
  effortTrajs.forEach((arr) => {
    if (!view.connections || focusSlugSet.has(arr[0].releaseSlug)) return;
    const pts = arr.map((m) => [xOf(xVal(m)), yOf(yVal(m))]);
    for (let i = 0; i < pts.length - 1; i++)
      trajSegs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
    svg += `<path d="${linePath(pts)}" fill="none" stroke="${hexRgba(brandColor(arr[0]), ctx.isFocusing ? 0.03 : 0.1)}" stroke-width="1"/>`;
  });

  // Pareto frontier straight line
  if (paretoPts.length >= 2 && view.line !== "隐藏") {
    svg += `<path d="${linePath(paretoPts)}" fill="none" stroke="rgba(0,113,227,${ctx.isFocusing ? 0.18 : view.opacity / 100})" stroke-dasharray="${view.line === "虚线" ? "7 4" : view.line === "点线" ? "2 4" : "none"}" stroke-width="${1.8 * s4k}" stroke-linejoin="round"/>`;
  }

  // Focused trajectories (Distinct dashes for same-vendor series + NON-AMBIGUOUS primary time curve!)
  const focusLineSegs = [];
  if (ctx.isFocusing) {
    const rx = w - pad.r;
    ctx.focusGroups.forEach((grp, gi) => {
      const sty = seriesStyle(grp[0].releaseSlug, gi, ctx.focusGroups);
      const isPrim = grp === ctx.primaryGroup;
      const perfPts = grp.map((m) => [xOf(xVal(m)), yOf(yVal(m))]);
      const timePts = grp.map((m) => [xOf(xVal(m)), yTimeOf(m.time)]);
      for (let i = 0; i < perfPts.length - 1; i++)
        focusLineSegs.push([
          perfPts[i][0],
          perfPts[i][1],
          perfPts[i + 1][0],
          perfPts[i + 1][1],
        ]);

      if (showRightAxis) {
        const drawTimeLine = !ctx.isMulti || isPrim || state.showAllTimeLines;
        if (state.timeProj === "dual") {
          if (drawTimeLine) {
            grp.forEach((m, i) => {
              const isEx = state.selected.get(m.releaseSlug) === m.id;
              svg += `<line x1="${perfPts[i][0]}" y1="${perfPts[i][1]}" x2="${perfPts[i][0]}" y2="${timePts[i][1]}" stroke="${ctx.isMulti ? sty.color : timeColor(m.time)}" stroke-width="${isEx ? 1.5 : 0.9}" stroke-dasharray="2 3" opacity="${isPrim ? 0.52 : 0.28}"/>`;
            });
            if (timePts.length >= 2) {
              svg += `<path d="${linePath(timePts)}" fill="none" stroke="${ctx.isMulti ? sty.color : "#ea580c"}" stroke-width="${isPrim ? 2.0 : 1.4}" stroke-dasharray="5 4" opacity="${isPrim ? 0.95 : 0.65}"/>`;
            }
          }
          timePts.forEach(([tx, ty], i) => {
            const m = grp[i],
              col = ctx.isMulti ? sty.color : timeColor(m.time);
            const sz =
              ctx.exactModel && m.id === ctx.exactModel.id
                ? 5.8
                : isPrim
                  ? 4.4
                  : 3.2;
            svg += `<polygon points="${tx},${ty - sz} ${tx + sz},${ty} ${tx},${ty + sz} ${tx - sz},${ty}" fill="${col}" stroke="#fff" stroke-width="1.2" opacity="${drawTimeLine ? 1 : 0.55}"/>`;
          });
        } else {
          // Projection elbow mode
          if (drawTimeLine) {
            grp.forEach((m, i) => {
              const [px, py] = perfPts[i],
                ty = yTimeOf(m.time),
                col = ctx.isMulti ? sty.color : timeColor(m.time);
              const ex = Math.min(
                rx - 18,
                Math.max(px + 20, px + (rx - px) * 0.42),
              );
              const isEx = state.selected.get(m.releaseSlug) === m.id;
              svg += `<path d="M ${px} ${py} L ${ex} ${py} L ${ex} ${ty} L ${rx} ${ty}" fill="none" stroke="${col}" stroke-width="${isEx ? 2.0 : 1.25}" stroke-dasharray="${isEx ? "none" : "4 3"}" opacity="${isEx ? 0.95 : 0.55}"/>`;
            });
          }
        }
      }
      if (perfPts.length >= 2) {
        svg += `<path d="${linePath(perfPts)}" fill="none" stroke="${sty.color}" stroke-width="${(isPrim ? 2.5 : 2.0) * s4k}" ${sty.dash ? `stroke-dasharray="${sty.dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`;
      }
    });
  }

  // Nodes
  const focusIds = new Set(ctx.focusGroups.flat().map((m) => m.id));
  const hitPts = [];
  const nodeObs = [];
  filtered.forEach((m) => {
    const x = xOf(xVal(m)),
      y = yOf(yVal(m));
    if (
      x < pad.l - 4 ||
      x > w - pad.r + 4 ||
      y < pad.t - 4 ||
      y > h - pad.b + 4
    )
      return;
    const front = paretoSet.has(m.id);
    const isSib = focusIds.has(m.id);
    const isEx = state.selected.get(m.releaseSlug) === m.id;
    const isHov = ctx.hovModel && m.id === ctx.hovModel.id;
    const bCol = brandColor(m);
    const faded = ctx.isFocusing && !isSib;
    const op = faded ? 0.14 : front || isSib || isEx || isHov ? 1 : 0.86;
    hitPts.push({ m, x, y });

    if (state.nodeStyle === "dot" && !(isSib && ctx.isFocusing)) {
      const r = (isEx ? 6.8 : front ? 5.1 : 4.2) * state.logoScale * s4k;
      nodeObs.push([x - r - 2, y - r - 2, x + r + 2, y + r + 2]);
      svg += `<circle cx="${x}" cy="${y}" r="${r}" fill="${bCol}" opacity="${op}" stroke="${isEx ? "#0071e3" : "#fff"}" stroke-width="${isEx ? 2.6 : front ? 1.4 : 0.9}"/>`;
    } else {
      const base = isEx
        ? 22
        : isHov
          ? 20
          : isSib && ctx.isFocusing
            ? 16.5
            : front
              ? 16
              : 13.5;
      const sz = base * state.logoScale * (isPort ? 0.92 : s4k);
      nodeObs.push([
        x - sz / 2 - 1.5,
        y - sz / 2 - 1.5,
        x + sz / 2 + 1.5,
        y + sz / 2 + 1.5,
      ]);
      if (isEx)
        svg += `<circle cx="${x}" cy="${y}" r="${sz * 0.72}" fill="none" stroke="#0071e3" stroke-width="2" opacity="0.85"/>`;
      svg += `<rect x="${x - sz / 2}" y="${y - sz / 2}" width="${sz}" height="${sz}" rx="${sz * 0.24}" fill="#fff" opacity="${op}" stroke="${isEx ? "#0071e3" : isHov || isSib ? bCol : front ? hexRgba(bCol, 0.55) : "rgba(0,0,0,0.12)"}" stroke-width="${isEx ? 2 : isHov ? 1.8 : isSib && ctx.isFocusing ? 1.4 : front ? 1.15 : 0.75}"/>`;
      const logo = LOGOS[m.logoKey] || LOGOS[m.creator];
      if (logo)
        svg += `<image href="${logo}" x="${x - sz * 0.42}" y="${y - sz * 0.42}" width="${sz * 0.84}" height="${sz * 0.84}" opacity="${op}" preserveAspectRatio="xMidYMid meet"/>`;
    }
  });
  lastHitPts = hitPts;

  // Dynamic Obstacle Boxes for ALL visible floating panels
  const panelObs = [];
  const addRect = (id) => {
    const el = document.getElementById(id);
    if (el && el.getClientRects().length) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0)
        panelObs.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]);
    }
  };
  [
    "desktopMatrix",
    "filterDrawer",
    "histDrawer",
    "pricingDrawer",
    "rankDrawer",
    "compactCmpDrawer",
    "compareStrip",
  ].forEach(addRect);

  // ── Dynamic Editorial Right-First Label Engine (NO arbitrary 20-label cap!) ──
  const placed = [];
  let overlapCount = 0;
  const visiblePeakBySlug = {};
  filtered.forEach((m) => {
    const x = xOf(xVal(m)),
      y = yOf(yVal(m));
    if (
      x < pad.l + 4 ||
      x > w - pad.r - 4 ||
      y < pad.t + 4 ||
      y > h - pad.b - 4
    )
      return;
    if (
      !visiblePeakBySlug[m.releaseSlug] ||
      m.intel > visiblePeakBySlug[m.releaseSlug].intel
    )
      visiblePeakBySlug[m.releaseSlug] = m;
  });
  const allVisiblePeaks = Object.values(visiblePeakBySlug);
  const labeledSlugs = new Set();

  const tryPlace = (
    x,
    y,
    txt,
    fs,
    weight,
    color,
    op,
    hardSegs,
    softSegs,
    allowFlip = true,
    isPeak = false,
  ) => {
    const tw = measurePx(txt, fs, weight),
      th = fs + 2;
    const half =
      (state.nodeStyle === "dot" ? 5.2 : 8.5) *
      state.logoScale *
      (isPort ? 0.92 : s4k);
    const gap = half + 6;
    const cands = [
      { bx: x + gap, by: y - th / 2, anc: "start", pen: 0, tick: null },
      { bx: x + gap, by: y - th / 2 - 11, anc: "start", pen: 16, tick: null },
      { bx: x + gap, by: y - th / 2 + 11, anc: "start", pen: 18, tick: null },
      {
        bx: x + gap + 11,
        by: y - th / 2,
        anc: "start",
        pen: 26,
        tick: [x + half + 1, y, x + gap + 8.5, y],
      },
      { bx: x + gap, by: y - th / 2 - 18, anc: "start", pen: 32, tick: null },
      { bx: x + gap, by: y - th / 2 + 18, anc: "start", pen: 34, tick: null },
    ];
    if (allowFlip) {
      cands.push(
        {
          bx: x - tw / 2,
          by: y - half - th - 4,
          anc: "middle",
          pen: 42,
          tick: null,
        },
        { bx: x - gap - tw, by: y - th / 2, anc: "end", pen: 56, tick: null },
        {
          bx: x - tw / 2,
          by: y + half + 4,
          anc: "middle",
          pen: 72,
          tick: null,
        },
      );
    }
    let best = null,
      bestScore = Infinity;
    for (const c of cands) {
      if (
        c.bx < pad.l + 2 ||
        c.bx + tw > w - pad.r - 2 ||
        c.by < pad.t + 2 ||
        c.by + th > h - pad.b - 2
      )
        continue;
      const box = [c.bx - 2, c.by - 1.5, c.bx + tw + 2, c.by + th + 1.5];
      if (
        panelObs.some((p) => rectHit(box, p)) ||
        placed.some((p) => rectHit(box, p)) ||
        nodeObs.some((n) => rectHit(box, n))
      )
        continue;
      let score = c.pen;
      for (const s of hardSegs) {
        if (segRectHit(s[0], s[1], s[2], s[3], box)) score += 600;
      }
      for (const s of softSegs) {
        if (segRectHit(s[0], s[1], s[2], s[3], box)) score += 50;
      }
      if (score < bestScore) {
        bestScore = score;
        best = {
          ...c,
          box,
          tx:
            c.anc === "end"
              ? c.bx + tw
              : c.anc === "middle"
                ? c.bx + tw / 2
                : c.bx,
          ty: c.by + fs - 0.5,
        };
      }
    }
    if (!best || bestScore >= 600) return false;
    if (placed.some((p) => rectHit(best.box, p))) overlapCount++;
    placed.push(best.box);
    if (best.tick && bestScore < 600)
      svg += `<line x1="${best.tick[0]}" y1="${best.tick[1]}" x2="${best.tick[2]}" y2="${best.tick[3]}" stroke="${hexRgba(color, 0.34)}" stroke-width="0.9"/>`;
    svg += `<text x="${best.tx}" y="${best.ty}" text-anchor="${best.anc}" font-size="${fs.toFixed(1)}" font-weight="${weight}" fill="${color}" opacity="${op}" stroke="#f6f7f9" stroke-width="3.4" stroke-linejoin="round" paint-order="stroke">${esc(txt)}</text>`;
    return true;
  };

  if (ctx.isFocusing) {
    const peakIds = new Set(
      ctx.focusGroups
        .map((g) => {
          const vis = g.filter((m) => {
            const mx = xOf(xVal(m)),
              my = yOf(yVal(m));
            return (
              mx >= pad.l + 2 &&
              mx <= w - pad.r - 2 &&
              my >= pad.t + 2 &&
              my <= h - pad.b - 2
            );
          });
          return vis.length
            ? [...vis].sort((a, b) => b.intel - a.intel)[0].id
            : null;
        })
        .filter(Boolean),
    );
    const ordered = [...ctx.focusGroups.flat()].sort((a, b) => {
      const pa =
        (ctx.exactModel?.id === a.id ? 4 : 0) + (peakIds.has(a.id) ? 2 : 0);
      const pb =
        (ctx.exactModel?.id === b.id ? 4 : 0) + (peakIds.has(b.id) ? 2 : 0);
      return pb - pa || b.intel - a.intel;
    });
    ordered.forEach((m) => {
      const x = xOf(xVal(m)),
        y = yOf(yVal(m));
      if (
        x < pad.l + 2 ||
        x > w - pad.r - 2 ||
        y < pad.t + 2 ||
        y > h - pad.b - 2
      )
        return;
      const isMain = ctx.exactModel?.id === m.id || peakIds.has(m.id);
      if (isPort && ctx.isMulti && !isMain) return;
      const eff = effShort(m.effort);
      const txt = isMain ? `${canvasName(m)}${eff ? " · " + eff : ""}` : eff;
      const fs =
        (isMain ? (isPort ? 8.8 : 10.0) : isPort ? 7.8 : 8.8) *
        state.fontScale *
        s4k;
      const ok = tryPlace(
        x,
        y,
        txt,
        fs,
        isMain ? "700" : "600",
        brandColor(m),
        1,
        focusLineSegs,
        [],
        true,
        isMain,
      );
      if (ok && isMain) labeledSlugs.add(m.releaseSlug);
    });
  } else {
    // Priority: key flagships + low-cost reps FIRST, then ALL remaining families (NO fixed 20-label cap!)
    const priorityRe =
      /opus|fable|astra|sol|neon|helium|sonnet|carbon|hydrogen|terra|ember|luna/i;
    const sortedPeaks = [...allVisiblePeaks].sort((a, b) => {
      const aP =
        (paretoSet.has(a.id) ? 5 : 0) +
        (priorityRe.test(a.releaseName) ? 6 : 0);
      const bP =
        (paretoSet.has(b.id) ? 5 : 0) +
        (priorityRe.test(b.releaseName) ? 6 : 0);
      return bP - aP || b.intel - a.intel;
    });
    for (const m of view.labels === "关闭" ? [] : sortedPeaks) {
      const x = xOf(xVal(m)),
        y = yOf(yVal(m));
      const isFront = paretoSet.has(m.id);
      const txt = `${canvasName(m)}${isFront && effShort(m.effort) ? " · " + effShort(m.effort) : ""}`;
      const fs = (isPort ? 8.3 : isFront ? 9.9 : 9.1) * state.fontScale * s4k;
      if (
        tryPlace(
          x,
          y,
          txt,
          fs,
          isFront ? "700" : "580",
          brandColor(m),
          isFront ? 1 : 0.9,
          paretoSegs,
          trajSegs,
          true,
          false,
        )
      ) {
        labeledSlugs.add(m.releaseSlug);
      }
    }
    // Short effort tags on remaining non-peak Pareto nodes
    const peakIdSet = new Set(allVisiblePeaks.map((m) => m.id));
    (view.labels === "关闭"
      ? []
      : view.labels === "密集"
        ? filtered
        : paretoModels
    )
      .filter((m) => !peakIdSet.has(m.id))
      .forEach((m) => {
        const x = xOf(xVal(m)),
          y = yOf(yVal(m)),
          txt = effShort(m.effort);
        if (
          !txt ||
          x < pad.l + 2 ||
          x > w - pad.r - 2 ||
          y < pad.t + 2 ||
          y > h - pad.b - 2
        )
          return;
        tryPlace(
          x,
          y,
          txt,
          8.0 * state.fontScale * s4k,
          "600",
          brandColor(m),
          0.74,
          paretoSegs,
          trajSegs,
          true,
          false,
        );
      });
  }

  const unlabeled = allVisiblePeaks
    .filter((m) => !labeledSlugs.has(m.releaseSlug))
    .map((m) => cleanName(m));
  lastLabelStats = {
    visibleFamilies: allVisiblePeaks.length,
    labeledFamilies: labeledSlugs.size,
    unlabeledFamilies: unlabeled,
    overlaps: overlapCount,
  };

  svg += `</g></svg>`;
  host.innerHTML = svg;
  host.classList.toggle("pointer", !!ctx.hovModel);

  renderHistDrawer(ctx.activeModel);
  updateScopeReadout();
  updateCompactButtons();
  updateStatus(filtered);
  const lr = document.getElementById("lockReadout");
  if (lr) {
    if (ctx.exactModel)
      lr.innerHTML = `<strong style="color:${brandColor(ctx.exactModel)};">已锁定 · ${esc(cleanName(ctx.exactModel))} ${esc(effShort(ctx.exactModel.effort))}</strong> · ${ctx.exactModel.intel.toFixed(1)} · ${fmtCost(ctx.exactModel.cost)} · ${fmtTime(ctx.exactModel.time)}`;
    else if (ctx.isMulti)
      lr.innerHTML = `<strong style="color:#0071e3;">对比中 · ${ctx.focusGroups.length} 系列</strong>`;
    else if (ctx.locked)
      lr.innerHTML = `<strong style="color:${brandColor(ctx.focusGroups[0][0])};">已锁定 · ${esc(cleanName(ctx.focusGroups[0][0]))}</strong>`;
    else lr.textContent = "点击模型锁定具体档位 · 滚轮/双指缩放";
  }
}

function updateScopeReadout() {
  const base = getFiltered();
  const dom = getDomain();
  const inView = base.filter((m) => {
    const lx = transform(state.xAxis, xVal(m));
    return (
      lx >= dom.logMin &&
      lx <= dom.logMax &&
      yVal(m) >= dom.yMin &&
      yVal(m) <= dom.yMax
    );
  }).length;
  const outView = base.length - inView;
  const sr = document.getElementById("scopeReadout");
  if (sr)
    sr.textContent = isZoomed()
      ? `筛选 ${base.length}/${MODELS.length} · 视野内 ${inView} · 视野外 ${outView}`
      : `筛选 ${base.length}/${MODELS.length} · 已标 ${lastLabelStats.labeledFamilies}/${lastLabelStats.visibleFamilies} 系列`;
  const rb = document.getElementById("btnReset");
  if (rb) rb.style.display = isZoomed() ? "inline-flex" : "none";
}
function updateCompactButtons() {
  document.getElementById("mBtnStyle").textContent =
    state.nodeStyle === "logo" ? "Logo" : "圆点";
  document.getElementById("mBtnAxis").textContent = axisShort[state.xAxis];
  document.getElementById("mBtnScale").textContent =
    state.timeScale === "linear" ? "线性" : "对数";
}

/* ── Actions ── */
function resetView() {
  state.xClip = [0, 1];
  state.yClip = [0, 1];
  renderAll();
}
function clearSelection() {
  state.pinnedSlugs.clear();
  state.selected.clear();
  state.pinnedModelId = null;
  state.primarySlug = null;
  hideDisambig();
  renderAll();
}
function toggleFamily(slug) {
  if (state.pinnedSlugs.has(slug)) {
    state.selected.delete(slug);
    state.pinnedSlugs.delete(slug);
    if (
      state.pinnedModelId &&
      MODELS.find((m) => m.id === state.pinnedModelId)?.releaseSlug === slug
    )
      state.pinnedModelId = null;
    if (state.primarySlug === slug) state.primarySlug = null;
  } else {
    state.pinnedSlugs.add(slug);
    MODELS.filter((m) => m.releaseSlug === slug).forEach((m) =>
      state.enabledIds.add(m.id),
    );
    if (!state.primarySlug) state.primarySlug = slug;
  }
  state.hoverId = null;
  renderAll();
}
function lockExactConfig(id, addMulti = false) {
  const m = MODELS.find((x) => x.id === id);
  if (!m) return;
  hideDisambig();
  if (!addMulti && !state.pinnedSlugs.has(m.releaseSlug))
    state.selected.clear();
  else addMulti = true;
  state.selected.set(m.releaseSlug, id);
  if (state.vpMode !== "desktop") {
    state.rankOpen = false;
    state.leftDrawer = null;
  }
  if (isZoomed() && !lastHitPts.some((p) => p.m.id === id)) {
    state.xClip = [0, 1];
    state.yClip = [0, 1];
  }
  if (addMulti) {
    state.pinnedSlugs.add(m.releaseSlug);
    state.pinnedModelId = id;
    state.primarySlug = m.releaseSlug;
  } else {
    state.pinnedSlugs = new Set([m.releaseSlug]);
    state.pinnedModelId = id;
    state.primarySlug = m.releaseSlug;
  }
  state.hoverId = null;
  renderAll();
}

/* ── Dense-Cluster Disambiguation Popover ── */
function hideDisambig() {
  const d = document.getElementById("disambigPop");
  d.classList.remove("open");
  d.innerHTML = "";
}
function showDisambig(candidates, cx, cy) {
  const d = document.getElementById("disambigPop");
  const sorted = [...candidates].sort(
    (a, b) => b.intel - a.intel || a.cost - b.cost,
  );
  d.innerHTML =
    `<div class="d-hd" style="padding:2px 4px;"><strong style="font-size:11px;">选择具体配置 (${sorted.length})</strong><button class="d-close" id="daClose" style="width:24px;height:24px;">×</button></div>` +
    sorted
      .map((m) => {
        const logo = LOGOS[m.logoKey] || LOGOS[m.creator];
        return `<button class="da-item" data-da-id="${m.id}">
        ${logo ? `<img src="${logo}"/>` : ""}
        <div style="min-width:0;flex:1;">
          <div style="font-weight:650;color:${brandColor(m)};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(cleanName(m))} · ${esc(effShort(m.effort))}</div>
          <div class="meta">${m.intel.toFixed(1)} 分 · ${fmtCost(m.cost)} · ${fmtTime(m.time)}</div>
        </div>
      </button>`;
      })
      .join("");
  d.classList.add("open");
  const left = Math.max(10, Math.min(window.innerWidth - 266, cx + 10));
  const top = Math.max(
    58,
    Math.min(
      window.innerHeight - Math.min(290, sorted.length * 52 + 48),
      cy - 20,
    ),
  );
  d.style.left = left + "px";
  d.style.top = top + "px";
  d.querySelector("#daClose").onclick = () => hideDisambig();
  d.querySelectorAll("[data-da-id]").forEach(
    (b) =>
      (b.onclick = (e) => {
        e.stopPropagation();
        lockExactConfig(
          b.getAttribute("data-da-id"),
          e.shiftKey || e.metaKey || e.ctrlKey,
        );
      }),
  );
}

/* ── Unified Canvas Gestures: Hover, Tap Disambiguation, 1-Finger Pan, 2-Finger Pinch Around Midpoint, Wheel Zoom! ── */
function zoomAt(fx, fy, scaleDelta) {
  const xs = state.xClip[1] - state.xClip[0],
    ys = state.yClip[1] - state.yClip[0];
  const nx = Math.max(0.06, Math.min(1, xs * scaleDelta));
  const ny = Math.max(0.06, Math.min(1, ys * scaleDelta));
  let x0 = state.xClip[0] + fx * (xs - nx);
  let y0 = state.yClip[0] + (1 - fy) * (ys - ny);
  x0 = Math.max(0, Math.min(1 - nx, x0));
  y0 = Math.max(0, Math.min(1 - ny, y0));
  state.xClip = [x0, x0 + nx];
  state.yClip = [y0, y0 + ny];
}

function setupGestures() {
  const host = document.getElementById("canvasHost");
  const ptrs = new Map();
  let panStart = null,
    pinchStart = null,
    moved = false;

  const findNearby = (mx, my, rad = 22) => {
    return lastHitPts
      .map((p) => ({ ...p, d: Math.hypot(p.x - mx, p.y - my) }))
      .filter((p) => p.d <= rad)
      .sort((a, b) => a.d - b.d);
  };

  host.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    hideDisambig();
    host.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    if (ptrs.size === 1) {
      panStart = {
        x: e.clientX,
        y: e.clientY,
        xc: [...state.xClip],
        yc: [...state.yClip],
      };
      pinchStart = null;
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinchStart = {
        dist: Math.max(10, Math.hypot(b.x - a.x, b.y - a.y)),
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2,
        xc: [...state.xClip],
        yc: [...state.yClip],
      };
      panStart = null;
    }
  });

  host.addEventListener("pointermove", (e) => {
    if (ptrs.has(e.pointerId)) {
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2 && pinchStart) {
        moved = true;
        const [a, b] = [...ptrs.values()];
        const dist = Math.max(10, Math.hypot(b.x - a.x, b.y - a.y));
        const ratio = pinchStart.dist / dist;
        const pw = Math.max(40, window.innerWidth - lastPad.l - lastPad.r);
        const ph = Math.max(40, window.innerHeight - lastPad.t - lastPad.b);
        const fx = Math.max(0, Math.min(1, (pinchStart.mx - lastPad.l) / pw));
        const fy = Math.max(0, Math.min(1, (pinchStart.my - lastPad.t) / ph));
        const xs = pinchStart.xc[1] - pinchStart.xc[0],
          ys = pinchStart.yc[1] - pinchStart.yc[0];
        const nx = Math.max(0.06, Math.min(1, xs * ratio)),
          ny = Math.max(0.06, Math.min(1, ys * ratio));
        let x0 = Math.max(
          0,
          Math.min(1 - nx, pinchStart.xc[0] + fx * (xs - nx)),
        );
        let y0 = Math.max(
          0,
          Math.min(1 - ny, pinchStart.yc[0] + (1 - fy) * (ys - ny)),
        );
        state.xClip = [x0, x0 + nx];
        state.yClip = [y0, y0 + ny];
        layoutBrushes();
        renderChartOnly();
        return;
      }
      if (ptrs.size === 1 && panStart) {
        const dx = e.clientX - panStart.x,
          dy = e.clientY - panStart.y;
        if (Math.hypot(dx, dy) > 6) {
          moved = true;
          host.classList.add("panning");
          const pw = Math.max(40, window.innerWidth - lastPad.l - lastPad.r);
          const ph = Math.max(40, window.innerHeight - lastPad.t - lastPad.b);
          const xs = panStart.xc[1] - panStart.xc[0],
            ys = panStart.yc[1] - panStart.yc[0];
          const nx0 = Math.max(
            0,
            Math.min(1 - xs, panStart.xc[0] - (dx / pw) * xs),
          );
          const ny0 = Math.max(
            0,
            Math.min(1 - ys, panStart.yc[0] + (dy / ph) * ys),
          );
          state.xClip = [nx0, nx0 + xs];
          state.yClip = [ny0, ny0 + ys];
          layoutBrushes();
          renderChartOnly();
          return;
        }
      }
    }
    // Desktop hover nearest point
    if (
      state.vpMode === "desktop" &&
      ptrs.size === 0 &&
      !state.pinnedSlugs.size
    ) {
      const near = findNearby(e.clientX, e.clientY, 24);
      const nextId = near.length ? near[0].m.id : null;
      if (nextId !== state.hoverId) {
        state.hoverId = nextId;
        renderChartOnly();
      }
    }
  });

  const endPtr = (e) => {
    const wasSingleTap = e.type === "pointerup" && ptrs.size === 1 && !moved;
    ptrs.delete(e.pointerId);
    host.classList.remove("panning");
    if (ptrs.size < 2) pinchStart = null;
    if (ptrs.size === 0) panStart = null;
    if (wasSingleTap) {
      const near = findNearby(
        e.clientX,
        e.clientY,
        e.pointerType === "touch" ? 28 : 22,
      );
      if (!near.length) {
        if (!(e.shiftKey || e.metaKey || e.ctrlKey)) clearSelection();
      } else if (near.length >= 2 && near[1].d <= 20) {
        // Dense cluster disambiguation!
        showDisambig(
          near.slice(0, 8).map((p) => p.m),
          e.clientX,
          e.clientY,
        );
      } else {
        lockExactConfig(near[0].m.id, e.shiftKey || e.metaKey || e.ctrlKey);
      }
    }
  };
  host.addEventListener("pointerup", endPtr);
  host.addEventListener("pointercancel", endPtr);
  host.addEventListener("pointerleave", () => {
    if (state.hoverId) {
      state.hoverId = null;
      renderChartOnly();
    }
  });
  host.addEventListener("dblclick", () => {
    if (isZoomed()) resetView();
  });
  host.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const pw = Math.max(40, window.innerWidth - lastPad.l - lastPad.r);
      const ph = Math.max(40, window.innerHeight - lastPad.t - lastPad.b);
      const fx = Math.max(0, Math.min(1, (e.clientX - lastPad.l) / pw));
      const fy = Math.max(0, Math.min(1, (e.clientY - lastPad.t) / ph));
      zoomAt(fx, fy, e.deltaY < 0 ? 0.84 : 1.19);
      layoutBrushes();
      renderChartOnly();
    },
    { passive: false },
  );
}

/* ── Master Render ── */
function renderAll() {
  detectViewport();
  const valid = getFiltered(),
    visible = new Set(valid.map((m) => m.releaseSlug));
  for (const slug of state.pinnedSlugs)
    if (!visible.has(slug)) {
      state.pinnedSlugs.delete(slug);
      state.selected.delete(slug);
    }
  for (const [slug, id] of state.selected)
    if (!valid.some((m) => m.id === id)) state.selected.delete(slug);
  if (!state.pinnedSlugs.has(state.primarySlug))
    state.primarySlug = state.pinnedSlugs.values().next().value || null;
  state.pinnedModelId = state.selected.get(state.primarySlug) || null;
  if (state.vpMode !== "desktop" && state.rankOpen && state.leftDrawer)
    state.rankOpen = false;
  if (state.vpMode === "desktop" && state.leftDrawer === "cmp")
    state.leftDrawer = null;
  if (!state.leftDrawer)
    document.getElementById("pricingDrawer").classList.remove("open");

  renderBottomDock();
  renderFilterDrawer();
  renderRankDrawer();
  renderPricingDrawer();
  renderCompactCmpDrawer();
  renderMatrix();
  renderChartOnly();
  renderMatrix(); // update labeled count badge accurately after collision pass
  layoutBrushes();
}

/* ── Wire Controls ── */
document.getElementById("btnFilter").onclick = () => {
  state.leftDrawer = state.leftDrawer === "filter" ? null : "filter";
  renderAll();
};
document.getElementById("btnHist").onclick = () => {
  state.leftDrawer = state.leftDrawer === "hist" ? null : "hist";
  renderAll();
};
document.getElementById("btnPricing").onclick = () => {
  state.leftDrawer = state.leftDrawer === "pricing" ? null : "pricing";
  renderAll();
};
document.getElementById("btnCmpToggle").onclick = () => {
  state.leftDrawer = state.leftDrawer === "cmp" ? null : "cmp";
  renderAll();
};
document.getElementById("btnRank").onclick = () => {
  if (state.vpMode !== "desktop") state.leftDrawer = null;
  state.rankOpen = !state.rankOpen;
  renderAll();
};
document.getElementById("btnReset").onclick = () => resetView();
document.getElementById("searchInput").addEventListener("input", (e) => {
  state.search = e.target.value;
  renderAll();
});

document.getElementById("mBtnStyle").onclick = () => {
  state.nodeStyle = state.nodeStyle === "logo" ? "dot" : "logo";
  renderAll();
};
document.getElementById("mBtnPricing").onclick = () => {
  state.leftDrawer = state.leftDrawer === "pricing" ? null : "pricing";
  renderAll();
};
document.getElementById("mBtnAxis").onclick = () =>
  changeAxis(
    { cost: "time", time: "tokens", tokens: "cost" }[state.xAxis] || "cost",
  );
document.getElementById("mBtnScale").onclick = () => {
  state.timeScale = state.timeScale === "linear" ? "log" : "linear";
  renderAll();
};

window.addEventListener("resize", () => {
  if (snapshot) renderAll();
});
attachBrushDrag();
setupGestures();
startData();
