import React from "react";
import { createRoot } from "react-dom/client";
import { PricingPanel } from "./panels/PricingPanel";
import {
  AXIS_KEYS,
  AXIS_LABELS,
  TOKEN_METRICS,
  TOKEN_METRIC_LABELS,
  tokenValue,
} from "./pricing";
import { moneyIn } from "./core";

function Billing({
  close,
  changeAxis,
  update,
  status,
  refresh,
  active,
  ...props
}) {
  const { s, profile } = props;
  const amount = (n) =>
    Number.isFinite(n) ? moneyIn(n, profile.currency) : "—";
  return (
    <>
      <div className="d-hd">
        <div className="tg">
          <h3>计价与视图</h3>
          <button
            className="mini-text-btn"
            title="重新读取每日数据"
            onClick={refresh}
          >
            {status} ↻
          </button>
        </div>
        <button
          className="d-close"
          id="prClose"
          aria-label="关闭计价"
          onClick={close}
        >
          ×
        </button>
      </div>
      <section className="axis-grid">
        {["x", "y"].map((k) => (
          <label key={k}>
            {k === "x" ? "横轴" : "纵轴"}
            <select
              aria-label={k === "x" ? "横轴" : "纵轴"}
              value={s[k]}
              onChange={(e) => changeAxis(e.target.value, k)}
            >
              {AXIS_KEYS.map((v) => (
                <option value={v} key={v}>
                  {AXIS_LABELS[v]}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Token 口径
          <select
            aria-label="Token 口径"
            value={s.tokenMetric}
            onChange={(e) => update({ tokenMetric: e.target.value })}
          >
            {TOKEN_METRICS.map((v) => (
              <option key={v} value={v}>
                {TOKEN_METRIC_LABELS[v]}
              </option>
            ))}
          </select>
        </label>
        <label>
          费用刻度
          <select
            aria-label="费用刻度"
            value={s.log ? "log" : "linear"}
            onChange={(e) => update({ log: e.target.value === "log" })}
          >
            <option value="log">对数</option>
            <option value="linear">线性（含零）</option>
          </select>
        </label>
      </section>
      {active && (
        <details className="billing-detail">
          <summary>
            {active.model} · {active.effort} · 单任务明细
          </summary>
          <p>
            {active.priceInfo.tag} {amount(active.cost)}　API 原价{" "}
            {amount(active.apiCost)}　{active.priceInfo.planName}
          </p>
          {TOKEN_METRICS.map((v) => (
            <div key={v}>
              {TOKEN_METRIC_LABELS[v]}　
              {tokenValue(active, v)?.toLocaleString("zh-CN", {
                maximumFractionDigits: 1,
              }) ?? "—"}
            </div>
          ))}
          <p>总输出包含思考与回答。切换口径不会修改费用。</p>
        </details>
      )}
      <PricingPanel {...props} />
    </>
  );
}
let root;
export function mountBilling(node, props) {
  root ??= createRoot(node);
  root.render(<Billing {...props} />);
}
