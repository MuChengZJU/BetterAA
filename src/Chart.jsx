import React, { useLayoutEffect, useRef, useState } from "react";
import { scaleLinear, scaleLog } from "d3-scale";
import { axes, colors, group, effort, fmt, toggle, uniq } from "./core";
import { logos } from "./logos";
import {
  ArrowRightLeft,
  ChevronDown,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";

function Axis({ axis, s, set }) {
  const other = axis === "x" ? "y" : "x";
  return (
    <label className="axis">
      <b>{axis.toUpperCase()}</b>
      <select
        aria-label={axis + " 轴"}
        value={s[axis]}
        onChange={(e) =>
          set({
            [axis]: e.target.value,
            ...(e.target.value === s[other] ? { [other]: s[axis] } : {}),
          })
        }
      >
        {Object.entries(axes).map(([k, v]) => (
          <option value={k} key={k}>
            {window.innerWidth <= 410 ? v.replace("单任务", "") : v}
          </option>
        ))}
      </select>
      <ChevronDown />
    </label>
  );
}
function scale(key, items, range, log, count) {
  const a = items.map((m) => m[key]),
    lo = Math.min(...a),
    hi = Math.max(...a);
  if (key === "cost" && log) {
    const pad = Math.max(0.24, (Math.log(hi) - Math.log(lo)) * 0.053);
    const scale = scaleLog()
      .domain([lo / Math.exp(pad), hi * Math.exp(pad)])
      .range(range);
    let ticks = scale
      .ticks(12)
      .filter((t) => [1, 2, 5].includes(+t.toExponential().split("e")[0]));
    if (ticks.length > count * 1.38)
      ticks = ticks.filter((v) => v.toExponential().startsWith("1e"));
    if (ticks.length < 3) ticks = scale.ticks(5);
    return [scale, ticks];
  }
  const gap = Math.max((hi - lo) * 0.08, hi * 0.03, 0.01);
  const scale = scaleLinear()
    .domain([Math.max(0, lo - gap), hi + gap])
    .range(range);
  return [scale, scale.ticks(count)];
}
function tick(key, n) {
  return (
    (key === "cost" ? "$" : "") +
    Number(n.toPrecision(4)) +
    (key === "time" ? "s" : "")
  );
}
function labelLayout(points, edge, s, box, f, mobile) {
  if (s.labels === "关闭") return [];
  const modelCount = uniq(points.map((t) => t.model)).length;
  const occupied = [{ x: box.r - 32, y: box.b - 84, w: 40, h: 92 }],
    chosen = [],
    used = new Set(),
    levels = new Set();
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.font = "550 " + f + 'px "Inter Variable",sans-serif';
  const overlaps = (a, b, p = 0) =>
    a.x < b.x + b.w + p &&
    b.x < a.x + a.w + p &&
    a.y < b.y + b.h + p &&
    b.y < a.y + a.h + p;
  const max =
    Math.ceil(
      ((box.r - box.l) * (box.b - box.t)) /
        f ** 2 /
        (s.labels === "密集" ? 94 : 220),
    ) + (mobile ? 3 : 2);
  const list = [...points].sort((a, b) => b.score - a.score);
  const path = points.filter((p) => edge.has(p.id)).sort((a, b) => a.px - b.px);
  const intersects = ({ x, y, w, h }) =>
    s.line !== "隐藏" &&
    path.some((a, i) => {
      const b = path[i + 1];
      if (!b || b.px < x || a.px > x + w) return false;
      const at = (v) =>
        a.py + ((b.py - a.py) * (v - a.px)) / (b.px - a.px || 1);
      const start = at(Math.max(x, a.px)),
        end = at(Math.min(x + w, b.px));
      return Math.min(start, end) <= y + h && Math.max(start, end) >= y;
    });
  const queue = [
    ...list
      .filter((p) => {
        if (levels.has(p.family)) return false;
        levels.add(p.family);
        return true;
      })
      .slice(0, 3),
    ...path.slice(0, 1),
    ...list.filter((p) => edge.has(p.id)),
    ...list,
  ];
  for (const p of queue) {
    if (chosen.length >= max) break;
    if (
      used.has(p.id) ||
      ((mobile || s.labels === "智能") && used.has(p.model) && modelCount > 3)
    )
      continue;
    const name = p.model.replace(" 1214", ""),
      tag = mobile && points.length > 14 ? "" : effort(p);
    const icon = logos[p.family],
      iw = icon ? f * 1.65 : 0,
      nw = ctx.measureText(name).width;
    const w = nw + iw + (tag ? ctx.measureText(tag).width + 6 : 0) + 3,
      h = f * 1.65;
    const offset = f * 0.9;
    const positions = [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
      [1, -1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ];
    if (queue.indexOf(p) < 4 || points.length < 16)
      positions.push(
        [0, -2],
        [-1, -2],
        [1, -2],
        [0, 2],
        [-1, 2],
        [1, 2],
        [0, -3],
        [-1, -3],
        [1, -3],
      );
    let result;
    for (const [dx, dy] of positions) {
      const x = p.px + (dx === 0 ? -w / 2 : dx === 1 ? offset : -w - offset),
        y =
          p.py +
          (dy === 0
            ? -h / 2
            : dy > 0
              ? offset + (dy - 1) * h
              : -offset + dy * h);
      const rect = { x, y, w, h };
      if (
        x < box.l - 3 ||
        x + w > box.r + 5 ||
        y < box.t - h * 0.6 ||
        y + h > box.b + 3
      )
        continue;
      if (intersects(rect) || occupied.some((b) => overlaps(rect, b, f * 0.5)))
        continue;
      const hits = points.filter(
        (q) =>
          q !== p &&
          overlaps(
            rect,
            { x: q.px - f * 0.5, y: q.py - f * 0.5, w: f, h: f },
            1,
          ),
      ).length;
      if (!result || hits < result.hits)
        result = {
          ...rect,
          p,
          icon,
          iw,
          nw,
          name,
          tag,
          hits,
          leader: Math.abs(dy) > 1,
        };
      if (!hits) break;
    }
    if (result && result.hits === 0) {
      chosen.push(result);
      occupied.push(result);
      used.add(p.model);
      used.add(p.id);
    }
  }
  return chosen;
}

export function Chart({
  s,
  set,
  analysis,
  active,
  hover,
  detail,
  open,
  full,
  expand,
  reset,
}) {
  const drag = useRef(null),
    plot = useRef(null),
    [size, resize] = useState([0, 0]),
    [zoom, setZoom] = useState(null);
  const [W, H] = size,
    mobile = W < 600,
    f = Math.max(mobile ? 10.5 : 12, Math.min(22, W / 85));
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([e]) =>
      resize([
        Math.round(e.contentRect.width),
        Math.round(e.contentRect.height),
      ]),
    );
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, []);
  const { points, edge } = analysis;
  const state = JSON.stringify([s.x, s.y, s.log, points.map((m) => m.id)]);
  const region = zoom?.state === state ? zoom : null;
  const left = mobile ? (s.y === "score" ? 36 : 48) : f * 4.35,
    right = W - (mobile ? 21 : f * 2.1),
    top = f * 2.3,
    bottom = H - f * 4.6;
  const box = { l: left, r: right, t: top, b: bottom };
  const view = React.useMemo(() => {
    if (!points.length || W < 100 || H < 100) return null;
    const axis = (k, r, n) => {
      let [sc, t] = scale(k, points, r, s.log, n);
      if (region) {
        sc.domain(region[k]);
        t = sc.ticks(n);
      }
      let last = -Infinity;
      const ticks = t.filter((v) => {
        const d = Math.abs(sc(v) - r[0]);
        if (d - last < (k === s.x ? f * (mobile ? 4.6 : 5) : f * 2.3))
          return false;
        last = d;
        return true;
      });
      return [sc, ticks];
    };
    const [X, xt] = axis(
      s.x,
      [left, right],
      Math.max(4, Math.floor(W / f / 6.6)),
    );
    const [Y, yt] = axis(
      s.y,
      [bottom, top],
      Math.max(4, Math.floor(H / f / 5)),
    );
    const ids = new Set(edge.map((m) => m.id));
    const coords = points
      .map((m) => ({ ...m, px: X(m[s.x]), py: Y(m[s.y]) }))
      .filter(
        (m) => m.px >= left && m.px <= right && m.py >= top && m.py <= bottom,
      );
    const labels = labelLayout(coords, ids, s, box, f, mobile);
    const line = edge.map((m) => [X(m[s.x]), Y(m[s.y])].join(",")).join(" ");
    return { X, Y, xt, yt, coords, labels, line, ids };
  }, [state, W, H, region, s.only, s.labels]);
  const focus = view?.coords.find((p) => p.id === active);
  const highlight = focus && group(focus);
  const mag = (factor) => {
    if (!view || (factor < 1 && !region)) return;
    const depth = (region?.depth ?? 0) + (factor > 1 ? 1 : -1);
    if (depth <= 0) {
      setZoom(null);
      return;
    }
    const next = { state, depth };
    for (const [k, scale, pos] of [
      [s.x, view.X, focus?.px],
      [s.y, view.Y, focus?.py],
    ]) {
      const [a, b] = scale.range();
      const c = pos ?? (a + b) / 2;
      next[k] = [a, b].map((t) => scale.invert(c + (t - c) / factor));
    }
    setZoom(next);
  };
  function startDrag(e) {
    drag.current = null;
    if (!region || !view) return;
    drag.current = { x: e.clientX, y: e.clientY, view, region };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const d = drag.current;
    if (!d || !e.buttons) {
      if (e.pointerType === "mouse") hit(e, false);
      return;
    }
    const dx = d.x - e.clientX,
      dy = d.y - e.clientY;
    if (Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    hover(null);
    const next = { ...d.region };
    for (const [key, sc, delta] of [
      [s.x, d.view.X, dx],
      [s.y, d.view.Y, dy],
    ]) {
      const full = scale(key, points, sc.range(), s.log, 6)[0].domain();
      const range = sc.range();
      const min = Math.min(...full.map(sc)) - Math.min(...range);
      const max = Math.max(...full.map(sc)) - Math.max(...range);
      next[key] = range.map((t) =>
        sc.invert(t + Math.min(max, Math.max(min, delta))),
      );
    }
    setZoom(next);
  }
  const common = { onMouseLeave: () => hover(null) };
  function hit(e, click) {
    if (!view) return;
    const rect = plot.current.getBoundingClientRect();
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    const lab = view.labels.find(
      (l) => x >= l.x && x < l.x + l.w && y >= l.y && y < l.y + l.h,
    );
    let near = lab?.p,
      dist = mobile ? 22 : 14;
    if (!near)
      for (const p of view.coords) {
        const d = Math.hypot(p.px - x, p.py - y);
        if (d < dist) {
          near = p;
          dist = d;
        }
      }
    hover(near?.id);
    if (click && near) detail(near);
  }
  const title = (k) =>
    axes[k] + (k === "cost" ? " (USD)" : k === "time" ? " (秒)" : "");
  return (
    <section className={"chart card" + (full ? " full" : "")}>
      <div className="chartTools">
        <Axis {...{ axis: "x", s, set }} />
        <button
          className="icon swap"
          title="交换坐标轴"
          onClick={() => set({ x: s.y, y: s.x })}
        >
          <ArrowRightLeft />
        </button>
        <Axis {...{ axis: "y", s, set }} />
        <span className="grow" />
        {[s.x, s.y].includes("cost") && (
          <button
            role="switch"
            aria-checked={s.log}
            className="switcher"
            aria-label="费用对数刻度"
            onClick={() => set({ log: !s.log })}
          >
            <span className={"switch " + (s.log ? "on" : "")} />
            <span>
              对数<span className="wide">刻度</span>
            </span>
          </button>
        )}
        <div className="sep" />
        <button
          className="icon"
          title="图表设置"
          onClick={() => open("settings")}
        >
          <SlidersHorizontal />
        </button>
        <button
          className="icon"
          title={full ? "退出全屏" : "全屏查看"}
          onClick={expand}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div className="plot" ref={plot} {...common}>
        {view ? (
          <svg
            id="scatter"
            width={W}
            height={H}
            fontSize={f}
            fontFamily="Inter Variable, Arial, sans-serif"
            style={{
              cursor: focus ? "pointer" : region ? "grab" : "default",
              touchAction: region ? "none" : "auto",
            }}
            onPointerDown={startDrag}
            onPointerMove={move}
            onPointerCancel={() => (drag.current = null)}
            onClick={(e) => {
              if (!drag.current?.moved) hit(e, true);
              drag.current = null;
            }}
          >
            <defs>
              <clipPath id="grid">
                <rect
                  x={left - 1}
                  y={top - 1}
                  width={right - left + 2}
                  height={bottom - top + 2}
                />
              </clipPath>
              <linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#387dfa" stopOpacity=".085" />
                <stop offset="100%" stopColor="#387dfa" stopOpacity=".007" />
              </linearGradient>
            </defs>
            <g fill="var(--muted)">
              {view.xt.map((v) => (
                <g key={v} transform={"translate(" + view.X(v) + " 0)"}>
                  <line
                    y1={top}
                    y2={bottom}
                    stroke="var(--grid)"
                    strokeDasharray="3 4"
                  />
                  <text y={bottom + f * 1.8} textAnchor="middle">
                    {tick(s.x, v)}
                  </text>
                </g>
              ))}
              {view.yt.map((v) => (
                <g key={v} transform={"translate(0 " + view.Y(v) + ")"}>
                  <line
                    x1={left}
                    x2={right}
                    stroke="var(--grid)"
                    strokeDasharray="3 4"
                  />
                  <text x={left - f} dy=".34em" textAnchor="end">
                    {tick(s.y, v)}
                  </text>
                </g>
              ))}
              <path
                d={"M" + left + " " + top + "V" + bottom + "H" + right}
                stroke="var(--border)"
                fill="none"
              />
            </g>
            <g fill="var(--secondary)" fontWeight="500" fontSize={f * 1.07}>
              <text x={left} y={f * 1.18}>
                {title(s.y)} ↑
              </text>
              <text x={(right + left) / 2} y={H - f * 0.68} textAnchor="middle">
                {title(s.x)} →
              </text>
            </g>
            <g clipPath="url(#grid)">
              {s.line !== "隐藏" && edge.length > 1 && (
                <g opacity={s.opacity / 100}>
                  <polygon
                    points={
                      view.line +
                      " " +
                      view.X(edge.at(-1)[s.x]) +
                      "," +
                      bottom +
                      " " +
                      view.X(edge[0][s.x]) +
                      "," +
                      bottom
                    }
                    fill="url(#fill)"
                  />
                  <polyline
                    points={view.line}
                    fill="none"
                    stroke="var(--blue)"
                    strokeWidth={f * 0.18}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={
                      s.line === "虚线"
                        ? [f * 0.52, f * 0.47].join(" ")
                        : s.line === "点线"
                          ? [1, f * 0.5].join(" ")
                          : ""
                    }
                  />
                </g>
              )}
              {s.connections &&
                uniq(points.map((m) => m.model)).map((name) => {
                  const a = points
                    .filter((m) => m.model === name)
                    .sort((a, b) => a[s.x] - b[s.x]);
                  return (
                    <polyline
                      key={name}
                      points={a
                        .map((m) => view.X(m[s.x]) + "," + view.Y(m[s.y]))
                        .join(" ")}
                      fill="none"
                      stroke={colors[group(a[0])]}
                      strokeWidth="1.5"
                      opacity={s.opacity / 165}
                      strokeDasharray="3 3"
                    />
                  );
                })}
            </g>
            {view.coords.map((p) => {
              const on = view.ids.has(p.id),
                c = colors[group(p)];
              return (
                <g key={p.id} opacity={focus && p.id !== active ? 0.45 : 1}>
                  {on && (
                    <circle
                      cx={p.px}
                      cy={p.py}
                      r={f * 0.77}
                      fill={c}
                      opacity=".16"
                    />
                  )}
                  <circle
                    cx={p.px}
                    cy={p.py}
                    r={f * (on ? 0.49 : 0.405)}
                    fill={c}
                    data-brand={group(p)}
                    fillOpacity={on ? 1 : 0.83}
                    stroke="var(--surface)"
                    strokeWidth={1.35}
                  />
                </g>
              );
            })}
            {view.labels
              .filter((l) => l.leader)
              .map((l) => (
                <line
                  key={l.p.id}
                  stroke="var(--muted)"
                  strokeWidth="1"
                  opacity=".65"
                  x1={l.p.px}
                  y1={l.p.py}
                  x2={Math.max(l.x, Math.min(l.x + l.w, l.p.px))}
                  y2={l.y > l.p.py ? l.y : l.y + l.h}
                />
              ))}
            {view.labels.map((l) => (
              <g
                key={l.p.id}
                transform={"translate(" + l.x + " " + (l.y + l.h / 2) + ")"}
                opacity={focus && focus.id !== l.p.id ? 0.48 : 1}
              >
                {l.icon && (
                  <image
                    href={l.icon}
                    width={f * 1.3}
                    height={f * 1.3}
                    y={-f * 0.65}
                  />
                )}
                <text
                  x={l.iw}
                  dy=".34em"
                  fill="var(--ink)"
                  fontWeight="550"
                  stroke="var(--surface)"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                >
                  {l.name}
                  <tspan dx={5} fontWeight="450" fill="var(--muted)">
                    {l.tag}
                  </tspan>
                </text>
              </g>
            ))}
            {focus && (
              <g stroke={colors[highlight]}>
                <path
                  strokeDasharray="3 4"
                  fill="none"
                  d={
                    "M" + left + " " + focus.py + "H" + focus.px + "V" + bottom
                  }
                />
                <circle
                  cx={focus.px}
                  cy={focus.py}
                  r={f * 0.75}
                  fill="none"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>
        ) : (
          !points.length && (
            <div className="empty">
              没有可绘制的配置<button onClick={reset}>重置筛选和坐标轴</button>
            </div>
          )
        )}
        {view && (
          <div className="zoom">
            <button
              title="放大图表"
              disabled={region?.depth >= 5}
              onClick={() => mag(1.5)}
            >
              <ZoomIn />
            </button>
            <button
              title="缩小图表"
              disabled={!region}
              onClick={() => mag(1 / 1.5)}
            >
              <ZoomOut />
            </button>
            {region && (
              <button title="还原图表" onClick={() => setZoom(null)}>
                <RotateCcw />
              </button>
            )}
          </div>
        )}
        {focus && (
          <div
            className="tooltip"
            style={{
              left: Math.min(
                W - 225,
                Math.max(
                  5,
                  focus.px + 245 > W ? focus.px - 230 : focus.px + 16,
                ),
              ),
              top: Math.max(5, Math.min(H - 146, focus.py - 70)),
            }}
          >
            <strong>
              {focus.model} · {effort(focus)}
            </strong>
            {Object.keys(axes).map((k) => (
              <div key={k}>
                {axes[k]}
                <b>{fmt(k, focus[k])}</b>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="legend">
        {Object.entries(colors).map(([k, c]) => (
          <button
            key={k}
            aria-pressed={!s.hidden.includes(k)}
            className={s.hidden.includes(k) ? "off" : ""}
            onClick={() => set({ hidden: toggle(s.hidden, k) })}
          >
            <i style={{ background: c }} data-brand={k} />
            {k}
          </button>
        ))}
        <button
          aria-pressed={s.only}
          className={s.only ? "blue" : ""}
          title="只看前沿配置"
          onClick={() => set({ only: !s.only })}
        >
          <em
            style={{
              borderTopStyle:
                s.line === "实线"
                  ? "solid"
                  : s.line === "点线"
                    ? "dotted"
                    : "dashed",
            }}
          />
          帕累托前沿
        </button>
      </div>
    </section>
  );
}
