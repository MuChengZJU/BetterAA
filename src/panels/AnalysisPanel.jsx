import React, { useMemo, useRef, useState } from "react";
import { Crosshair, Sparkles, History, Upload, Save, Trash2, Award, Coins, Timer, Scale } from "lucide-react";
import { currencySymbol, effort, fmt, moneyIn } from "../core";
import { computeSnapshotDiff, effortStepAnalysis, routingRecommendations } from "../analytics";
import { formatFullTime, formatSnapshotTime } from "../useDataLoader";
import { Logo } from "../logos";

export function AnalysisPanel({
  models,
  data,
  s,
  setS,
  selectedId,
  onSelect,
  onLocate,
  snapshots = [],
  onSaveSnapshot,
  onImportSnapshot,
  onDeleteSnapshot,
  currency = "USD",
}) {
  const [tab, setTab] = useState("route");
  const [targetScore, setTargetScore] = useState(s.minScore !== "" ? String(s.minScore) : "50");
  const [baseSnapId, setBaseSnapId] = useState(snapshots[0]?.id || "");
  const [snapMsg, setSnapMsg] = useState("");
  const fileRef = useRef(null);

  const recs = useMemo(() => routingRecommendations(models, s, targetScore), [models, s, targetScore]);
  const selectedModel = useMemo(
    () => models.find((m) => m.id === selectedId) || recs.highest || models[0],
    [models, selectedId, recs.highest],
  );
  const selectedEffortSteps = useMemo(
    () => (selectedModel ? effortStepAnalysis(models, selectedModel.model, selectedModel.id, { currencySymbol: currencySymbol(currency), costUnit: `${currency}/任务` }) : []),
    [models, selectedModel, currency],
  );

  const baseSnap = snapshots.find((x) => x.id === baseSnapId) || snapshots.find((x) => x.updated !== data?.updated) || null;
  const diff = useMemo(() => computeSnapshotDiff(data, baseSnap?.snapshot || null), [data, baseSnap]);

  const renderRecCard = (icon, title, m, sub, extra) => (
    <div className="rec-card" key={title}>
      <div className="rec-card-head">{icon}<span>{title}</span></div>
      {m ? (
        <>
          <div className="rec-model">
            <Logo model={m} size={28} />
            <div>
              <b>{m.model}</b>
              <small>{effort(m.effort)}</small>
            </div>
          </div>
          <div className="rec-nums">
            <span><b>{fmt("score", m.score)}</b> 分</span>
            <span>{moneyIn(m.cost, currency)}</span>
            <span>{m.time != null ? (m.time >= 60 ? (m.time / 60).toFixed(1) + " 分钟" : Math.round(m.time) + " 秒") : "—"}</span>
          </div>
          <p className="rec-sub">{sub}</p>
          <div className="btn-row compact-gap">
            <button className="btn secondary small-btn grow" onClick={() => { onSelect(m.id); onLocate(m.id); }}><Crosshair size={13} /> 定位散点</button>
            {extra}
          </div>
        </>
      ) : (
        <p className="muted-text">当前约束内无满足条件的配置</p>
      )}
    </div>
  );

  return (
    <div className="analysis-content">
      <div className="segmented two">
        <button className={tab === "route" ? "active" : ""} onClick={() => setTab("route")}><Sparkles size={14} /> 选型与档位分析</button>
        <button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}><History size={14} /> 本地快照对比</button>
      </div>
      <div className="info-banner soft compact-info">确定性统计分析 · 不调用外部模型 · 本地即时计算</div>

      {tab === "route" && (
        <>
          <div className="target-row">
            <label>
              <span>目标最低智能指数</span>
              <input type="number" min="0" step="1" value={targetScore} onChange={(e) => setTargetScore(e.target.value)} />
            </label>
            <button
              className="btn secondary"
              disabled={targetScore === ""}
              onClick={() => setS({ minScore: Number(targetScore) })}
            >
              应用为目标分数线
            </button>
          </div>

          <div className="rec-grid">
            {renderRecCard(<Award size={15} />, "当前约束内最高分", recs.highest, `满足全部筛选的 ${recs.matchedCount} 条中得分最高`)}
            {renderRecCard(<Coins size={15} />, `≥ ${recs.target || 0} 分最低费用`, recs.cheapest, "在达到目标分数线的候选中费用最低")}
            {renderRecCard(<Timer size={15} />, `≥ ${recs.target || 0} 分最短耗时`, recs.fastest, "在达到目标分数线的候选中耗时最短")}
            {renderRecCard(<Scale size={15} />, "高性价比前沿参考", recs.bestValue, `接近最高分（≥90%）且每 ${currency} 得分效率突出`)}
          </div>

          {selectedModel && (
            <div className="panel-section">
              <div className="section-head"><b>当前焦点型号档位解读</b><span>{selectedModel.model}</span></div>
              <div className="insight-list">
                {selectedEffortSteps.map((r) => (
                  <button
                    key={r.m.id}
                    className={"insight-row" + (r.m.id === selectedModel.id ? " active" : "")}
                    onClick={() => { onSelect(r.m.id); onLocate(r.m.id); }}
                  >
                    <div className="insight-left">
                      <b>{effort(r.m.effort)}</b>
                      <small>{moneyIn(r.m.cost, currency)} · {r.m.time != null ? Math.round(r.m.time) + "s" : "—"}</small>
                    </div>
                    <div className="insight-right">
                      <span className="insight-score">{fmt("score", r.m.score)} 分 {r.dScore != null && `(${r.dScore >= 0 ? "+" : ""}${r.dScore.toFixed(1)})`}</span>
                      <small>{r.note}</small>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {tab === "history" && (
        <div className="panel-section">
          <div className="info-banner soft">
            线上仅提供最新快照（{formatSnapshotTime(data?.updated)}）。本地对比仅使用本机浏览器自动留存或你导入的真实快照，不请求任何历史接口。
          </div>
          <div className="btn-row wrap top-gap">
            <button className="btn secondary small-btn" onClick={() => { onSaveSnapshot(); setSnapMsg("已保存当前真实快照到本机"); }}><Save size={14} /> 保存当前快照</button>
            <button className="btn ghost small-btn" onClick={() => fileRef.current?.click()}><Upload size={14} /> 导入快照 JSON</button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  const obj = JSON.parse(await f.text());
                  onImportSnapshot(obj);
                  setSnapMsg("快照导入成功");
                } catch (err) {
                  setSnapMsg("导入失败：" + err.message);
                }
              }}
            />
          </div>
          {snapMsg && <div className="info-banner soft compact-info">{snapMsg}</div>}

          {snapshots.length === 0 ? (
            <div className="empty-note box">本机暂无其他历史样本，数据不足。未来每日快照更新时会自动在本机保留最近快照供次日对比。</div>
          ) : (
            <>
              <label className="field-row top-gap">
                <span>对比基准快照</span>
                <select value={baseSnap?.id || ""} onChange={(e) => setBaseSnapId(e.target.value)}>
                  {snapshots.map((sn) => (
                    <option key={sn.id} value={sn.id}>
                      {formatFullTime(sn.updated)}（指数 v{sn.version || "?"}，{sn.modelsCount || sn.snapshot?.models?.length || "?"} 条）
                    </option>
                  ))}
                </select>
              </label>
              {baseSnap && (
                <button className="mini-text-btn danger-text" onClick={() => onDeleteSnapshot(baseSnap.id)}><Trash2 size={12} /> 删除此本地快照</button>
              )}
              {diff && (
                <div className="diff-summary">
                  {diff.versionMismatch && (
                    <div className="info-banner warn">
                      指数版本不一致：{diff.previousVersion} → {diff.currentVersion}。评测口径可能调整，数值不可直接比较。
                    </div>
                  )}
                  <div className="filter-stat-grid three-col">
                    <div><small>新增配置</small><b className="pos-num">+{diff.added.length}</b></div>
                    <div><small>消失配置</small><b>{diff.removed.length}</b></div>
                    <div><small>指标变化</small><b>{diff.changed.length}</b></div>
                  </div>
                  <div className="diff-times">
                    <span>基准：{formatFullTime(diff.previousUpdated)}</span>
                    <span>当前：{formatFullTime(diff.currentUpdated)}</span>
                  </div>
                  <div className="diff-list">
                    {diff.added.slice(0, 20).map((m) => (
                      <div className="diff-row" key={"a" + m.id}><span className="tag-badge tag-good">新增</span><span className="grow ellipsis">{m.name}</span><small>{fmt("score", m.score)} 分</small></div>
                    ))}
                    {diff.removed.slice(0, 20).map((m) => (
                      <div className="diff-row" key={"r" + m.id}><span className="tag-badge tag-warn">消失</span><span className="grow ellipsis">{m.name}</span></div>
                    ))}
                    {diff.changed.slice(0, 40).map(({ m, prev, ds, dc, dt, effortChanged }) => (
                      <div className="diff-row col" key={"c" + m.id}>
                        <div className="row-between">
                          <b className="ellipsis">{m.name}</b>
                          <span className="mono">{ds != null && ds !== 0 ? `${ds > 0 ? "+" : ""}${ds.toFixed(2)}分 ` : ""}{dc != null && dc !== 0 ? `${dc > 0 ? "+" : "-"}$${Math.abs(dc).toFixed(3)} ` : ""}{dt != null && dt !== 0 ? `${dt > 0 ? "+" : ""}${Math.round(dt)}s` : ""}</span>
                        </div>
                        {effortChanged && <small>思考档位标签变化：{prev.effort} → {m.effort}</small>}
                      </div>
                    ))}
                    {!diff.added.length && !diff.removed.length && !diff.changed.length && (
                      <div className="empty-note">两份快照之间没有指标或配置变化。</div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
