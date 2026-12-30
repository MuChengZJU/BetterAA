import React, { useMemo, useState } from "react";
import {
  ExternalLink,
  Pin,
  Plus,
  Check,
  Crosshair,
  Layers,
  GitCompare,
  X,
  ChevronDown,
} from "lucide-react";
import { currencySymbol, effort, fmt, formatTokens, metaFor, moneyIn } from "../core";
import { colorFor } from "../brands";
import { effortStepAnalysis, generationPeers } from "../analytics";
import { Logo } from "../logos";

function signed(n, kind, currency = "USD") {
  if (n == null || !Number.isFinite(n)) return "—";
  if (kind === "score") return (n >= 0 ? "+" : "") + n.toFixed(2);
  if (kind === "cost") {
    const sym = currencySymbol(currency);
    return (n >= 0 ? "+" : "-") + sym + Math.abs(n).toFixed(Math.abs(n) >= 1 ? 2 : 3);
  }
  if (kind === "time") return (n >= 0 ? "+" : "-") + fmt("time", Math.abs(n));
  return String(n);
}

function tagClass(tag) {
  if (tag === "甜点位" || tag === "零成本增益") return "tag-good";
  if (tag === "分数倒退" || tag === "零增益" || tag === "边际递减") return "tag-warn";
  if (tag === "数据缺失") return "tag-muted";
  return "tag-info";
}

export function DetailPanel({
  model,
  allModels,
  data,
  s,
  setS,
  onSelect,
  onLocate,
  compareIds = [],
  onToggleCompare,
  onTogglePin,
  currency = "USD",
  pricing = "api",
}) {
  const [showCompare, setShowCompare] = useState(() => compareIds.length >= 2);
  const [showPeers, setShowPeers] = useState(true);
  const steps = useMemo(
    () => (model ? effortStepAnalysis(allModels, model.model, model.id, { currencySymbol: currencySymbol(currency), costUnit: `${currency}/任务` }) : []),
    [allModels, model?.model, model?.id, currency],
  );
  const peers = useMemo(
    () => (model ? generationPeers(allModels, model.model, model.effort) : []),
    [allModels, model?.model, model?.effort],
  );
  const compareItems = useMemo(
    () => compareIds.map((id) => allModels.find((m) => m.id === id)).filter(Boolean),
    [compareIds, allModels],
  );

  if (!model) {
    return <div className="empty-note box">点击画布上的散点或榜单行查看详情。也可先在榜单中选择任意配置。</div>;
  }

  const meta = metaFor(model);
  const isPinned = s.pinned.includes(model.id);
  const inCompare = compareIds.includes(model.id);
  const tokens = model.tokens || {};
  const edge = model.__edge;
  const pi = model.priceInfo || { tag: "API 原价", coverage: "api", asOf: null };

  const fields = [
    ["厂商 / Provider", model.provider],
    ["完整型号", model.model],
    ["思考档位", effort(model.effort)],
    ["原始名称", model.name],
    ["子系列 / 代际", `${meta.subFamily} · ${meta.generation || "—"}`],
    ["AA 智能指数", fmt("score", model.score)],
    [`当前费用（${currency} / 任务）`, model.cost === 0 ? `${moneyIn(0, currency)}（零值，非免费承诺）` : moneyIn(model.cost, currency)],
    ["AA 原始费用（USD / 任务）", moneyIn(model.usdCost ?? model.cost, "USD")],
    [`换算 API 费用（${currency}）`, moneyIn(model.apiCost ?? model.cost, currency)],
    ["计价标签", pi.tag + (pi.levelLabel ? ` · ${pi.levelLabel}` : "")],
    ["单任务耗时", fmt("time", model.time)],
    ["输入 Token / 任务", formatTokens(model.inputTokens)],
    ["输出 Token（总计）/ 任务", formatTokens(tokens.output)],
    ["思考 Token / 任务", formatTokens(tokens.reasoning)],
    ["回答 Token / 任务", formatTokens(tokens.answer)],
    ["输入单价（USD / 百万 Token）", Number.isFinite(model.inputPrice) ? `$${model.inputPrice}` : "—"],
    ["输出单价（USD / 百万 Token）", Number.isFinite(model.outputPrice) ? `$${model.outputPrice}` : "—"],
    ["整套评测总费用（USD）", moneyIn(model.evalCost, "USD")],
    ["指数版本", data?.version ? `v${data.version}` : "—"],
    ["明细来源", model.detailSource || "AA 榜单披露值"],
    ["配置 ID", model.id],
    ["型号 slug", model.slug || "—"],
  ];

  return (
    <div className="detail-content">
      <div className="model-hero">
        <div className="hero-logo" style={{ borderColor: colorFor(model) }}>
          <Logo model={model} size={40} />
        </div>
        <div className="hero-copy">
          <div className="hero-title-row">
            <h3>{model.model}</h3>
          </div>
          <p>{model.provider} · {meta.subFamily} · {effort(model.effort)}</p>
          <div className="badge-line">
            <span className="mini-badge">AA v{data?.version || "—"}</span>
            {model.open && <span className="mini-badge open-badge">开放权重</span>}
            {model.effort === "reasoning" && <span className="mini-badge reason-badge">推理 · 档位未知</span>}
          </div>
        </div>
      </div>

      <div className="hero-actions">
        <button className="btn secondary small-btn" onClick={() => onLocate(model.id)}><Crosshair size={14} /> 定位</button>
        <button className={"btn secondary small-btn" + (isPinned ? " toggled" : "")} onClick={() => onTogglePin(model.id)}>
          <Pin size={14} /> {isPinned ? "已固定" : "固定参考"}
        </button>
        <button className={"btn secondary small-btn" + (inCompare ? " toggled" : "")} onClick={() => onToggleCompare(model.id)}>
          {inCompare ? <Check size={14} /> : <Plus size={14} />} {inCompare ? "已加入对比" : "加入对比"}
        </button>
        <a className="btn ghost small-btn" href={`https://artificialanalysis.ai/models/${model.slug}`} target="_blank" rel="noreferrer">
          AA 原页 <ExternalLink size={13} />
        </a>
      </div>

      {s.pinned.includes(model.id) && (
        <div className="info-banner soft pin-note">已作为固定参考点：提升可见性，但不会进入帕累托前沿计算。若超出当前筛选，会在图上单独标注为参考点。</div>
      )}

      <div className="metric-trio">
        <div className="metric-box"><small>智能指数</small><b>{fmt("score", model.score)}</b></div>
        <div className="metric-box"><small>当前费用 ({currency})</small><b>{moneyIn(model.cost, currency)}</b></div>
        <div className="metric-box"><small>耗时 / 任务</small><b>{model.time == null ? "—" : model.time < 60 ? Math.round(model.time) + "s" : (model.time / 60).toFixed(1) + "m"}</b></div>
      </div>

      <div className="panel-section pricing-breakdown">
        <div className="section-head"><b>计价明细</b><span className={"price-tag-pill " + (pi.coverage === "plan" ? "plan" : pi.coverage === "fallback" ? "fallback" : "api")}>{pi.tag}</span></div>
        <div className="price-three-grid">
          <div><small>AA 原始 USD</small><b>{moneyIn(model.usdCost ?? model.cost, "USD")}</b></div>
          <div><small>换算 API 价 ({currency})</small><b>{moneyIn(model.apiCost ?? model.cost, currency)}</b></div>
          <div><small>当前费用 ({currency})</small><b className="current-fee">{moneyIn(model.cost, currency)}</b></div>
        </div>
        <div className="price-rule-meta">
          {pi.levelLabel && <span>规则：{pi.levelLabel}</span>}
          {pi.planName && <span>套餐：{pi.planName}</span>}
          <span>来源：{pi.source ? pi.source : pricing === "api" ? "AA 榜单原始单任务美元费用" : pi.coverage === "fallback" ? "未命中套餐规则，按换算 API 价回退" : "套餐内规则"}</span>
          <span>估值日期：{pi.asOf || "日期未知"}</span>
        </div>
      </div>

      {compareItems.length > 0 && (
        <div className="panel-section compare-box">
          <div className="section-head">
            <b><GitCompare size={15} /> 并排对比（{compareItems.length}）</b>
            <div className="head-btns">
              <button className="mini-text-btn" onClick={() => setShowCompare(!showCompare)}>{showCompare ? "收起" : "展开"}</button>
            </div>
          </div>
          {showCompare ? (
            <CompareTable items={compareItems} models={allModels} onSelect={onSelect} onToggleCompare={onToggleCompare} currency={currency} />
          ) : (
            <div className="compare-chips">
              {compareItems.map((m) => (
                <span key={m.id} className="compare-chip">
                  <button onClick={() => onSelect(m.id)}>{m.model} · {effort(m.effort)}</button>
                  <button onClick={() => onToggleCompare(m.id)} aria-label="移出对比"><X size={12} /></button>
                </span>
              ))}
            </div>
          )}
          {compareItems.length >= 1 && (
            <button className="btn primary full small-btn top-gap" onClick={() => setShowCompare(true)}>
              {showCompare ? "对比表已展开" : `展开 ${compareItems.length} 项并排对比`}
            </button>
          )}
        </div>
      )}

      <div className="panel-section">
        <div className="section-head">
          <b><Layers size={15} /> 同型号全档位比较</b>
          <span>共 {steps.length} 档</span>
        </div>
        <p className="muted-text">增量相对上一相邻档位计算；成本为零增益或分数倒退会直接标出。点行切换选中档位。</p>
        <div className="table-scroll">
          <table className="data-table tier-table">
            <thead>
              <tr><th>档位</th><th>指数 Δ</th><th>费用 Δ</th><th>耗时 Δ</th><th>结论</th></tr>
            </thead>
            <tbody>
              {steps.map((r) => (
                <React.Fragment key={r.m.id}>
                  <tr
                    className={r.selected ? "selected-row" : ""}
                    onClick={() => { onSelect(r.m.id); onLocate(r.m.id); }}
                  >
                    <td>
                      <b>{effort(r.m.effort)}</b>
                      <small className="block-muted">{moneyIn(r.m.cost, currency)} · {fmt("score", r.m.score)}分</small>
                    </td>
                    <td className={numTone(r.dScore, true)}>{r.dScore == null ? "—" : signed(r.dScore, "score", currency)}</td>
                    <td>
                      {r.dCost == null ? "—" : signed(r.dCost, "cost", currency)}
                      {r.costRatio != null && <small className="block-muted">{r.costRatio.toFixed(2)}×</small>}
                    </td>
                    <td className={numTone(r.dTime, false)}>{r.dTime == null ? "—" : signed(r.dTime, "time")}</td>
                    <td><span className={"tag-badge " + tagClass(r.tag)}>{r.tag}</span></td>
                  </tr>
                  {(r.tag === "分数倒退" || r.tag === "零增益" || r.tag === "零成本增益" || r.tag === "数据缺失" || r.tag === "边际递减") && (
                    <tr className="reason-subrow" onClick={() => { onSelect(r.m.id); }}>
                      <td colSpan={5}>{r.note}</td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {peers.length > 1 && (
        <div className="panel-section">
          <div className="section-head">
            <b>同子系列同档位代际</b>
            <button className="mini-text-btn" onClick={() => setShowPeers(!showPeers)}>{showPeers ? "收起" : "展开"} <ChevronDown size={12} /></button>
          </div>
          {showPeers && (
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>型号版本</th><th>指数</th><th>费用</th><th>耗时</th></tr></thead>
                <tbody>
                  {peers.map((p) => (
                    <tr key={p.id} className={p.id === model.id ? "selected-row" : ""} onClick={() => { onSelect(p.id); onLocate(p.id); }}>
                      <td><b>{p.model}</b></td>
                      <td>{fmt("score", p.score)}</td>
                      <td>{moneyIn(p.cost, currency)}</td>
                      <td>{fmt("time", p.time)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="panel-section">
        <div className="section-head"><b>完整指标与来源字段</b></div>
        <div className="kv-grid">
          {fields.map(([k, v]) => (
            <div className="kv-item" key={k}>
              <small>{k}</small>
              <span className={k === "配置 ID" ? "mono wrap-anywhere" : ""}>{v ?? "—"}</span>
            </div>
          ))}
        </div>
        {data?.index && (
          <a className="source-link" href={data.index} target="_blank" rel="noreferrer">
            查看 Artificial Analysis 评测说明 <ExternalLink size={12} />
          </a>
        )}
      </div>
    </div>
  );
}

function numTone(n, higherBetter) {
  if (n == null || n === 0) return "";
  return (higherBetter ? n > 0 : n < 0) ? "pos-num" : "neg-num";
}

function CompareTable({ items, models, onSelect, onToggleCompare, currency = "USD" }) {
  const base = items[0];
  const costLabel = `当前费用 ${currency}`;
  const rows = [
    ["厂商", (m) => m.provider],
    ["思考档位", (m) => effort(m.effort)],
    ["智能指数", (m) => fmt("score", m.score), (m) => (m.score - base.score).toFixed(2)],
    [costLabel, (m) => moneyIn(m.cost, currency), (m) => signed(m.cost - base.cost, "cost", currency)],
    ["AA 原始 USD", (m) => moneyIn(m.usdCost ?? m.cost, "USD")],
    ["计价标签", (m) => m.priceInfo?.tag || "API 原价"],
    ["耗时", (m) => fmt("time", m.time), (m) => signed(m.time - base.time, "time")],
    ["输入 Token", (m) => formatTokens(m.inputTokens)],
    ["输出 Token", (m) => formatTokens(m.tokens?.output)],
    ["思考 Token", (m) => formatTokens(m.tokens?.reasoning)],
    ["回答 Token", (m) => formatTokens(m.tokens?.answer)],
    ["开放权重", (m) => (m.open ? "是" : "否")],
  ];
  return (
    <div className="table-scroll">
      <table className="data-table compare-table">
        <thead>
          <tr>
            <th>指标</th>
            {items.map((m) => (
              <th key={m.id}>
                <button className="th-model" onClick={() => onSelect(m.id)}>{m.model}</button>
                <button className="icon-btn tiny" onClick={() => onToggleCompare(m.id)} aria-label="移出"><X size={11} /></button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, fn, deltaFn]) => (
            <tr key={label}>
              <td>{label}</td>
              {items.map((m) => (
                <td key={m.id}>
                  <span>{fn(m)}</span>
                  {deltaFn && m.id !== base.id && Number.isFinite(m[label === "智能指数" ? "score" : label === costLabel ? "cost" : label === "耗时" ? "time" : ""] ) && (
                    <small className="block-muted">较基准 {deltaFn(m)}</small>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
