import { EFFORT_ORDER, effortLabel } from "./taxonomy.js";
import { colorFor } from "./brands.js";
import { select, metaFor } from "./core.js";

const finite = (n) => n != null && Number.isFinite(n);
const diffOrNull = (a, b) => (finite(a) && finite(b) ? a - b : null);

export function orderedEfforts(list) {
  return [...list].sort(
    (a, b) =>
      (metaFor(a).effortRank ?? 99) - (metaFor(b).effortRank ?? 99) ||
      (finite(a.cost) && finite(b.cost) ? a.cost - b.cost : 0),
  );
}

export function effortStepAnalysis(allModels, modelName, selectedId, options = {}) {
  const first = allModels.find((m) => m.model === modelName || m.slug === modelName);
  if (!first) return [];
  const key = first.slug || first.model;
  const siblings = allModels.filter((m) => (m.slug || m.model) === key);
  const group = orderedEfforts(siblings);
  const rows = [];
  let bestRatio = 0;
  const raw = group.map((m, i) => {
    const prev = i > 0 ? group[i - 1] : null;
    const ds = prev ? diffOrNull(m.score, prev.score) : null;
    const dc = prev ? diffOrNull(m.cost, prev.cost) : null;
    const dt = prev ? diffOrNull(m.time, prev.time) : null;
    const ratio = finite(ds) && finite(dc) && dc > 0 ? ds / dc : null;
    if (ratio != null && ds > 0 && ratio > bestRatio) bestRatio = ratio;
    return { m, prev, ds, dc, dt, ratio };
  });

  const sym = options.currencySymbol || "$";
  const unitNote = options.costUnit ? `（${options.costUnit}）` : "";
  for (let i = 0; i < raw.length; i++) {
    const { m, prev, ds, dc, dt, ratio } = raw[i];
    const reasons = [];
    let tag = i === 0 ? "基准档" : "可选";
    if (!finite(m.score) || !finite(m.cost) || !finite(m.time)) {
      tag = "数据缺失";
      reasons.push("费用或耗时缺失，无法计算完整增量");
    } else if (prev) {
      if (ds != null && ds <= 0 && dc >= 0) {
        tag = ds < 0 ? "分数倒退" : "零增益";
        reasons.push(`较 ${effortLabel(prev.effort)} 多花 ${moneyDelta(dc, sym)}、得分${ds < 0 ? "反而下降" : "不变"}`);
      } else if (dc === 0 && ds > 0) {
        tag = "零成本增益";
        reasons.push(`新增费用为 ${sym}0，分数仍有提升`);
      } else if (ds != null && ds > 0 && ratio != null && bestRatio > 0) {
        if (ratio >= bestRatio * 0.85) tag = "甜点位";
        else if (ratio < bestRatio * 0.35) tag = "边际递减";
        reasons.push(`每多花 ${sym}1 增加 ${ratio.toFixed(2)} 分${unitNote}`);
      } else if (ds === 0) {
        reasons.push("分数未变，成本或耗时发生变化");
      }
      if (dt != null && dt > 0) reasons.push(`多耗时 ${formatSecondsDelta(dt)}`);
      else if (dt != null && dt < 0) reasons.push(`节省耗时 ${formatSecondsDelta(-dt)}`);
    }
    rows.push({
      m,
      selected: m.id === selectedId,
      score: m.score,
      cost: m.cost,
      time: m.time,
      dScore: prev ? ds : null,
      dCost: prev ? dc : null,
      dTime: prev ? dt : null,
      costRatio: prev && finite(prev.cost) && prev.cost > 0 && finite(m.cost) ? m.cost / prev.cost : null,
      costPerPoint: ratio,
      tag,
      note: reasons.join(" · ") || "起始档位基准",
    });
  }
  return rows;
}

function moneyDelta(n, sym = "$") {
  if (!finite(n)) return "—";
  return (n >= 0 ? `+${sym}` : `-${sym}`) + Math.abs(n).toFixed(3);
}

function formatSecondsDelta(n) {
  if (n >= 60) return (n / 60).toFixed(1) + " 分钟";
  return Math.round(n) + " 秒";
}

export function routingRecommendations(models, s, targetScore) {
  const matched = select(models, s);
  const nonScore = { ...s, minScore: "" };
  const pool = select(models, nonScore).filter((m) => finite(m.score));
  const target =
    targetScore !== "" && targetScore != null && Number.isFinite(Number(targetScore))
      ? Number(targetScore)
      : s.minScore !== "" && s.minScore != null
        ? Number(s.minScore)
        : 0;
  const reaching = pool.filter((m) => m.score >= target);
  const highest = [...matched].sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity))[0] || null;
  const cheapest = [...reaching]
    .filter((m) => finite(m.cost))
    .sort((a, b) => a.cost - b.cost || b.score - a.score)[0] || null;
  const fastest = [...reaching]
    .filter((m) => finite(m.time))
    .sort((a, b) => a.time - b.time || b.score - a.score)[0] || null;
  const valuePool = reaching.filter((m) => finite(m.cost) && m.cost > 0);
  const nearTop = highest
    ? valuePool.filter((m) => m.score >= highest.score * 0.9)
    : valuePool;
  const bestValue = [...(nearTop.length ? nearTop : valuePool)].sort(
    (a, b) => b.score / b.cost - a.score / a.cost,
  )[0] || null;
  return { matchedCount: matched.length, highest, cheapest, fastest, bestValue, target };
}

export function buildEffortSegments(allModels, plotted, s, selectedId, hoveredId) {
  if (!s.effortLine?.on) return [];
  const plottedIds = new Set(plotted.map((m) => m.id));
  const keys = new Set(plotted.map((m) => m.slug || m.model));
  const activeModels = new Set(
    [...plotted].filter((m) => m.id === selectedId || m.id === hoveredId).map((m) => m.slug || m.model),
  );
  const showAll = s.connections;
  const segments = [];
  for (const key of keys) {
    const isActive = activeModels.has(key);
    if (!showAll && !isActive) continue;
    const ordered = orderedEfforts(allModels.filter((m) => (m.slug || m.model) === key));
    if (ordered.some((m) => metaFor(m).effortRank >= EFFORT_ORDER.length)) continue;
    let run = [];
    let prevOrderedIdx = -1;
    const flush = () => {
      if (run.length >= 2)
        segments.push({
          key: key + ":" + run[0].id,
          points: run,
          color: s.effortLine.color || colorFor(run[0]),
          style: s.effortLine,
          active: isActive,
        });
      run = [];
    };
    for (const m of ordered) {
      const idx = ordered.indexOf(m);
      if (!plottedIds.has(m.id)) continue;
      if (run.length && prevOrderedIdx >= 0 && idx !== prevOrderedIdx + 1) flush();
      run.push(m);
      prevOrderedIdx = idx;
    }
    flush();
  }
  return segments;
}

export function buildGenerationSegments(allModels, plotted, s, selectedId, hoveredId) {
  if (!s.genLine?.on) return [];
  const selected = allModels.find((m) => m.id === selectedId);
  const hovered = allModels.find((m) => m.id === hoveredId);
  const keys = new Set();
  if (s.genConnections) {
    for (const m of plotted) keys.add(`${m.family}::${metaFor(m).subKey}::${m.effort}`);
  }
  for (const m of [selected, hovered]) {
    if (m) keys.add(`${m.family}::${metaFor(m).subKey}::${m.effort}`);
  }
  const curves = [];
  for (const key of keys) {
    const [family, subFamily, effort] = splitGenKey(key);
    const plottedIds = new Set(plotted.map((m) => m.id));
    const orderedGroup = allModels
      .filter((m) => m.family === family && metaFor(m).subKey === subFamily && m.effort === effort)
      .sort((a, b) => compareMetaVersion(a, b));
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const p0 = run[0];
        curves.push({
          key: "gen:" + key + ":" + p0.id,
          points: run,
          color: s.genLine.color || colorFor(p0),
          style: s.genLine,
          label: `${metaFor(p0).subFamily} · ${effortLabel(effort)}`,
          active: (selected && metaFor(selected).subKey === subFamily && selected.effort === effort) ||
            (hovered && metaFor(hovered).subKey === subFamily && hovered.effort === effort),
        });
      }
      run = [];
    };
    let lastIdx = -1;
    orderedGroup.forEach((m, idx) => {
      if (!plottedIds.has(m.id)) return;
      if (run.length && idx !== lastIdx + 1) flush();
      run.push(m);
      lastIdx = idx;
    });
    flush();
  }
  return curves;
}

function compareMetaVersion(a, b) {
  const va = metaFor(a).version || [0];
  const vb = metaFor(b).version || [0];
  const n = Math.max(va.length, vb.length);
  for (let i = 0; i < n; i++) {
    const d = (va[i] || 0) - (vb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function splitGenKey(key) {
  const last = key.lastIndexOf("::");
  const first = key.indexOf("::");
  return [key.slice(0, first), key.slice(first + 2, last), key.slice(last + 2)];
}

export function computeSnapshotDiff(current, previous) {
  if (!current?.models || !previous?.models) return null;
  const prevMap = new Map(previous.models.map((m) => [m.id, m]));
  const curMap = new Map(current.models.map((m) => [m.id, m]));
  const added = current.models.filter((m) => !prevMap.has(m.id));
  const removed = previous.models.filter((m) => !curMap.has(m.id));
  const changed = [];
  for (const m of current.models) {
    const p = prevMap.get(m.id);
    if (!p) continue;
    const rawCost = (r) => r.usdCost ?? r.cost;
    const ds = diffOrNull(m.score, p.score);
    const dc = diffOrNull(rawCost(m), rawCost(p));
    const dt = diffOrNull(m.time, p.time);
    if ((ds != null && ds !== 0) || (dc != null && dc !== 0) || (dt != null && dt !== 0) || m.effort !== p.effort)
      changed.push({ m, prev: p, ds, dc, dt, effortChanged: m.effort !== p.effort });
  }
  return {
    versionMismatch: current.version !== previous.version,
    currentVersion: current.version,
    previousVersion: previous.version,
    currentUpdated: current.updated,
    previousUpdated: previous.updated,
    added,
    removed,
    changed,
  };
}

export function generationPeers(models, modelName, effortValue) {
  const first = models.find((m) => m.model === modelName);
  if (!first) return [];
  const subKey = metaFor(first).subKey;
  return models
    .filter((m) => metaFor(m).subKey === subKey && m.effort === effortValue)
    .sort(compareMetaVersion);
}
