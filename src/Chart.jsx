import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { scaleLinear, scaleLog, scaleSqrt } from "d3-scale";
import {
  axisDirection,
  axisUnitFor,
  better,
  currencySymbol,
  effort,
  fmt,
  fmtAxis,
  formatTokens,
  isCostAxis,
  lineDash,
  metricOf,
  moneyIn,
  shortTime,
  toggle,
  uniq,
} from "./core";
import { colorFor } from "./brands";
import { logoSrc } from "./logoAssets";
import { buildEffortSegments, buildGenerationSegments } from "./analytics";
import { Maximize2, Minus, Plus, RotateCcw } from "lucide-react";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function makeScale(key, domain, range, log) {
  const isLog = log && isCostAxis(key) && domain[0] > 0;
  return isLog
    ? scaleLog().domain(domain).range(range)
    : scaleLinear().domain(domain).range(range);
}

function niceDomain(key, values, log) {
  const nums = values.filter((v) => Number.isFinite(v) && (!log || !isCostAxis(key) || v > 0));
  if (!nums.length) return key === "score" ? [0, 80] : [1, 10];
  let lo = Math.min(...nums);
  let hi = Math.max(...nums);
  if (lo === hi) {
    const f = lo === 0 ? 1 : lo * 0.15;
    lo -= f;
    hi += f;
  }
  if (isCostAxis(key) && log) {
    const span = Math.log10(hi / lo);
    return [lo / 10 ** (span * 0.065 + 0.035), hi * 10 ** (span * 0.065 + 0.035)];
  }
  const span = hi - lo;
  const pad = span * 0.1;
  const minFloor = key === "score" ? -Infinity : 0;
  return [Math.max(minFloor, lo - pad), hi + pad];
}

function logTicks(sc, boxWidth, minPx) {
  const [a, b] = sc.domain();
  if (a <= 0) return [];
  const out = [];
  const e0 = Math.floor(Math.log10(a)) - 1;
  const e1 = Math.ceil(Math.log10(b)) + 1;
  for (let e = e0; e <= e1; e++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e;
      if (v < a || v > b) continue;
      const px = sc(v);
      if (out.every((p) => Math.abs(p.px - px) >= (m === 1 ? minPx * 0.8 : minPx))) out.push({ v, px });
    }
  }
  return out.sort((x, y) => x.px - y.px).map((x) => x.v);
}

function ticksFor(key, sc, spanPx, log, mobile) {
  if (isCostAxis(key) && log) return logTicks(sc, spanPx, mobile ? 54 : 76);
  const count = Math.max(3, Math.min(mobile ? 5 : 10, Math.floor(spanPx / (mobile ? 58 : 88))));
  return sc.ticks(count).filter((v, i, arr) => {
    const px = sc(v);
    return i === 0 || Math.abs(px - sc(arr[i - 1])) >= (mobile ? 38 : 52);
  });
}

function formatTick(key, v, currency = "USD") {
  if (isCostAxis(key)) {
    const sym = currencySymbol(currency);
    if (v === 0) return sym + "0";
    if (v < 0.01) return sym + v.toPrecision(1);
    if (v < 1) return sym + Number(v.toFixed(2));
    if (v >= 100) return sym + Math.round(v);
    return sym + Number(v.toFixed(1));
  }
  if (key === "tokens") return formatTokens(v);
  if (key === "time") {
    if (v === 0) return "0";
    if (v < 60) return Number(v.toFixed(v < 10 ? 1 : 0)) + "s";
    const m = v / 60;
    return (m >= 10 ? Math.round(m) : Number(m.toFixed(1))) + "m";
  }
  return Number(v.toFixed(Math.abs(v) < 10 ? 1 : 0)) + "";
}

function overlaps(a, b, pad = 0) {
  return (
    a.x < b.x + b.w + pad &&
    b.x < a.x + a.w + pad &&
    a.y < b.y + b.h + pad &&
    b.y < a.y + a.h + pad
  );
}

function segIntersectsRect(p1, p2, r) {
  if (Math.max(p1.px, p2.px) < r.x || Math.min(p1.px, p2.px) > r.x + r.w) return false;
  if (Math.max(p1.py, p2.py) < r.y || Math.min(p1.py, p2.py) > r.y + r.h) return false;
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = p1.px + (p2.px - p1.px) * t;
    const y = p1.py + (p2.py - p1.py) * t;
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return true;
  }
  return false;
}

function labelLayout({ coords, plotted, edgeIds, s, currency, box, W, H, mobile, obstacles, selectedId, hoveredId, compareIds, zoomFactor }) {
  if (s.labels === "关闭" || !coords.length) return [];
  const f = mobile ? 10.5 : W >= 2500 ? 22 : Math.round(clamp(W / 135, 11.5, 15.5));
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.font = `600 ${f}px "Inter Variable", Inter, system-ui, sans-serif`;
  const byId = new Map(coords.map((p) => [p.id, p]));
  const modelCount = uniq(plotted.map((m) => m.model)).length;
  const familyLeaders = [];
  const seenFam = new Set();
  for (const m of [...plotted].sort((a, b) => b.score - a.score)) {
    if (seenFam.has(m.family)) continue;
    seenFam.add(m.family);
    familyLeaders.push(m);
  }
  const edge = plotted.filter((p) => edgeIds.has(p.id)).sort((a, b) => metricOf(a, s.x, s) - metricOf(b, s.x, s));
  const queue = [];
  const pushed = new Set();
  const push = (m) => {
    if (m && byId.has(m.id) && !pushed.has(m.id)) {
      pushed.add(m.id);
      queue.push(byId.get(m.id));
    }
  };
  push(byId.get(selectedId));
  push(byId.get(hoveredId));
  for (const id of compareIds || []) push(byId.get(id));
  for (const id of s.pinned || []) push(byId.get(id));
  familyLeaders.slice(0, mobile ? 5 : 10).forEach(push);
  edge.forEach(push);
  if (zoomFactor >= 1.35 || s.labels === "密集" || modelCount <= 5) {
    for (const m of [...plotted].sort((a, b) => b.score - a.score)) push(m);
  } else {
    const seenModel = new Set(queue.map((m) => m.model));
    for (const m of [...plotted].sort((a, b) => b.score - a.score)) {
      if (seenModel.has(m.model)) continue;
      seenModel.add(m.model);
      push(m);
    }
  }

  const occupied = obstacles.map((o) => ({ ...o, isObstacle: true }));
  const chosen = [];
  const usedModels = new Set();
  const maxLabels =
    s.labels === "密集"
      ? Math.max(8, Math.min(mobile ? 32 : 150, Math.floor((box.r - box.l) * (box.b - box.t) / (f * f * 95))))
      : Math.max(mobile ? 4 : 10, Math.min(mobile ? 10 : W >= 2500 ? 64 : 40, Math.floor((box.r - box.l) * (box.b - box.t) / (f * f * (mobile ? 680 : W >= 2500 ? 290 : 430)))));
  const pointHitsBudget = (p) => (p.id === selectedId || p.id === hoveredId ? 1 : 0);

  for (const p of queue) {
    if (chosen.length >= maxLabels && p.id !== selectedId && p.id !== hoveredId) break;
    const allowTier =
      s.labels === "密集" ||
      modelCount <= 5 ||
      zoomFactor >= 1.35 ||
      p.id === selectedId ||
      p.id === hoveredId ||
      s.only;
    if (!allowTier && usedModels.has(p.model)) continue;

    const baseName = p.model.replace(/\s+1214$/, "");
    const name = mobile && allowTier && modelCount > 3 && baseName.length > 20 ? baseName.slice(0, 19) + "…" : baseName;
    const tag = allowTier || (W >= 2500 && edgeIds.has(p.id)) ? effort(p) : "";
    const val = W >= 2500 && !mobile || zoomFactor >= 2.2 || (p.id === selectedId && s.labels === "密集") ? fmtAxis(s.y, metricOf(p, s.y, s), currency) : "";
    const text = name + (tag ? ` · ${tag}` : "") + (val ? ` · ${val}` : "");
    const logoW = f * 1.5;
    const w = Math.ceil(ctx.measureText(text).width + logoW + 16);
    const h = Math.ceil(f * 1.95);
    const r = p.r + 3;
    const dirs = [
      [1, 0], [0, -1], [0, 1], [-1, 0],
      [1, -1], [1, 1], [-1, -1], [-1, 1],
      [2, -1], [2, 1], [-2, -1], [-2, 1],
      [0, -2], [0, 2], [0, -3], [0, 3],
      [3, 0], [-3, 0],
    ];
    let best = null;
    for (let idx = 0; idx < dirs.length; idx++) {
      const [dx, dy] = dirs[idx];
      const dist = idx < 8 ? r + 4 : idx < 12 ? r + h * 0.9 : r + h * 1.65;
      const x = dx === 0 ? p.px - w / 2 : dx > 0 ? p.px + (dx >= 2 ? dist : r + 5) : p.px - w - (dx <= -2 ? dist : r + 5);
      const y = dy === 0 ? p.py - h / 2 : dy < 0 ? p.py - (dy <= -2 ? dist + h * 0.5 : r + 6) - (dy <= -2 ? h * 0.4 : 0) : p.py + (dy >= 2 ? dist - h * 0.2 : r + 6);
      const rect = { x, y, w, h };
      if (x < box.l - 2 || x + w > box.r + 4 || y < box.t - 2 || y + h > box.b + 2) continue;
      if (occupied.some((o) => overlaps(rect, o, o.isObstacle ? 7 : 4))) continue;
      let hits = 0;
      for (const q of coords) {
        if (q.id === p.id) continue;
        if (q.px + q.r + 1 > rect.x && q.px - q.r - 1 < rect.x + rect.w && q.py + q.r + 1 > rect.y && q.py - q.r - 1 < rect.y + rect.h) hits++;
      }
      if (hits > pointHitsBudget(p)) continue;
      let lineCross = 0;
      if (s.line !== "隐藏") {
        for (let i = 0; i < edge.length - 1; i++) {
          const a = byId.get(edge[i].id);
          const b = byId.get(edge[i + 1].id);
          if (a && b && segIntersectsRect(a, b, rect)) lineCross++;
        }
      }
      const far = idx >= 8 ? 1.5 : 0;
      const scoreCost = lineCross * 8 + hits * 20 + far + (dx < 0 ? 0.3 : 0);
      if (!best || scoreCost < best.scoreCost) best = { rect, scoreCost, leader: idx >= 8 || lineCross === 0 && dist > r + 14 };
      if (scoreCost === 0) break;
    }
    if (best) {
      chosen.push({ p, ...best.rect, text, f, icon: logoSrc(p), color: colorFor(p) });
      occupied.push(best.rect);
      usedModels.add(p.model);
    }
  }
  return chosen;
}

export function Chart({
  s,
  set,
  models,
  analysis,
  selectedId,
  hoveredId,
  onSelect,
  onOpenDetail,
  onHover,
  compareIds = [],
  command,
  obstacleVersion = 0,
  dataVersion = "",
  dark,
  onResetFilters,
  onUndo,
  currency = "USD",
  pricing = "api",
  pricingStats = null,
  onOpenPricing,
}) {
  const uid = useId().replace(/:/g, "");
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const [size, setSize] = useState([0, 0]);
  const [obstacles, setObstacles] = useState([]);
  const [camera, setCamera] = useState(null);
  const cameraRef = useRef(null);
  const savedCamera = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [cluster, setCluster] = useState(null);
  const hoverCardPos = useRef({ x: 0, y: 0 });

  cameraRef.current = camera;
  const W = size[0];
  const H = size[1];
  const mobile = W < 700;
  const hasCost = isCostAxis(s.x) || isCostAxis(s.y);
  const logActive = s.log && hasCost;

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setSize([Math.round(r.width), Math.round(r.height)]);
      const rects = [...document.querySelectorAll("[data-obstacle]")]
        .filter(
          (node) =>
            node !== el &&
            node.getAttribute("data-obstacle") !== "tooltip" &&
            node.getAttribute("data-obstacle") !== "cluster" &&
            node.getClientRects().length,
        )
        .map((node) => {
          const b = node.getBoundingClientRect();
          return {
            x: b.left - r.left,
            y: b.top - r.top,
            w: b.width,
            h: b.height,
            kind: node.getAttribute("data-obstacle"),
          };
        });
      setObstacles(rects);
    };
    update();
    const timers = [60, 200, 420, 750].map((ms) => setTimeout(update, ms));
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      timers.forEach(clearTimeout);
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [obstacleVersion]);

  useEffect(() => {
    setCamera(null);
    cameraRef.current = null;
  }, [s.x, s.y, s.log, s.only, analysis.matched.map((m) => m.id).join(",")]);

  const viewKey = useMemo(
    () => JSON.stringify([s.x, s.y, s.log, s.only, analysis.points.map((m) => m.id).join(",")]),
    [s.x, s.y, s.log, s.only, analysis.points],
  );
  const previousViewKey = useRef(viewKey);
  useEffect(() => {
    if (previousViewKey.current !== viewKey) {
      previousViewKey.current = viewKey;
      setCluster(null);
    }
  }, [viewKey]);

  const baseDomain = useMemo(() => {
    const src = analysis.points.length ? analysis.points : analysis.matched;
    return {
      x: niceDomain(s.x, src.map((m) => metricOf(m, s.x, s)), logActive),
      y: niceDomain(s.y, src.map((m) => metricOf(m, s.y, s)), logActive),
    };
  }, [analysis.points, analysis.matched, s.x, s.y, s.tokenMetric, logActive]);

  const topObstacle = obstacles
    .filter((o) => ["topLeft", "topRightDock", "presetStrip", "activeChips", "statusBanner", "toast"].includes(o.kind) && o.y < H * 0.35)
    .reduce((acc, o) => Math.max(acc, o.y + o.h), 0);
  const bottomSheetObstacle = obstacles
    .filter((o) => o.kind === "sheet" && o.h < H * 0.88)
    .reduce((acc, o) => (acc && o.y < acc.y ? acc : o), null);

  const box = useMemo(() => {
    const l = mobile ? 40 : Math.round(clamp(W * 0.04, 64, W >= 2500 ? 180 : 128));
    const r = mobile ? W - 20 : W - Math.round(clamp(W * 0.024, 38, W >= 2500 ? 130 : 90));
    const t = Math.max(mobile ? 118 : 86, Math.min(H * 0.32, topObstacle + (mobile ? 28 : 16) || 0));
    let b = H - (mobile ? 148 : 78);
    if (bottomSheetObstacle) b = Math.max(H * 0.26, Math.min(b, bottomSheetObstacle.y - (mobile ? 54 : 20)));
    return { l, r: Math.max(l + 60, r), t, b: Math.max(b, t + 80) };
  }, [W, H, mobile, topObstacle, bottomSheetObstacle]);

  const xSc = useMemo(() => {
    const dom = camera?.x || baseDomain.x;
    return makeScale(s.x, dom, [box.l, box.r], logActive);
  }, [s.x, camera?.x, baseDomain.x, box.l, box.r, logActive]);
  const ySc = useMemo(() => {
    const dom = camera?.y || baseDomain.y;
    return makeScale(s.y, dom, [box.b, box.t], logActive);
  }, [s.y, camera?.y, baseDomain.y, box.b, box.t, logActive]);

  const zoomFactor = useMemo(() => {
    if (!camera) return 1;
    const isLogX = isCostAxis(s.x) && logActive;
    const baseSpan = isLogX ? Math.log(baseDomain.x[1] / baseDomain.x[0]) : baseDomain.x[1] - baseDomain.x[0];
    const curSpan = isLogX ? Math.log(xSc.domain()[1] / xSc.domain()[0]) : xSc.domain()[1] - xSc.domain()[0];
    return clamp(baseSpan / Math.max(1e-9, curSpan), 1, 100);
  }, [camera, xSc, baseDomain.x, s.x, logActive]);

  const thirdKey = useMemo(() => ["cost", "time", "score", "tokens"].find((k) => k !== s.x && k !== s.y), [s.x, s.y]);
  const thirdMax = useMemo(() => Math.max(1e-9, ...analysis.points.map((m) => metricOf(m, thirdKey, s)).filter(Number.isFinite)), [analysis.points, thirdKey, s.tokenMetric]);
  const baseR = mobile ? 6.5 : W >= 2500 ? 17 : W >= 1700 ? 9.5 : 8.5;
  const rScale = useMemo(() => scaleSqrt().domain([0, thirdMax]).range([baseR * 0.78, baseR * 2.05]), [thirdMax, baseR]);

  const coords = useMemo(() => {
    const list = [...analysis.points];
    const ids = new Set(list.map((m) => m.id));
    for (const m of analysis.contextPoints || []) if (!ids.has(m.id)) list.push(m);
    return list.map((m) => {
      const tv = metricOf(m, thirdKey, s);
      const r = s.sizeByThird && Number.isFinite(tv) ? rScale(tv) : baseR * (analysis.edgeIds.has(m.id) || s.only ? 1.04 : 0.88);
      return { ...m, px: xSc(metricOf(m, s.x, s)), py: ySc(metricOf(m, s.y, s)), r };
    });
  }, [analysis.points, analysis.contextPoints, analysis.edgeIds, xSc, ySc, s.x, s.y, s.tokenMetric, s.sizeByThird, thirdKey, rScale, baseR, s.only]);

  const coordMap = useMemo(() => new Map(coords.map((p) => [p.id, p])), [coords]);

  const xTicks = useMemo(() => (W ? ticksFor(s.x, xSc, box.r - box.l, logActive, mobile) : []), [s.x, xSc, box.l, box.r, logActive, mobile, W]);
  const yTicks = useMemo(() => (W ? ticksFor(s.y, ySc, box.b - box.t, logActive, mobile) : []), [s.y, ySc, box.t, box.b, logActive, mobile, W]);

  const edgeCoords = useMemo(
    () => analysis.edge.map((m) => coordMap.get(m.id)).filter(Boolean).sort((a, b) => metricOf(a, s.x, s) - metricOf(b, s.x, s)),
    [analysis.edge, coordMap, s.x, s.tokenMetric],
  );
  const frontierPoints = edgeCoords.map((p) => `${p.px},${p.py}`).join(" ");
  const effortSegments = useMemo(
    () => buildEffortSegments(models, analysis.points, s, selectedId, hoveredId).map((seg) => ({
      ...seg,
      coords: seg.points.map((m) => coordMap.get(m.id)).filter(Boolean),
    })).filter((seg) => seg.coords.length >= 2),
    [models, analysis.points, s, selectedId, hoveredId, coordMap],
  );
  const genSegments = useMemo(
    () => buildGenerationSegments(models, analysis.points, s, selectedId, hoveredId).map((seg) => ({
      ...seg,
      coords: seg.points.map((m) => coordMap.get(m.id)).filter(Boolean),
    })).filter((seg) => seg.coords.length >= 2),
    [models, analysis.points, s, selectedId, hoveredId, coordMap],
  );

  const labels = useMemo(() => {
    if (W < 50 || H < 50) return [];
    const labelObstacles = obstacles.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }));
    return labelLayout({ coords, plotted: analysis.points, edgeIds: analysis.edgeIds, s, currency, box, W, H, mobile, obstacles: labelObstacles, selectedId, hoveredId, compareIds, zoomFactor });
  }, [coords, analysis.points, analysis.edgeIds, s, currency, box, W, H, mobile, obstacles, selectedId, hoveredId, compareIds, zoomFactor]);

  const zoomAround = (factor, cx, cy) => {
    const curX = cameraRef.current?.x || baseDomain.x;
    const curY = cameraRef.current?.y || baseDomain.y;
    const xc = scaleMake(s.x, curX, [box.l, box.r], logActive);
    const yc = scaleMake(s.y, curY, [box.b, box.t], logActive);
    const xAt = xc.invert(cx ?? (box.l + box.r) / 2);
    const yAt = yc.invert(cy ?? (box.t + box.b) / 2);
    const spanX = xSc.domain()[1] - xSc.domain()[0];
    const spanY = ySc.domain()[1] - ySc.domain()[0];
    const logSpanX = isCostAxis(s.x) && logActive ? Math.log(xSc.domain()[1] / xSc.domain()[0]) : null;
    const logSpanY = isCostAxis(s.y) && logActive ? Math.log(ySc.domain()[1] / ySc.domain()[0]) : null;
    const newSpanX = spanX * factor;
    const newSpanY = spanY * factor;
    const baseSpanX = baseDomain.x[1] - baseDomain.x[0];
    const baseLogX = isCostAxis(s.x) && logActive ? Math.log(baseDomain.x[1] / baseDomain.x[0]) : null;
    const nextX = logSpanX != null
      ? scaleDomainAroundLog(xAt, logSpanX * factor, baseLogX * 0.008, baseLogX * 1.3)
      : clampSpan(xAt, newSpanX, baseSpanX * 0.01, baseSpanX * 1.35);
    const baseSpanY = baseDomain.y[1] - baseDomain.y[0];
    const baseLogY = isCostAxis(s.y) && logActive ? Math.log(baseDomain.y[1] / baseDomain.y[0]) : null;
    const nextY = logSpanY != null
      ? scaleDomainAroundLog(yAt, logSpanY * factor, baseLogY * 0.008, baseLogY * 1.3)
      : clampSpan(yAt, newSpanY, baseSpanY * 0.01, baseSpanY * 1.35);
    void factor;
    const next = { x: nextX, y: nextY };
    cameraRef.current = next;
    setCamera(next);
  };

  const focusId = (id, boost = 1.25) => {
    const p = coordMap.get(id);
    if (!p) return;
    const curX = cameraRef.current?.x || baseDomain.x;
    const curY = cameraRef.current?.y || baseDomain.y;
    const sx = makeScale(s.x, curX, [box.l, box.r], logActive);
    const sy = makeScale(s.y, curY, [box.b, box.t], logActive);
    const spanX = logActive && isCostAxis(s.x) ? Math.log(curX[1] / curX[0]) : curX[1] - curX[0];
    const spanY = logActive && isCostAxis(s.y) ? Math.log(curY[1] / curY[0]) : curY[1] - curY[0];
    const bx = Math.abs((logActive && isCostAxis(s.x) ? Math.log(baseDomain.x[1] / baseDomain.x[0]) : baseDomain.x[1] - baseDomain.x[0]) / spanX);
    const targetFactor = Math.min(8, Math.max(bx, boost));
    const totalX = logActive && isCostAxis(s.x) ? Math.log(baseDomain.x[1] / baseDomain.x[0]) : baseDomain.x[1] - baseDomain.x[0];
    const totalY = logActive && isCostAxis(s.y) ? Math.log(baseDomain.y[1] / baseDomain.y[0]) : baseDomain.y[1] - baseDomain.y[0];
    const vx = metricOf(p, s.x, s);
    const vy = metricOf(p, s.y, s);
    const lx = Math.log(vx);
    const ly = Math.log(vy);
    let nx, ny;
    if (isCostAxis(s.x) && logActive) {
      const sp = Math.min(totalX * 1.1, Math.max(totalX / 50, totalX / targetFactor));
      nx = [Math.exp(lx - sp / 2), Math.exp(lx + sp / 2)];
    } else {
      const sp = Math.min(totalX * 1.1, Math.max(totalX / 50, totalX / targetFactor));
      nx = [vx - sp / 2, vx + sp / 2];
    }
    if (isCostAxis(s.y) && logActive) {
      const sp = Math.min(totalY * 1.1, Math.max(totalY / 50, totalY / targetFactor));
      ny = [Math.exp(ly - sp / 2), Math.exp(ly + sp / 2)];
    } else {
      const sp = Math.min(totalY * 1.1, Math.max(totalY / 50, totalY / targetFactor));
      ny = [vy - sp / 2, vy + sp / 2];
    }
    void sx;
    void sy;
    const next = { x: nx, y: ny };
    cameraRef.current = next;
    setCamera(next);
  };

  useEffect(() => {
    if (!command || !W) return;
    if (command.type === "reset") {
      savedCamera.current = cameraRef.current;
      cameraRef.current = null;
      setCamera(null);
    } else if (command.type === "restore") {
      const c = command.camera || savedCamera.current;
      cameraRef.current = c;
      setCamera(c);
    } else if (command.type === "saveAndFocus") {
      savedCamera.current = cameraRef.current || { x: [...baseDomain.x], y: [...baseDomain.y] };
      focusId(command.id, command.boost || 1.45);
    } else if (command.type === "ensureVisible" || command.type === "locate") {
      const p = coordMap.get(command.id || selectedId);
      if (p) {
        if (command.type === "locate") {
          savedCamera.current = cameraRef.current || { x: [...baseDomain.x], y: [...baseDomain.y] };
          focusId(p.id, command.boost || 1.5);
          return;
        }
        const px = xSc(p[s.x]);
        const py = ySc(p[s.y]);
        const blocked = (x, y) =>
          x < box.l + 20 || x > box.r - 20 || y < box.t + 20 || y > box.b - 20 ||
          obstacles.some((o) => x > o.x - 24 && x < o.x + o.w + 24 && y > o.y - 24 && y < o.y + o.h + 24);
        if (blocked(px, py)) {
          const candidates = [];
          for (const fx of [0.3, 0.22, 0.42, 0.55, 0.7]) {
            for (const fy of [0.38, 0.28, 0.5, 0.62]) {
              const x = box.l + (box.r - box.l) * fx;
              const y = box.t + (box.b - box.t) * fy;
              candidates.push({ x, y, score: obstacles.reduce((acc, o) => {
                const dx = Math.max(o.x - x, 0, x - (o.x + o.w));
                const dy = Math.max(o.y - y, 0, y - (o.y + o.h));
                return acc + Math.min(Math.hypot(dx, dy), 300);
              }, 0) - Math.hypot(x - px, y - py) * 0.05 });
            }
          }
          candidates.sort((a, b) => b.score - a.score);
          const target = candidates.find((c) => !blocked(c.x, c.y)) || candidates[0];
          if (target) {
            const nx = panDomain(xSc.domain(), px - target.x, box.l, box.r, isCostAxis(s.x) && logActive, baseDomain.x);
            const ny = panDomain(ySc.domain(), py - target.y, box.b, box.t, isCostAxis(s.y) && logActive, baseDomain.y);
            const next = { x: nx, y: ny };
            cameraRef.current = next;
            setCamera(next);
          }
        }
      }
    } else if (command.type === "zoomIn") {
      const p = coordMap.get(selectedId);
      zoomAround(1 / 1.45, p?.px, p?.py);
    } else if (command.type === "zoomOut") {
      const p = coordMap.get(selectedId);
      zoomAround(1.45, p?.px, p?.py);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command?.nonce]);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const onWheel = (e) => {
      e.preventDefault();
      const r = node.getBoundingClientRect();
      const factor = Math.exp(clamp(e.deltaY, -180, 180) * 0.0014);
      zoomAround(factor, e.clientX - r.left, e.clientY - r.top);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.l, box.r, box.t, box.b, xSc, ySc, baseDomain]);

  const localPoint = (e) => {
    const r = wrapRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, cx: e.clientX, cy: e.clientY };
  };

  const findHits = (lx, ly, radius) => {
    const labelHit = labels.filter((l) => lx >= l.x && lx <= l.x + l.w && ly >= l.y && ly <= l.y + l.h).map((l) => l.p);
    if (labelHit.length) return labelHit;
    const near = coords
      .map((p) => ({ p, d: Math.hypot(p.px - lx, p.py - ly) }))
      .filter((x) => x.d <= Math.max(radius, x.p.r + (mobile ? 12 : 8)))
      .sort((a, b) => a.d - b.d);
    if (!near.length) return [];
    const first = near[0].d;
    return near.filter((x) => x.d <= Math.max(first + 3, radius * 0.7)).map((x) => x.p);
  };

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.currentTarget.focus({ preventScroll: true });
    const p = localPoint(e);
    pointers.current.set(e.pointerId, p);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = {
        pinch: true,
        dist: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)),
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        cam: { x: [...xSc.domain()], y: [...ySc.domain()] },
      };
    } else if (pointers.current.size === 1) {
      gesture.current = { start: p, last: p, moved: false, cam: { x: [...xSc.domain()], y: [...ySc.domain()] } };
    }
  };

  const onPointerMove = (e) => {
    const p = localPoint(e);
    hoverCardPos.current = { x: p.x, y: p.y };
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    if (g && pointers.current.size >= 2 && g.pinch) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
      const factor = clamp(g.dist / dist, 0.4, 2.5);
      const oldMid = {
        x: makeScale(s.x, g.cam.x, [box.l, box.r], logActive).invert(g.mid.x),
        y: makeScale(s.y, g.cam.y, [box.b, box.t], logActive).invert(g.mid.y),
      };
      const next = pinchDomain(g.cam, factor, oldMid, g.mid, box, s, logActive);
      cameraRef.current = next;
      setCamera(next);
      return;
    }
    if (g && pointers.current.size === 1) {
      const dx = p.x - g.start.x;
      const dy = p.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) < 5) return;
      g.moved = true;
      setDragging(true);
      setCluster(null);
      onHover(null);
      const nextX = panDomain(g.cam.x, -dx, box.l, box.r, isCostAxis(s.x) && logActive, baseDomain.x);
      const nextY = panDomain(g.cam.y, dy, box.b, box.t, isCostAxis(s.y) && logActive, baseDomain.y);
      const next = { x: nextX, y: nextY };
      cameraRef.current = next;
      setCamera(next);
      return;
    }
    if (e.pointerType === "mouse" && W) {
      const hits = findHits(p.x, p.y, 14);
      onHover(hits[0]?.id || null);
    }
  };

  const finishPointer = (e, cancelled = false) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (pointers.current.size > 0) {
      if (g) g.pinch = true;
      return;
    }
    gesture.current = null;
    setDragging(false);
    if (cancelled || !g || g.moved || g.pinch) return;
    const p = localPoint(e);
    const hits = findHits(p.x, p.y, mobile ? 22 : 15);
    if (hits.length === 1) {
      setCluster(null);
      onSelect(hits[0].id);
    } else if (hits.length > 1) {
      setCluster({ x: p.x, y: p.y, items: hits });
    } else {
      setCluster(null);
    }
  };

  const onKeyDown = (e) => {
    const list = (s.only ? analysis.edge : analysis.points).slice().sort((a, b) => metricOf(a, s.x, s) - metricOf(b, s.x, s));
    if (!list.length) return;
    if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      const idx = list.findIndex((m) => m.id === (hoveredId || selectedId));
      const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
      const next = list[(idx + dir + list.length) % list.length] || list[0];
      onHover(next.id);
      onSelect(next.id, { quiet: true });
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomAround(1 / 1.4);
    } else if (e.key === "-") {
      e.preventDefault();
      zoomAround(1.4);
    } else if (e.key === "0") {
      e.preventDefault();
      setCamera(null);
    } else if (e.key === "Enter" && selectedId) {
      e.preventDefault();
      onOpenDetail(selectedId);
    }
  };

  const focusIds = useMemo(() => new Set([selectedId, hoveredId, ...(compareIds || []), ...(s.pinned || [])].filter(Boolean)), [selectedId, hoveredId, compareIds, s.pinned]);
  const hasFocus = Boolean(hoveredId || selectedId);
  const hoveredPoint = hoveredId && hoveredId !== selectedId ? coordMap.get(hoveredId) : null;
  const selectedPoint = selectedId ? coordMap.get(selectedId) : null;

  const axisName = (k) => (k === "cost" ? "当前费用" : k === "apiCost" ? "API 原价费用" : k === "score" ? "智能指数" : k === "time" ? "单任务耗时" : "Token 消耗");
  const xTitle = `${axisName(s.x)} · ${axisUnitFor(s.x, currency)}（${axisDirection(s.x)}${isCostAxis(s.x) ? (logActive ? " · 对数轴" : " · 线性轴") : ""}）`;
  const yTitle = `${s.y === "score" ? `AA 智能指数${dataVersion ? " v" + dataVersion : ""}` : axisName(s.y)} · ${axisUnitFor(s.y, currency)} · ${axisDirection(s.y)}`;

  const feasibleBox = useMemo(() => {
    let x0 = box.l, x1 = box.r, y0 = box.t, y1 = box.b;
    let active = false;
    if (s.maxCost !== "" && s.maxCost != null) {
      const bound = Number(s.maxCost);
      if (s.x === "cost" && xSc(bound) >= box.l && xSc(bound) <= box.r) { x1 = xSc(bound); active = true; }
      if (s.y === "cost" && ySc(bound) >= box.t && ySc(bound) <= box.b) { y0 = ySc(bound); active = true; }
    }
    if (s.maxTime !== "" && s.maxTime != null) {
      const bound = Number(s.maxTime) * 60;
      if (s.x === "time" && xSc(bound) >= box.l && xSc(bound) <= box.r) { x1 = xSc(bound); active = true; }
      if (s.y === "time" && ySc(bound) >= box.t && ySc(bound) <= box.b) { y1 = ySc(bound); active = true; }
    }
    return active ? { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) } : null;
  }, [s.maxCost, s.maxTime, s.x, s.y, xSc, ySc, box]);

  const visibleLegendFamilies = useMemo(() => {
    const map = new Map();
    for (const m of analysis.matched) {
      if (!map.has(m.family)) map.set(m.family, { family: m.family, color: colorFor(m), model: m, count: 0 });
      map.get(m.family).count++;
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [analysis.matched]);

  const legendStyle = {
    left: mobile ? 8 : box.l,
    bottom: mobile ? 68 : 88,
    maxWidth: mobile ? W - 16 : Math.min(W >= 2500 ? 2000 : 860, W * 0.6),
  };

  return (
    <div
      ref={wrapRef}
      className={"chart-stage" + (dragging ? " dragging" : "")}
      tabIndex={0}
      role="application"
      aria-label="帕累托交互画布。方向键切换配置，加减号缩放，数字 0 恢复全图，回车打开详情。"
      onKeyDown={onKeyDown}
    >
      <svg
        id="scatter"
        ref={svgRef}
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        xmlns="http://www.w3.org/2000/svg"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finishPointer(e)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") onHover(null); }}
        onDoubleClick={(e) => {
          const p = localPoint(e);
          const hits = findHits(p.x, p.y, 16);
          if (hits[0]) { onSelect(hits[0].id); focusId(hits[0].id, 2.2); }
        }}
        style={{ touchAction: "none", display: "block", userSelect: "none" }}
      >
        <defs>
          <linearGradient id={"frontier-fill-" + uid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={s.frontierColor} stopOpacity={dark ? 0.2 : 0.14} />
            <stop offset="100%" stopColor={s.frontierColor} stopOpacity="0" />
          </linearGradient>
          <clipPath id={"plot-clip-" + uid}>
            <rect x={box.l} y={box.t} width={Math.max(0, box.r - box.l)} height={Math.max(0, box.b - box.t)} />
          </clipPath>
          <marker id={"arrow-" + uid} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,1 L7,4 L0,7" fill="none" stroke="context-stroke" strokeWidth="1.4" />
          </marker>
        </defs>

        <rect x={box.l} y={box.t} width={Math.max(0, box.r - box.l)} height={Math.max(0, box.b - box.t)} rx="8" fill="var(--plot-bg)" />

        {feasibleBox && feasibleBox.w > 1 && feasibleBox.h > 1 && (
          <rect x={feasibleBox.x} y={feasibleBox.y} width={feasibleBox.w} height={feasibleBox.h} fill="#10b981" fillOpacity={dark ? 0.07 : 0.055} stroke="#10b981" strokeOpacity="0.3" strokeDasharray="4 5" />
        )}

        <g className="grid-layer" pointerEvents="none">
          {xTicks.map((t, i) => {
            const x = xSc(t);
            return (
              <g key={"xt" + i}>
                <line x1={x} x2={x} y1={box.t} y2={box.b} stroke="var(--grid)" strokeWidth="1" />
                <text x={x} y={box.b + (mobile ? 17 : 21)} textAnchor="middle" fontSize={mobile ? 10 : Math.min(15, W / 135 + 4)} fill="var(--text-3)">{formatTick(s.x, t, currency)}</text>
              </g>
            );
          })}
          {yTicks.map((t, i) => {
            const y = ySc(t);
            return (
              <g key={"yt" + i}>
                <line x1={box.l} x2={box.r} y1={y} y2={y} stroke="var(--grid)" strokeWidth="1" />
                <text x={box.l - (mobile ? 8 : 12)} y={y + 4} textAnchor="end" fontSize={mobile ? 10 : Math.min(15, W / 135 + 4)} fill="var(--text-3)">{formatTick(s.y, t, currency)}</text>
              </g>
            );
          })}
          <line x1={box.l} x2={box.r} y1={box.b} y2={box.b} stroke="var(--axis-line)" strokeWidth="1.2" />
          <line x1={box.l} x2={box.l} y1={box.t} y2={box.b} stroke="var(--axis-line)" strokeWidth="1.2" />
          <text x={(box.l + box.r) / 2} y={mobile ? box.b + 35 : H - 26} textAnchor="middle" fontSize={mobile ? 10.5 : Math.min(22, W / 135 + 5)} fontWeight="600" fill="var(--text-2)">
            {mobile ? `${axisName(s.x)}（${axisUnitFor(s.x, currency)}）· ${s.x === "score" ? "越高越好" : "越低越好"}${isCostAxis(s.x) && logActive ? " · 对数轴" : ""}` : xTitle}
          </text>
          {mobile ? (
            <text x={box.l} y={box.t - 10} textAnchor="start" fontSize="10.5" fontWeight="600" fill="var(--text-2)">
              {s.y === "score" ? `AA 智能指数 ↑` : `${axisName(s.y)}（${axisUnitFor(s.y, currency)}）↓`}{isCostAxis(s.y) && logActive ? " · 对数" : ""}
            </text>
          ) : (
            <text
              x={W >= 2500 ? 34 : 22}
              y={(box.t + box.b) / 2}
              textAnchor="middle"
              fontSize={W >= 2500 ? 22 : 13}
              fontWeight="600"
              fill="var(--text-2)"
              transform={`rotate(-90 ${W >= 2500 ? 34 : 22} ${(box.t + box.b) / 2})`}
            >
              {yTitle}
            </text>
          )}
        </g>

        <g clipPath={`url(#plot-clip-${uid})`} pointerEvents="none">
          {s.line !== "隐藏" && edgeCoords.length > 1 && (
            <g opacity={clamp(Number(s.opacity) / 100, 0, 1)}>
              {s.y === "score" && edgeCoords.length >= 2 && (
                <polygon
                  points={`${edgeCoords[0].px},${box.b} ${frontierPoints} ${edgeCoords.at(-1).px},${box.b}`}
                  fill={`url(#frontier-fill-${uid})`}
                />
              )}
              <polyline
                points={frontierPoints}
                fill="none"
                stroke={s.frontierColor}
                strokeWidth={(Number(s.frontierWidth) || 2.2) * (W > 2400 ? 1.25 : 1)}
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={lineDash(s.line, W > 2400 ? 1.4 : 1)}
              />
            </g>
          )}

          {effortSegments.map((seg) => {
            const opacity = seg.active ? seg.style.opacity / 100 : (hasFocus ? 0.1 : seg.style.opacity / 145);
            return (
              <polyline
                key={seg.key}
                points={seg.coords.map((p) => `${p.px},${p.py}`).join(" ")}
                fill="none"
                stroke={seg.color}
                strokeWidth={seg.active ? seg.style.width + 0.7 : seg.style.width}
                strokeOpacity={opacity}
                strokeDasharray={lineDash(seg.style.dash, 1)}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            );
          })}

          {genSegments.map((seg) => {
            const opacity = seg.active ? seg.style.opacity / 100 : hasFocus ? 0.08 : seg.style.opacity / 160;
            return (
              <polyline
                key={seg.key}
                points={seg.coords.map((p) => `${p.px},${p.py}`).join(" ")}
                fill="none"
                stroke={seg.color}
                strokeWidth={seg.active ? seg.style.width + 0.6 : seg.style.width}
                strokeOpacity={opacity}
                strokeDasharray={lineDash(seg.style.dash, 1.1)}
                markerEnd={`url(#arrow-${uid})`}
                strokeLinejoin="round"
              />
            );
          })}
        </g>

        {hoveredPoint && (
          <g pointerEvents="none" className="crosshair">
            <line x1={hoveredPoint.px} x2={hoveredPoint.px} y1={box.t} y2={box.b} stroke={colorFor(hoveredPoint)} strokeOpacity="0.5" strokeDasharray="3 4" />
            <line x1={box.l} x2={box.r} y1={hoveredPoint.py} y2={hoveredPoint.py} stroke={colorFor(hoveredPoint)} strokeOpacity="0.5" strokeDasharray="3 4" />
            <rect x={hoveredPoint.px - 26} y={box.b + 2} width="52" height="17" rx="4" fill={colorFor(hoveredPoint)} />
            <text x={hoveredPoint.px} y={box.b + 14} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">{formatTick(s.x, metricOf(hoveredPoint, s.x, s), currency)}</text>
          </g>
        )}

        <g className="points-layer">
          {coords.map((p) => {
            const isEdge = analysis.edgeIds.has(p.id) || s.only;
            const isSelected = p.id === selectedId;
            const isHover = p.id === hoveredId;
            const isCompare = compareIds.includes(p.id);
            const isPinned = s.pinned?.includes(p.id);
            const isContext = !analysis.edgeIds.has(p.id) && !analysis.points.some((m) => m.id === p.id);
            const dim = hasFocus && !focusIds.has(p.id) && !isSelected;
            const c = colorFor(p);
            const icon = logoSrc(p);
            return (
              <g
                key={p.id}
                className="scatter-point"
                data-point-id={p.id}
                opacity={dim ? (isEdge ? 0.48 : 0.24) : isContext ? 0.86 : 1}
                pointerEvents="none"
              >
                {isSelected && <circle cx={p.px} cy={p.py} r={p.r + 10} fill="none" stroke={s.frontierColor} strokeWidth="1.3" strokeDasharray="3 3" opacity="0.85" />}
                {(isEdge || isSelected || isHover) && !isContext && (
                  <circle cx={p.px} cy={p.py} r={p.r + (isSelected ? 5.5 : 4)} fill={isSelected ? s.frontierColor : c} fillOpacity={isSelected ? 0.2 : isEdge ? 0.14 : 0.08} />
                )}
                <circle
                  cx={p.px}
                  cy={p.py}
                  r={p.r}
                  fill={isContext ? "var(--plot-bg)" : dark ? "#182131" : "#ffffff"}
                  stroke={isSelected ? s.frontierColor : isCompare || isPinned ? "#f59e0b" : c}
                  strokeWidth={isSelected ? 2.6 : isEdge ? 1.8 : 1.25}
                  strokeDasharray={isContext ? "2 2" : ""}
                />
                {icon && (
                  <image
                    href={icon}
                    x={p.px - p.r * 0.72}
                    y={p.py - p.r * 0.72}
                    width={p.r * 1.44}
                    height={p.r * 1.44}
                    preserveAspectRatio="xMidYMid meet"
                  />
                )}
                {(isPinned || isCompare) && <circle cx={p.px + p.r * 0.82} cy={p.py - p.r * 0.82} r="3.2" fill={isPinned ? "#f59e0b" : "#2563eb"} stroke="#fff" strokeWidth="1" />}
              </g>
            );
          })}
        </g>

        <g className="labels-layer" pointerEvents="none">
          {labels.map((l) => {
            const p = l.p;
            const isSel = p.id === selectedId;
            const lx = l.x + 5 + (l.icon ? l.f * 1.5 : 0);
            const anchorX = p.px > l.x + l.w / 2 ? l.x : l.x + l.w;
            const anchorY = p.py > l.y + l.h / 2 ? l.y + l.h : l.y;
            const needsLeader = Math.hypot(anchorX - p.px, anchorY - p.py) > p.r + 12;
            return (
              <g key={"label" + p.id} className="point-label" data-label-id={p.id}>
                {needsLeader && <line x1={p.px} y1={p.py} x2={anchorX} y2={anchorY} stroke={l.color} strokeOpacity="0.42" strokeWidth="0.9" />}
                <rect
                  x={l.x}
                  y={l.y}
                  width={l.w}
                  height={l.h}
                  rx="6"
                  fill="var(--label-bg)"
                  fillOpacity={isSel ? "0.98" : "0.91"}
                  stroke={isSel ? s.frontierColor : "var(--label-border)"}
                  strokeWidth={isSel ? "1.3" : "0.8"}
                />
                {l.icon && <image href={l.icon} x={l.x + 4} y={l.y + (l.h - l.f * 1.2) / 2} width={l.f * 1.2} height={l.f * 1.2} preserveAspectRatio="xMidYMid meet" />}
                <text x={lx} y={l.y + l.h / 2 + l.f * 0.35} fontSize={l.f} fontWeight={isSel ? "700" : "600"} fill={isSel ? "var(--text)" : "var(--text-2)"}>{l.text}</text>
              </g>
            );
          })}
        </g>

        <rect x={box.l} y={box.t} width={Math.max(0, box.r - box.l)} height={Math.max(0, box.b - box.t)} fill="none" stroke="var(--plot-border)" strokeWidth="1" rx="8" pointerEvents="none" />
      </svg>

      {hoveredPoint && !dragging && !cluster && (
        <div
          className="hover-card"
          data-obstacle="tooltip"
          style={tooltipPosition(hoveredPoint, W, H)}
        >
          <div className="hover-head">
            <span className="dot" style={{ background: colorFor(hoveredPoint) }} />
            <b>{hoveredPoint.model}</b>
            <span className="tier-tag">{effort(hoveredPoint)}</span>
          </div>
          <div className="hover-metrics">
            <span><small>指数</small>{fmt("score", hoveredPoint.score)}</span>
            <span><small>当前费用</small>{moneyIn(hoveredPoint.cost, currency)}</span>
            <span><small>耗时</small>{fmt("time", hoveredPoint.time)}</span>
          </div>
          {hoveredPoint.priceInfo && (
            <div className="hover-price-meta">
              <span>{hoveredPoint.priceInfo.tag}{hoveredPoint.priceInfo.planName ? ` · ${hoveredPoint.priceInfo.planName}` : ""}</span>
              <small>原始 {moneyIn(hoveredPoint.usdCost ?? hoveredPoint.cost, "USD")} · API 换算 {moneyIn(hoveredPoint.apiCost, currency)}</small>
            </div>
          )}
          <div className="hover-hint">点击锁定并打开档位对比 · 重合点可点选</div>
        </div>
      )}

      {cluster && (
        <div className="cluster-pop" data-obstacle="cluster" style={clusterPosition(cluster, W, H)}>
          <div className="cluster-title">此处有 {cluster.items.length} 个候选配置</div>
          {cluster.items.map((m) => (
            <button
              key={m.id}
              className="cluster-row"
              onClick={() => { onSelect(m.id); setCluster(null); }}
            >
              <span className="dot" style={{ background: colorFor(m) }} />
              <span className="grow ellipsis">{m.name}</span>
              <b>{fmt("score", m.score)}</b>
            </button>
          ))}
          <button className="text-btn" onClick={() => setCluster(null)}>取消</button>
        </div>
      )}

      {!analysis.points.length && (
        <div className="canvas-empty" role="status">
          <div className="empty-kicker">当前视野没有可绘制的点</div>
          <h2>{analysis.matched.length ? `${analysis.matched.length} 条匹配记录缺少当前轴数值` : "没有配置同时满足这些条件"}</h2>
          <p>{analysis.matched.length ? "对数费用轴会排除零费用记录；切换线性轴或放宽预算限制即可恢复。" : "调整筛选条件不会清除已固定的参考点。"}</p>
          <div className="row-actions">
            {onUndo && <button className="btn secondary" onClick={onUndo}>撤销上次条件</button>}
            <button className="btn primary" onClick={onResetFilters}>恢复全量视图</button>
          </div>
        </div>
      )}

      <div className="chart-legend" data-obstacle="legend" style={legendStyle}>
        <button
          className={"legend-frontier" + (s.only ? " active" : "")}
          onClick={() => set({ only: !s.only })}
          title="仅显示前沿点（前沿集合不变）"
        >
          <span className="legend-line" style={{ borderColor: s.frontierColor }} />
          前沿 {analysis.edge.length}
        </button>
        {pricing !== "api" && pricingStats && (
          <div className="legend-coverage" data-obstacle="legendCov">
            <span className="cov-plan" title="套餐规则命中的配置数">{mobile ? "命中" : "套餐命中"} {pricingStats.hit}</span>
            <span className="cov-fallback" title="按 API 原价回退的配置数">{mobile ? "回退" : "API 回退"} {pricingStats.fallback}</span>
            {pricingStats.hidden > 0 && <span className="cov-hidden" title="未配套餐已隐藏的配置数">{mobile ? "隐" : "隐藏"} {pricingStats.hidden}</span>}
            {onOpenPricing && <button className="cov-edit" onClick={onOpenPricing}>计价配置</button>}
          </div>
        )}
        <div className="legend-families">
          {visibleLegendFamilies.slice(0, mobile ? 3 : 12).map((item) => {
            const off = s.hidden?.includes(item.family);
            return (
              <button
                key={item.family}
                className={"legend-chip" + (off ? " off" : "")}
                onClick={() => set({ hidden: toggle(s.hidden || [], item.family) })}
                title={off ? `显示 ${item.family}（当前已隐藏）` : `从图中暂时隐藏 ${item.family}`}
              >
                <span className="dot" style={{ background: item.color }} />
                {item.family}
              </button>
            );
          })}
          {visibleLegendFamilies.length > (mobile ? 3 : 12) && (
            <span className="legend-more">+{visibleLegendFamilies.length - (mobile ? 3 : 12)}</span>
          )}
        </div>
      </div>

      {s.sizeByThird && (
        <div className="size-legend" data-obstacle="sizeLegend" style={{ left: legendStyle.left, bottom: mobile ? 108 : 152 }}>
          <span>面积 = {axisName(thirdKey)}</span>
          {[0.25, 0.65, 1].map((t) => (
            <i key={t} style={{ width: 8 + t * 12, height: 8 + t * 12 }} />
          ))}
          <b>{isCostAxis(thirdKey) ? currencySymbol(currency) + (thirdMax >= 100 ? Math.round(thirdMax) : Number(thirdMax.toPrecision(3))) : thirdKey === "time" ? shortTime(thirdMax) : thirdKey === "tokens" ? formatTokens(thirdMax) : thirdMax.toFixed(1)}</b>
        </div>
      )}

      {analysis.contextPoints?.length > 0 && (
        <div className="context-note" data-obstacle="contextNote">
          {analysis.contextPoints.length} 个固定参考点超出当前条件，仅作参照，不参与前沿计算
        </div>
      )}

      <div className="canvas-zoom-tools" data-obstacle="zoomTools" style={{ right: mobile ? 8 : 14, top: mobile ? box.t + 6 : 86 }}>
        <button title="放大" aria-label="放大画布" onClick={() => zoomAround(1 / 1.45, coordMap.get(selectedId)?.px, coordMap.get(selectedId)?.py)}><Plus /></button>
        <button title="缩小" aria-label="缩小画布" onClick={() => zoomAround(1.45, coordMap.get(selectedId)?.px, coordMap.get(selectedId)?.py)}><Minus /></button>
        <button title="还原全图" aria-label="还原全图" onClick={() => { cameraRef.current = null; setCamera(null); }}><RotateCcw /></button>
        <button title="全屏画布" aria-label="切换全屏画布" onClick={() => {
          if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
          else document.exitFullscreen?.();
        }}><Maximize2 /></button>
      </div>

      {analysis.excluded > 0 && (
        <div
          className="excluded-hint"
          data-obstacle="excludedHint"
          style={{ right: W - box.r + 4, top: Math.max(box.t + 6, box.b - 34) }}
        >
          <span>{analysis.excluded} 条{ s.log && hasCost ? "未入图" : "缺坐标未入图"}</span>
          {s.log && hasCost && <button onClick={() => set({ log: false })}>切线性轴找回</button>}
        </div>
      )}
    </div>
  );
}

function scaleMake(key, domain, range, log) {
  return makeScale(key, domain, range, log);
}

function clampSpan(center, span, minSpan, maxSpan) {
  const s = clamp(span, minSpan, maxSpan);
  return [center - s / 2, center + s / 2];
}

function scaleDomainAroundLog(logCenter, logSpan, minLog, maxLog) {
  const s = clamp(logSpan, minLog, maxLog);
  return [Math.exp(logCenter - s / 2), Math.exp(logCenter + s / 2)];
}

function panDomain(domain, deltaPx, r0, r1, isLog, baseDomain) {
  const s = isLog ? scaleLog().domain(domain).range([r0, r1]) : scaleLinear().domain(domain).range([r0, r1]);
  const shift = s.invert(r0 + deltaPx) - s.invert(r0);
  const width = domain[1] - domain[0];
  const baseW = baseDomain[1] - baseDomain[0];
  const minC = baseDomain[0] - baseW * 0.35;
  const maxC = baseDomain[1] + baseW * 0.35;
  let a = domain[0] + shift;
  let b = a + width;
  if (a < minC) { a = minC; b = a + width; }
  if (b > maxC) { b = maxC; a = b - width; }
  return [a, b];
}

function pinchDomain(cam, factor, oldMid, midPx, box, s, logActive) {
  const calc = (axis, range) => {
    const isLog = logActive && isCostAxis(axis === "x" ? s.x : s.y);
    const domain = cam[axis];
    const spanLog = isLog ? Math.log(domain[1] / domain[0]) : null;
    const spanLin = domain[1] - domain[0];
    const t = clamp((midPx[axis === "x" ? "x" : "y"] - range[0]) / (range[1] - range[0]), -0.5, 1.5);
    if (isLog) {
      const nextSpan = clamp(spanLog * factor, spanLog * 0.01, spanLog * 4);
      const lc = Math.log(oldMid[axis]);
      return [Math.exp(lc - nextSpan * t), Math.exp(lc + nextSpan * (1 - t))];
    }
    const nextSpan = clamp(spanLin * factor, spanLin * 0.01, spanLin * 4);
    return [oldMid[axis] - nextSpan * t, oldMid[axis] + nextSpan * (1 - t)];
  };
  return { x: calc("x", [box.l, box.r]), y: calc("y", [box.b, box.t]) };
}

function tooltipPosition(p, W, H) {
  const width = 268;
  let x = p.px + 20;
  let y = p.py - 130;
  if (x + width > W - 12) x = p.px - width - 20;
  x = clamp(x, 10, Math.max(10, W - width - 10));
  y = clamp(y, 90, Math.max(90, H - 240));
  return { left: x, top: y, width };
}

function clusterPosition(c, W, H) {
  return {
    left: clamp(c.x + 12, 8, Math.max(8, W - 310)),
    top: clamp(c.y - 40, 80, Math.max(80, H - 320)),
  };
}
