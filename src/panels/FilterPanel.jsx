import React, { useMemo, useRef, useState, useEffect } from "react";
import {
  ChevronDown,
  ChevronRight,
  Search,
  RotateCcw,
  Layers,
  SlidersHorizontal,
  Pin,
  Check,
  Minus,
  X,
} from "lucide-react";
import { axes, currencySymbol, efforts, metaFor, toggle, uniq } from "../core";
import { EFFORT_ORDER, EFFORT_LABELS } from "../taxonomy";
import { Logo } from "../logos";
import { SwitchRow } from "../FloatingPanel";

export function TriCheckbox({ checked, indeterminate, onChange, label }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate;
  }, [indeterminate]);
  return (
    <label className="tri-check" onClick={(e) => e.stopPropagation()}>
      <input ref={ref} type="checkbox" checked={checked} onChange={onChange} aria-label={label} />
      <span className="check-box">{indeterminate ? <Minus size={12} /> : checked ? <Check size={12} /> : null}</span>
    </label>
  );
}

export function FilterPanel({ s, setS, models, analysis, resetFilters, clearLevelFilters, currency = "USD" }) {
  const [tab, setTab] = useState("tree");
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState(() => new Set(["OpenAI", "Anthropic", "Google"]));

  const metaRows = useMemo(
    () => models.map((m) => ({ m, meta: metaFor(m) })),
    [models],
  );
  const allProviders = useMemo(() => uniq(models.map((m) => m.provider)), [models]);
  const allModels = useMemo(() => uniq(models.map((m) => m.model)), [models]);

  const providerGroups = useMemo(() => {
    const map = new Map();
    for (const { m, meta } of metaRows) {
      if (q && ![m.provider, m.family, m.model, meta.subFamily, m.name].join(" ").toLowerCase().includes(q.toLowerCase())) continue;
      if (!map.has(m.provider)) map.set(m.provider, { provider: m.provider, rows: [], families: new Map() });
      const pg = map.get(m.provider);
      pg.rows.push(m);
      if (!pg.families.has(m.family)) pg.families.set(m.family, { family: m.family, subs: new Map(), models: new Map() });
      const fg = pg.families.get(m.family);
      if (!fg.subs.has(meta.subFamily)) fg.subs.set(meta.subFamily, { key: meta.subKey, name: meta.subFamily, models: [] });
      fg.subs.get(meta.subFamily).models.push(m);
      fg.models.set(m.model, m);
    }
    return [...map.values()].sort((a, b) => b.rows.length - a.rows.length);
  }, [metaRows, q]);

  const effectiveModels = useMemo(() => {
    const scoped = models.filter(
      (m) =>
        (!s.providers.length || s.providers.includes(m.provider)) &&
        (!s.families.length || s.families.includes(m.family)) &&
        (!s.subFamilies.length || s.subFamilies.includes(metaFor(m).subKey)),
    );
    return uniq(scoped.map((m) => m.model));
  }, [models, s.providers, s.families, s.subFamilies]);

  const toggleDimension = (field, value, allValues) => {
    const cur = s[field] || [];
    if (!cur.length) {
      setS({ [field]: allValues && allValues.length === 1 ? [value] : [value] });
      return;
    }
    const next = toggle(cur, value);
    setS({ [field]: next.length === allValues?.length ? [] : next });
  };

  const toggleModel = (name) => {
    const base = s.models.length ? s.models : effectiveModels;
    let next = toggle(base, name);
    const unrestrictedParents = !s.providers.length && !s.families.length && !s.subFamilies.length;
    if (unrestrictedParents && next.length === allModels.length) next = [];
    setS({ models: next });
  };

  const activeModelEffortMap = s.modelEfforts || {};
  const targetCustomModels = s.models.length
    ? s.models
    : uniq(analysis.matched.map((m) => m.model)).slice(0, 12);

  const chips = buildFilterChips(s, models, currency);
  const presentEfforts = EFFORT_ORDER.filter((e) => models.some((m) => m.effort === e)).concat(
    uniq(models.map((m) => m.effort)).filter((e) => !EFFORT_ORDER.includes(e)),
  );

  return (
    <div className="filter-content">
      <div className="segmented three filter-tabs" role="tablist">
        <button className={tab === "tree" ? "active" : ""} onClick={() => setTab("tree")}><Layers size={14} /> 分层选择</button>
        <button className={tab === "custom" ? "active" : ""} onClick={() => setTab("custom")}><SlidersHorizontal size={14} /> 分型号线档位</button>
        <button className={tab === "active" ? "active" : ""} onClick={() => setTab("active")}>已生效 {chips.length > 0 && <i>{chips.length}</i>}</button>
      </div>

      {tab !== "active" && (
        <>
          <div className="limit-grid">
            <label>
              <span>当前费用 ≤ ({currency})</span>
              <input aria-label={`费用上限 ${currency}`} type="number" min="0" step="0.1" placeholder="不限" value={s.maxCost} onChange={(e) => setS({ maxCost: e.target.value })} />
            </label>
            <label>
              <span>耗时 ≤ (分钟)</span>
              <input aria-label="耗时上限 分钟" type="number" min="0" step="0.5" placeholder="不限" value={s.maxTime} onChange={(e) => setS({ maxTime: e.target.value })} />
            </label>
            <label>
              <span>指数 ≥</span>
              <input aria-label="最低智能指数" type="number" min="0" step="1" placeholder="不限" value={s.minScore} onChange={(e) => setS({ minScore: e.target.value })} />
            </label>
          </div>
          <div className="quick-chip-row">
            <button type="button" role="switch" aria-checked={s.open} aria-label="开放权重" className={"quick-toggle-chip" + (s.open ? " active" : "")} onClick={() => setS({ open: !s.open })}>开放权重</button>
            <button type="button" role="switch" aria-checked={s.latestOnly} aria-label="仅最新代际" className={"quick-toggle-chip" + (s.latestOnly ? " active" : "")} onClick={() => setS({ latestOnly: !s.latestOnly })}>仅最新代际</button>
            <button type="button" role="switch" aria-checked={s.only} aria-label="仅显示前沿" className={"quick-toggle-chip" + (s.only ? " active" : "")} onClick={() => setS({ only: !s.only })}>仅显示前沿</button>
          </div>
        </>
      )}

      {tab === "tree" && (
        <>
          <div className="filter-search">
            <Search size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索厂商、子系列或型号…" aria-label="筛选树搜索" />
            {q && <button onClick={() => setQ("")} aria-label="清空筛选树搜索"><X size={14} /></button>}
          </div>
          <div className="bulk-row">
            <button onClick={() => setS({ models: effectiveModels.length === allModels.length ? [] : effectiveModels })}>全选当前型号</button>
            <button onClick={() => {
              const inv = effectiveModels.filter((n) => !s.models.includes(n));
              setS({ models: inv.length === allModels.length ? [] : inv });
            }}>反选</button>
            <button onClick={() => setExpanded(new Set())}>收起</button>
            <button onClick={() => setExpanded(new Set(allProviders))}>展开</button>
          </div>

          <div className="tree-root">
            {providerGroups.map((pg) => {
              const open = expanded.has(pg.provider) || !!q;
              const provChecked = s.providers.includes(pg.provider);
              const descSelected = s.models.filter((n) => pg.rows.some((m) => m.model === n)).length + s.families.filter((f) => pg.rows.some((m) => m.family === f)).length;
              return (
                <div className="tree-provider" key={pg.provider}>
                  <div className="tree-prov-head">
                    <TriCheckbox
                      checked={provChecked}
                      indeterminate={!provChecked && (descSelected > 0 || s.subFamilies.some((k) => pg.rows.some((m) => metaFor(m).subKey === k)))}
                      onChange={() => toggleDimension("providers", pg.provider, allProviders)}
                      label={`选择厂商 ${pg.provider}`}
                    />
                    <button className="tree-prov-toggle" onClick={() => setExpanded((prev) => { const n = new Set(prev); if (n.has(pg.provider)) n.delete(pg.provider); else n.add(pg.provider); return n; })}>
                      {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      <Logo provider={pg.provider} family={pg.rows[0].family} size={21} />
                      <b>{pg.provider}</b>
                      <span className="count-pill">{pg.rows.length}</span>
                    </button>
                    <button className="mini-text-btn" onClick={() => toggleDimension("providers", pg.provider, allProviders)}>{provChecked ? "取消" : "只看"}</button>
                  </div>
                  {open && (
                    <div className="tree-provider-body">
                      {[...pg.families.values()].map((fg) => (
                        <div className="tree-family-block" key={fg.family}>
                          <div className="family-line">
                            <button className={"family-pill" + (s.families.includes(fg.family) ? " active" : "")} onClick={() => toggleDimension("families", fg.family)}>
                              <Logo family={fg.family} provider={pg.provider} size={18} />
                              {fg.family} 系列
                            </button>
                            <span className="sub-label">子系列：</span>
                          </div>
                          <div className="sub-chips">
                            {[...fg.subs.values()].map((sg) => {
                              const sel = s.subFamilies.includes(sg.key);
                              const modelNames = uniq(sg.models.map((m) => m.model));
                              return (
                                <button
                                  key={sg.key}
                                  className={"sub-chip" + (sel ? " active" : "")}
                                  onClick={() => toggleDimension("subFamilies", sg.key)}
                                  title={`筛选子系列 ${sg.name}（${modelNames.length} 个型号）`}
                                >
                                  {sg.name}<small>{modelNames.length}</small>
                                </button>
                              );
                            })}
                          </div>
                          {(selSubFamily(fg.subs, s.subFamilies) || s.families.includes(fg.family) || q) && (
                            <div className="model-check-list">
                              {[...fg.models.keys()].map((name) => {
                                const first = fg.models.get(name);
                                const checked = s.models.includes(name) || (!s.models.length && effectiveModels.includes(name));
                                return (
                                  <label className={"model-check-row" + (checked ? " checked" : "")} key={name}>
                                    <input type="checkbox" checked={checked} onChange={() => toggleModel(name)} aria-label={name} />
                                    <span className="grow ellipsis">{name}</span>
                                    <span className="muted-xs">{metaFor(first).generation}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {!providerGroups.length && <div className="empty-note">没有匹配的层级项</div>}
          </div>

          <div className="section-block compact-top">
            <div className="section-head"><b>思考强度</b><span>同层取并集 · 空为全部档位</span></div>
            <div className="chip-cloud effort-cloud">
              {presentEfforts.map((e) => (
                <button
                  key={e}
                  className={"choice-chip" + (s.efforts.includes(e) ? " active" : "")}
                  onClick={() => toggleDimension("efforts", e)}
                  title={e === "reasoning" ? "上游仅披露为推理模型，未标明具体档位" : undefined}
                >
                  {efforts[e] || e}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {tab === "custom" && (
        <div className="section-block">
          <div className="info-banner soft">
            为不同型号分别指定思考档位。设置后每个已指定型号只保留所选档位；未指定型号仍受上方全局条件约束。兼容旧 JSON 的 <code>efforts</code> 字段。
          </div>
          <p className="field-label">添加/选择型号</p>
          <div className="chip-cloud model-pick-cloud">
            {allModels.map((name) => (
              <button
                key={name}
                className={"choice-chip small" + (s.models.includes(name) ? " active" : "")}
                onClick={() => {
                  const modelsNext = toggle(s.models, name);
                  const nextMap = { ...activeModelEffortMap };
                  if (!modelsNext.includes(name)) delete nextMap[name];
                  setS({ models: modelsNext, modelEfforts: nextMap, efforts: modelsNext.length ? [] : s.efforts });
                }}
              >
                {name}
              </button>
            ))}
          </div>
          {Object.keys(activeModelEffortMap).length === 0 && (
            <div className="empty-note box">尚未为具体型号定制档位。点击上方型号即可配置。</div>
          )}
          {Object.entries(activeModelEffortMap).map(([modelName, list]) => (
            <div className="custom-effort-card" key={modelName}>
              <div className="custom-effort-head">
                <b>{modelName}</b>
                <button className="icon-btn small" aria-label={`移除 ${modelName} 的定制档位`} onClick={() => {
                  const next = { ...activeModelEffortMap };
                  delete next[modelName];
                  setS({ modelEfforts: next });
                }}><X size={14} /></button>
              </div>
              <div className="chip-cloud">
                {presentEfforts.filter((e) => models.some((m) => m.model === modelName && m.effort === e)).map((e) => (
                  <button
                    key={e}
                    className={"choice-chip small" + (list.includes(e) ? " active" : "")}
                    onClick={() => {
                      const nextList = toggle(list, e);
                      const nextMap = { ...activeModelEffortMap, [modelName]: nextList };
                      setS({ modelEfforts: nextMap, models: s.models.includes(modelName) ? s.models : [...s.models, modelName] });
                    }}
                  >
                    {efforts[e] || e}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {!!Object.keys(activeModelEffortMap).length && (
            <button className="btn secondary full" onClick={() => setS({ modelEfforts: {} })}>清空分型号线档位</button>
          )}
          <div className="section-block">
            <div className="section-head"><b>固定参考点</b><span>{s.pinned.length} 个</span></div>
            <p className="muted-text">固定项仅增强可见性，超出筛选条件时单独提示，绝不混入前沿计算。</p>
            {s.pinned.map((id) => {
              const m = models.find((x) => x.id === id);
              if (!m) return null;
              return <div className="pinned-row" key={id}><Logo model={m} size={20} /><span className="grow ellipsis">{m.name}</span><button className="icon-btn small" onClick={() => setS({ pinned: s.pinned.filter((x) => x !== id) })} aria-label="取消固定"><X size={14} /></button></div>;
            })}
          </div>
          <div className="legacy-efforts-note">
            当前全局思考档位：{s.efforts.length ? s.efforts.map((e) => EFFORT_LABELS[e] || e).join("、") : "全部"}
          </div>
        </div>
      )}

      {tab === "active" && (
        <div className="section-block">
          {chips.length === 0 ? <div className="empty-note box">当前没有生效的筛选条件，正在浏览全量目录。</div> : (
            <div className="active-chip-list">
              {chips.map((c) => (
                <div className="active-chip" key={c.key}>
                  <span>{c.label}</span>
                  <button onClick={() => setS(c.patch)} aria-label={`移除条件 ${c.label}`}><X size={14} /></button>
                </div>
              ))}
            </div>
          )}
          <div className="filter-stat-grid">
            <div><small>匹配条件</small><b>{analysis.matched.length}</b></div>
            <div><small>当前入图</small><b>{analysis.points.length}</b></div>
            <div><small>帕累托前沿</small><b>{analysis.edge.length}</b></div>
            <div><small>未入图</small><b>{analysis.excluded}</b></div>
          </div>
        </div>
      )}

      {chips.length > 0 && tab !== "active" && (
        <div className="inline-chip-strip">
          {chips.slice(0, 5).map((c) => <button key={c.key} onClick={() => setS(c.patch)} title={c.label}>{c.label} <X size={11} /></button>)}
          {chips.length > 5 && <button onClick={() => setTab("active")}>+{chips.length - 5}</button>}
        </div>
      )}
      {s.pinned.length > 0 && (
        <div className="pin-summary"><Pin size={13} /> 已固定 {s.pinned.length} 个参考配置（不计入前沿）</div>
      )}
    </div>
  );
}

export function FilterFooter({ resetFilters, clearLevelFilters, close, analysis, mobile }) {
  return (
    <div className="footer-split">
      <button className="btn ghost" onClick={clearLevelFilters}><RotateCcw size={14} /> 清空筛选</button>
      <button className="btn primary" onClick={close || resetFilters}>{mobile ? `查看画布（匹配 ${analysis.matched.length}）` : "完成"}</button>
    </div>
  );
}

function selSubFamily(subs, selected) {
  return [...subs.keys()].some((k) => selected.includes(k));
}

export function buildFilterChips(s, models, currency = "USD") {
  const chips = [];
  const pushArr = (field, prefix, values) => {
    if (values.length) chips.push({ key: field, label: `${prefix}：${values.join("、")}`, patch: { [field]: [] } });
  };
  pushArr("providers", "厂商", s.providers);
  pushArr("families", "系列", s.families);
  pushArr("subFamilies", "子系列", s.subFamilies.map((k) => k.split("::")[1]));
  pushArr("models", "型号", s.models.length > 3 ? [...s.models.slice(0, 3), `等 ${s.models.length} 个`] : s.models);
  pushArr("efforts", "档位", s.efforts.map((e) => efforts[e] || e));
  if (s.maxCost !== "") chips.push({ key: "maxCost", label: `当前费用 ≤ ${currencySymbol(currency)}${s.maxCost}`, patch: { maxCost: "" } });
  if (s.maxTime !== "") chips.push({ key: "maxTime", label: `耗时 ≤ ${s.maxTime} 分钟`, patch: { maxTime: "" } });
  if (s.minScore !== "") chips.push({ key: "minScore", label: `指数 ≥ ${s.minScore}`, patch: { minScore: "" } });
  if (s.query) chips.push({ key: "query", label: `搜索：${s.query}`, patch: { query: "" } });
  if (s.open) chips.push({ key: "open", label: "开放权重", patch: { open: false } });
  if (s.latestOnly) chips.push({ key: "latestOnly", label: "仅最新代际", patch: { latestOnly: false } });
  if (s.hidden?.length) chips.push({ key: "hidden", label: `图例隐藏：${s.hidden.join("、")}`, patch: { hidden: [] } });
  if (Object.keys(s.modelEfforts || {}).length) chips.push({ key: "modelEfforts", label: `分型号档位（${Object.keys(s.modelEfforts).length} 个型号）`, patch: { modelEfforts: {} } });
  return chips;
}
