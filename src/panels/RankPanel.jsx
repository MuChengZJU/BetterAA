import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpDown, Crosshair, Info, Pin, Plus, Check, Search, X } from "lucide-react";
import { effort, moneyIn, fmt, isCostAxis, metricOf, currencySymbol } from "../core";
import { Logo } from "../logos";

export function excludeReason(m, s, pointsIds) {
  if (pointsIds?.has(m.id)) return "";
  const vals = [s.x, s.y].map((k) => metricOf(m, k, s));
  if (vals.some((v) => v == null || !Number.isFinite(v))) {
    if (!Number.isFinite(m.cost) && !Number.isFinite(m.time)) return "缺费用与耗时";
    if (!Number.isFinite(m.cost)) return "缺费用数据";
    if (!Number.isFinite(m.time)) return "缺耗时数据";
    return "缺坐标轴数值";
  }
  if (s.log && ((isCostAxis(s.x) && vals[0] <= 0) || (isCostAxis(s.y) && vals[1] <= 0)))
    return "零费用不入对数轴";
  if (s.only) return "非前沿配置";
  return "未入图";
}

const SORT_OPTIONS = [
  ["score", "智能", "智能指数"],
  ["cost", "当前费", "当前费用"],
  ["apiCost", "API价", "API 原价费用"],
  ["time", "耗时", "耗时"],
  ["tokens", "Token", "Token 消耗"],
];

export function RankPanel({ s, setS, analysis, selectedId, onSelect, onLocate, onOpenDetail, compareIds = [], onToggleCompare, onTogglePin, currency = "USD", pricing = "api" }) {
  const [limit, setLimit] = useState(160);
  const listRef = useRef(null);
  const pointsIds = useMemo(() => new Set(analysis.points.map((m) => m.id)), [analysis.points]);
  const frontierIds = useMemo(() => analysis.edgeIds, [analysis.edgeIds]);

  useEffect(() => {
    if (!selectedId || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-rank-id="${CSS.escape(selectedId)}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  const shown = analysis.ranked.slice(0, limit);
  const primarySortVal = (m) => {
    if (s.sort === "score") return fmt("score", m.score);
    if (isCostAxis(s.sort)) return moneyIn(metricOf(m, s.sort, s), currency);
    if (s.sort === "tokens") return fmt("tokens", metricOf(m, "tokens", s)).replace(" Token", "");
    return fmt("time", m.time).replace(" 分钟", "m").replace(" 秒", "s");
  };
  return (
    <div className="rank-content">
      <div className="rank-toolbar">
        <div className="sort-pills segmented five">
          {SORT_OPTIONS.map(([k, short, full]) => (
            <button key={k} title={`按${full}排序`} className={s.sort === k ? "active" : ""} onClick={() => setS({ sort: k })}>
              {short}
            </button>
          ))}
        </div>
        <span className="sort-dir">{s.sort === "score" ? "由高到低" : "由低到高"}{pricing !== "api" && s.sort === "cost" ? ` · 含套餐` : ""}</span>
      </div>
      <div className="rank-summary">
        <span>共 <b>{analysis.ranked.length}</b> 条</span>
        <span>入图 {analysis.points.length}</span>
        <span>前沿 {analysis.edge.length}</span>
        {analysis.excluded > 0 && <span className="warn-text" title="匹配筛选但缺少当前坐标数值，无法绘制">{analysis.excluded} 条未入图</span>}
      </div>
      <div className="rank-list" ref={listRef}>
        {shown.map((m, i) => {
          const reason = excludeReason(m, s, pointsIds);
          const isSel = m.id === selectedId;
          const isPinned = s.pinned.includes(m.id);
          const inCompare = compareIds.includes(m.id);
          return (
            <div
              key={m.id}
              data-rank-id={m.id}
              className={"rank-row" + (isSel ? " selected" : "") + (!reason ? "" : " off-chart")}
              onClick={() => { onSelect(m.id); onLocate(m.id); }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(m.id); onLocate(m.id); } }}
            >
              <span className="rank-no">{i + 1}</span>
              <Logo model={m} size={26} />
              <div className="rank-main">
                <div className="rank-name ellipsis">{m.model}</div>
                <div className="rank-sub">
                  <span className="effort-dot" style={{ background: `var(--fam, #64748b)` }} />
                  <span className="no-shrink">{effort(m.effort)}</span>
                  {frontierIds.has(m.id) && <em className="mini-badge frontier-badge">前沿</em>}
                  {m.open && <em className="mini-badge open-badge">开放</em>}
                  {reason && <em className="mini-badge reason-badge" title={reason}>{reason}</em>}
                  {pricing !== "api" && m.priceInfo?.coverage === "plan" && <em className="mini-badge plan-badge" title={m.priceInfo.tag}>套餐</em>}
                  <span className="family-tail ellipsis" title={m.family}>· {m.family}</span>
                </div>
              </div>
              <div className="rank-nums">
                <b>{primarySortVal(m)}</b>
                {s.sort !== "score" && <small>{fmt("score", m.score)} 分</small>}
                <small title={m.priceInfo ? `${m.priceInfo.tag}（${currencySymbol(currency)}）` : undefined}>
                  {moneyIn(m.cost, currency)}
                </small>
              </div>
              <div className="rank-actions" onClick={(e) => e.stopPropagation()}>
                <button className={"icon-btn small" + (isPinned ? " active" : "")} title={isPinned ? "取消固定参考点" : "固定为参考点（不参与前沿）"} aria-label="固定参考点" onClick={() => onTogglePin(m.id)}>
                  <Pin size={13} />
                </button>
                <button className={"icon-btn small" + (inCompare ? " active" : "")} title={inCompare ? "移出对比" : "加入并排对比"} aria-label="加入对比" onClick={() => onToggleCompare(m.id)}>
                  {inCompare ? <Check size={13} /> : <Plus size={13} />}
                </button>
                <button className="icon-btn small" title="查看完整详情" aria-label="查看详情" onClick={() => onOpenDetail(m.id)}>
                  <Info size={14} />
                </button>
              </div>
            </div>
          );
        })}
        {!shown.length && <div className="empty-note box">没有匹配的榜单记录</div>}
        {analysis.ranked.length > limit && (
          <button className="btn ghost full" onClick={() => setLimit((n) => n + 200)}>
            加载更多（剩余 {analysis.ranked.length - limit} 条）
          </button>
        )}
      </div>
      <p className="rank-footnote"><ArrowUpDown size={12} /> 点行定位散点；点信息按钮打开详情与档位比较。未入图配置仍保留在榜单中。</p>
    </div>
  );
}
