import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileJson,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import { currencySymbol, moneyIn, select, uniq } from "../core";
import {
  AXIS_KEYS,
  AXIS_LABELS,
  MODE_LABELS,
  PLAN_PROVIDERS,
  TOKEN_METRIC_LABELS,
  TOKEN_METRICS,
  buildResearchPrompt,
  buildV1Export,
  cloneProfile,
  findStaleRules,
  previewProfileChange,
  profileExample,
  summarizePricing,
} from "../pricing";
import { downloadBlob } from "../exportUtils";
import { copyTextToClipboard } from "./ToolsPanels";

const SAVED_KEY = "betteraa.savedProfiles.v1";
const CURRENCIES = ["USD", "CNY", "EUR", "GBP", "JPY", "HKD", "SGD", "KRW", "AUD", "CAD"];
const TABS = [
  ["prompt", "复制 AI 调研提示词", ClipboardPaste],
  ["json", "粘贴 JSON", FileJson],
  ["file", "导入文件", Upload],
  ["form", "手动编辑", SlidersHorizontal],
  ["export", "导出配置", Download],
];

function readSaved() {
  try {
    const arr = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function numOrRaw(v) {
  if (v === "" || v == null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : v;
}

function nonEmpty(v) {
  const s = String(v ?? "").trim();
  return s ? s : undefined;
}

function fmtBrief(v) {
  if (Array.isArray(v)) return v.length ? `${v.length} 项（${v.slice(0, 2).join("、")}${v.length > 2 ? "…" : ""}）` : "不限";
  if (v === "" || v == null) return "未设置";
  if (typeof v === "boolean") return v ? "开" : "关";
  return String(v);
}

function initFormPlans(profile) {
  return (profile?.plans || []).map((p) => {
    const defType = p.monthlyApiEquivalent != null ? "V" : p.costFactor != null ? "F" : "none";
    const defValue = p.monthlyApiEquivalent ?? p.costFactor ?? "";
    return {
      provider: p.provider,
      name: p.name || "",
      monthlyPrice: p.monthlyPrice ?? "",
      utilization: p.utilization ?? "",
      source: p.source || "",
      asOf: p.asOf || "",
      defType,
      defValue: defValue === undefined ? "" : defValue,
      coveredModels: [...(p.coveredModels || [])],
      overrides: (p.overrides || []).map((o) => ({
        model: o.model || "",
        effort: o.effort || "",
        ruleType: o.taskCost != null ? "taskCost" : o.costFactor != null ? "costFactor" : "monthlyApiEquivalent",
        value: o.taskCost ?? o.costFactor ?? o.monthlyApiEquivalent ?? "",
        source: o.source || "",
        asOf: o.asOf || "",
      })),
    };
  });
}

function buildFormCandidate(profile, formBase, formPlans, formView, includeView) {
  const plans = formPlans.map((fp) => {
    const p = { provider: fp.provider, name: fp.name };
    if (fp.monthlyPrice !== "" && fp.monthlyPrice != null) p.monthlyPrice = numOrRaw(fp.monthlyPrice);
    if (fp.utilization !== "" && fp.utilization != null) p.utilization = numOrRaw(fp.utilization);
    if (fp.defType === "V") p.monthlyApiEquivalent = numOrRaw(fp.defValue);
    if (fp.defType === "F") p.costFactor = numOrRaw(fp.defValue);
    if (fp.coveredModels.length) p.coveredModels = [...fp.coveredModels];
    if (fp.overrides.length) {
      p.overrides = fp.overrides.map((fo) => {
        const o = { model: fo.model };
        if (fo.effort) o.effort = fo.effort;
        if (fo.value !== "" && fo.value != null) o[fo.ruleType] = numOrRaw(fo.value);
        if (nonEmpty(fo.source)) o.source = nonEmpty(fo.source);
        if (nonEmpty(fo.asOf)) o.asOf = nonEmpty(fo.asOf);
        return o;
      });
    }
    if (nonEmpty(fp.source)) p.source = nonEmpty(fp.source);
    if (nonEmpty(fp.asOf)) p.asOf = nonEmpty(fp.asOf);
    return p;
  });
  const out = {
    version: 1,
    currency: formBase.currency,
    usdToCurrency: numOrRaw(formBase.usdToCurrency),
    pricing: formBase.pricing,
    unmatched: formBase.unmatched,
    plans,
  };
  if (includeView) {
    const view = {
      x: formView.x,
      y: formView.y,
      log: !!formView.log,
      families: [...(formView.families || [])],
      models: [...(formView.models || [])],
      efforts: [...(formView.efforts || [])],
      hidden: [...(formView.hidden || [])],
      open: !!formView.open,
      only: !!formView.only,
      pinnedIds: [...(formView.pinnedIds || [])],
      sort: formView.sort,
      tokenMetric: formView.tokenMetric || "total",
      line: formView.line,
      opacity: numOrRaw(formView.opacity),
      connections: !!formView.connections,
      labels: formView.labels,
      query: String(formView.query ?? ""),
    };
    for (const k of ["maxCost", "maxTime", "minScore"]) {
      if (formView[k] !== "" && formView[k] != null) view[k] = numOrRaw(formView[k]);
    }
    out.view = view;
  }
  return out;
}

function viewDraftFromS(s) {
  const view = {
    x: s.x,
    y: s.y,
    sort: s.sort,
    log: !!s.log,
    families: [...(s.families || [])],
    models: [...(s.models || [])],
    efforts: [...(s.efforts || [])],
    hidden: [...(s.hidden || [])],
    open: !!s.open,
    only: !!s.only,
    pinnedIds: [...(s.pinned || [])],
    tokenMetric: s.tokenMetric || "total",
    line: s.line || "虚线",
    opacity: s.opacity ?? 85,
    connections: !!s.connections,
    labels: s.labels || "智能",
    query: s.query || "",
    maxCost: s.maxCost ?? "",
    maxTime: s.maxTime ?? "",
    minScore: s.minScore ?? "",
  };
  return view;
}

export function PricingPanel({
  models = [],
  pricedModels = [],
  profile,
  s,
  setS,
  applyProfile,
  changePricingMode,
  changeUnmatched,
  undo,
  notify,
  externalImport,
  onExternalImportConsumed,
  initialTab,
  onInitialTabConsumed,
  onPreviewExpand,
}) {
  const [tab, setTab] = useState(initialTab || "prompt");
  const [previewState, setPreviewState] = useState(null);
  const [errorState, setErrorState] = useState(null);
  const [saveAsName, setSaveAsName] = useState("");
  const [jsonText, writeJson] = useState("");
  function setJsonText(text) {setPreviewState(null);setErrorState(null);writeJson(text)}
  const [fileName, setFileName] = useState("");
  const fileRef = useRef(null);
  const previewBoxRef = useRef(null);
  const errorBoxRef = useRef(null);

  useEffect(() => {
    if (!previewState && !errorState) return;
    onPreviewExpand?.();
    const timer = setTimeout(() => {
      const el = previewState ? previewBoxRef.current : errorBoxRef.current;
      el?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    }, 120);
    return () => clearTimeout(timer);
  }, [previewState, errorState]);

  const [goal, setGoal] = useState("");
  const [promptScope, setPromptScope] = useState("view");
  const [includePrivate, setIncludePrivate] = useState(false);

  const [exportAck, setExportAck] = useState(false);
  const [saved, setSaved] = useState(readSaved);
  const [saveName, setSaveName] = useState("");
  const [restoreViewWithPlan, setRestoreViewWithPlan] = useState(false);

  const [formBase, setFormBase] = useState(() => ({
    currency: profile.currency,
    usdToCurrency: String(profile.usdToCurrency),
    pricing: profile.pricing,
    unmatched: profile.unmatched,
  }));
  const [formPlans, setFormPlans] = useState(() => initFormPlans(profile));
  const [formView, setFormView] = useState(() => viewDraftFromS(s));
  const [includeView, setIncludeView] = useState(true);
  const [baseCurrencySnapshot, setBaseCurrencySnapshot] = useState(() => ({
    currency: profile.currency,
    rate: profile.usdToCurrency,
    candidateSnapshot: null,
  }));

  useEffect(() => {
    if (!initialTab) return;
    setTab(initialTab);
    onInitialTabConsumed?.();
  }, [initialTab, onInitialTabConsumed]);

  useEffect(() => {
    setFormBase({
      currency: profile.currency,
      usdToCurrency: String(profile.usdToCurrency),
      pricing: profile.pricing,
      unmatched: profile.unmatched,
    });
    setFormPlans(initFormPlans(profile));
    setBaseCurrencySnapshot({
      currency: profile.currency,
      rate: profile.usdToCurrency,
      candidateSnapshot: null,
    });
  }, [profile]);

  useEffect(() => {
    setFormView(viewDraftFromS(s));
  }, [s]);

  useEffect(() => {
    if (!externalImport?.nonce) return;
    setPreviewState(null);
    setErrorState(null);
    try {
      const preview = previewProfileChange(externalImport.text, models, s, profile);
      setPreviewState({ preview, label: "外部导入配置" });
    } catch (e) {
      setErrorState(e);
    }
    setTab("json");
    setJsonText(externalImport.text);
    onExternalImportConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalImport?.nonce]);

  const persistSaved = (next) => {
    setSaved(next);
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const runPreview = (input, label) => {
    setErrorState(null);
    setPreviewState(null);
    try {
      const preview = previewProfileChange(input, models, s, profile);
      setPreviewState({ preview, label });
      setSaveAsName("");
    } catch (e) {
      setErrorState(e);
    }
  };

  const currencyChanged = formBase.currency !== baseCurrencySnapshot.currency;
  const convertAllLocalAmounts = () => {
    const oldR = Number(baseCurrencySnapshot.rate) || 1;
    const newR = Number(formBase.usdToCurrency) || 1;
    if (!(newR > 0)) return notify?.("请先填写有效的目标汇率 usdToCurrency");
    const factor = newR / oldR;
    const round = (n) => Number(n.toPrecision(8));
    setFormPlans((prev) => prev.map((fp) => ({
      ...fp,
      monthlyPrice: fp.monthlyPrice !== "" ? round(Number(fp.monthlyPrice) * factor) : "",
      overrides: fp.overrides.map((ov) => ov.ruleType === "taskCost" && ov.value !== "" ? { ...ov, value: round(Number(ov.value) * factor) } : ov),
    })));
    setFormView((fv) => ({ ...fv, maxCost: fv.maxCost !== "" ? String(round(Number(fv.maxCost) * factor)) : "" }));
    setBaseCurrencySnapshot({ currency: formBase.currency, rate: newR, candidateSnapshot: null });
    notify?.(`已按汇率 ${oldR} → ${newR} 折算月费、固定单价与预算上限`);
  };

  const confirmCurrencyManual = () => {
    setBaseCurrencySnapshot({ ...baseCurrencySnapshot, currency: formBase.currency });
    notify?.(`已确认将表单中的本币金额视为 ${formBase.currency}，请逐项核对月费、固定单价与预算`);
  };

  const formCandidate = useMemo(
    () => buildFormCandidate(profile, formBase, formPlans, formView, includeView),
    [profile, formBase, formPlans, formView, includeView],
  );
  const formCandidateJson = useMemo(() => JSON.stringify(formCandidate, null, 2), [formCandidate]);

  useEffect(()=>{setPreviewState(null);setErrorState(null)},[tab,formCandidateJson,models,s,profile]);
  const promptText = useMemo(() => {
    try {
      return buildResearchPrompt({ models, s, profile, goal, includePrivate, scope: promptScope });
    } catch (e) {
      return "提示词生成失败：" + e.message;
    }
  }, [models, s, profile, goal, includePrivate, promptScope]);

  const exportObject = useMemo(() => buildV1Export(profile, s), [profile, s, models]);
  const exportJson = useMemo(() => JSON.stringify(exportObject, null, 2), [exportObject]);

  const viewScopedPriced = useMemo(() => select(pricedModels, s), [pricedModels, s]);
  const viewStats = useMemo(() => summarizePricing(viewScopedPriced, profile), [viewScopedPriced, profile]);
  const allHiddenState = profile.pricing !== "api" && profile.unmatched === "hide" && viewStats.hidden > 0 && viewStats.kept === 0;
  const staleRules = useMemo(() => findStaleRules(profile, models), [profile, models]);

  const modelCatalog = useMemo(() => {
    const map = new Map();
    for (const m of models) {
      if (!map.has(m.model)) map.set(m.model, { model: m.model, provider: m.provider, efforts: [] });
      if (m.effort && !map.get(m.model).efforts.includes(m.effort)) map.get(m.model).efforts.push(m.effort);
    }
    return map;
  }, [models]);

  const providerModels = (provider) => uniq(models.filter((m) => m.provider === provider).map((m) => m.model));
  const effortsFor = (modelName) => modelCatalog.get(modelName)?.efforts || [];
  const catalogFamilies = useMemo(() => uniq(models.map((m) => m.family)).sort(), [models]);
  const catalogEfforts = useMemo(() => uniq(models.map((m) => m.effort).filter(Boolean)), [models]);

  const updatePlan = (idx, patch) => setFormPlans((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  const updateOverride = (pi, oi, patch) =>
    setFormPlans((prev) => prev.map((p, i) => (i !== pi ? p : { ...p, overrides: p.overrides.map((o, j) => (j === oi ? { ...o, ...patch } : o)) })));

  const copyPrompt = async () => {
    const ok = await copyTextToClipboard(promptText);
    notify?.(ok ? `已复制提示词（${promptText.length} 字符），未发送任何网络请求` : "复制失败，请在预览框全选复制");
  };

  const downloadFullConfig = () => {
    downloadBlob(`BetterAA-profile-${profile.currency}-${new Date().toISOString().slice(0, 10)}.json`, "application/json;charset=utf-8", exportJson);
    notify?.("已下载完整 v1 配置（含个人价格信息）");
  };

  const applyPreviewNow = (saveNameOptional) => {
    if (!previewState?.preview) return;
    const { preview } = previewState;
    applyProfile(preview.profile, preview.s, { label: saveNameOptional ? `已应用方案：${saveNameOptional}` : "已应用套餐与视图配置" });
    if (saveNameOptional) {
      const next = [{ id: Date.now().toString(36), name: saveNameOptional, savedAt: Date.now(), profile: cloneProfile(preview.profile), view: preview.s }, ...saved].slice(0, 30);
      persistSaved(next);
    }
    setPreviewState(null);
    setErrorState(null);
  };

  return (
    <div className="pricing-content">
      <div className="panel-section pricing-mode-card">
        <div className="section-head">
          <b>计价模式</b>
          <span className="mono">{profile.currency} · 1 USD = {profile.usdToCurrency}</span>
        </div>
        <div className="segmented three">
          {Object.entries(MODE_LABELS).map(([k, label]) => (
            <button key={k} className={profile.pricing === k ? "active" : ""} onClick={() => changePricingMode(k)}>{label}</button>
          ))}
        </div>
        {profile.pricing !== "api" && (
          <div className="unmatched-row">
            <label className="unmatched-select-wrap">
              <span>未配套餐</span>
              <select value={profile.unmatched} onChange={(e) => changeUnmatched(e.target.value)} aria-label="未配套餐策略">
                <option value="api">按 API 价显示</option>
                <option value="hide">隐藏</option>
              </select>
            </label>
            <span className="muted-text">默认按 API 价显示；隐藏后从图、榜单和前沿 同步剔除。</span>
          </div>
        )}
        <div className="pricing-coverage-strip">
          {profile.pricing === "api" ? (
            <span>当前显示 API 原价（{currencySymbol(profile.currency)}），套餐共 {profile.plans.length} 套不影响本模式</span>
          ) : (
            <>
              <span className="cov-plan">套餐命中 {viewStats.hit}</span>
              <span className="cov-fallback">API 回退 {viewStats.fallback}</span>
              <span className="cov-hidden">未覆盖隐藏 {viewStats.hidden}</span>
              <small>（当前筛选范围）</small>
            </>
          )}
        </div>
        {allHiddenState && (
          <div className="info-banner warn col">
            <b><AlertTriangle size={15} /> 当前筛选下的配置全部因未配套餐被隐藏</b>
            <div className="btn-row">
              <button className="btn primary small-btn" onClick={() => changeUnmatched("api")}>显示 API 模型</button>
              <button className="btn secondary small-btn" onClick={() => setTab("form")}>编辑套餐</button>
            </div>
          </div>
        )}
        {staleRules.length > 0 && (
          <div className="info-banner warn col">
            <b><AlertTriangle size={14} /> 数据更新后有 {staleRules.length} 条套餐规则目标不在当前目录，已自动停用</b>
            <ul className="bullet-list compact">
              {staleRules.slice(0, 4).map((st, i) => <li key={i}>{st.message}</li>)}
            </ul>
          </div>
        )}
      </div>

      <div className="segmented-wrap pricing-tabs" role="tablist" aria-label="套餐配置入口">
        {TABS.map(([key, label, Icon]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
            <Icon size={14} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {errorState && (
        <div ref={errorBoxRef} className="info-banner error col profile-error-box" role="alert">
          <b><AlertTriangle size={15} /> 校验未通过 · 画布与已保存套餐未改动</b>
          <div className="error-field-row"><code>字段：{errorState.field || "(root)"}</code></div>
          <div className="error-reason">{errorState.reason || errorState.message}</div>
          {Array.isArray(errorState.candidates) && errorState.candidates.length > 0 && (
            <div className="error-candidates">
              <small>可选合法值：</small>
              <div className="candidate-chips">
                {errorState.candidates.slice(0, 24).map((c, i) => (
                  <span key={i} className="candidate-chip">{typeof c === "object" ? `${c.model || ""}${c.effort ? " · " + c.effort : ""}`.trim() || JSON.stringify(c) : String(c)}</span>
                ))}
              </div>
            </div>
          )}
          <div className="btn-row wrap">
            <button
              className="btn secondary small-btn"
              onClick={async () => {
                const payload = typeof errorState.toSafePayload === "function" ? errorState.toSafePayload() : { field: errorState.field || "(root)", error: errorState.message };
                const ok = await copyTextToClipboard(JSON.stringify(payload, null, 2));
                notify?.(ok ? "已复制脱敏错误信息，可发回给你的 Agent 修正" : "复制失败");
              }}
            >
              <Copy size={13} /> 复制脱敏错误
            </button>
            <button className="btn ghost small-btn" onClick={() => setErrorState(null)}>关闭</button>
          </div>
        </div>
      )}

      {previewState && (
        <div ref={previewBoxRef} className="preview-anchor">
        <PreviewCard
          preview={previewState.preview}
          label={previewState.label}
          currency={previewState.preview.profile.currency}
          saveAsName={saveAsName}
          setSaveAsName={setSaveAsName}
          onApply={() => applyPreviewNow("")}
          onSaveApply={() => {
            const name = saveAsName.trim();
            if (!name) return notify?.("请先填写方案名称");
            applyPreviewNow(name);
          }}
          onCancel={() => { setPreviewState(null); setErrorState(null); }}
          onSwitchUnmatchedApi={() => {
            const pv = previewState.preview;
            const obj = {
              version: 1,
              currency: pv.profile.currency,
              usdToCurrency: pv.profile.usdToCurrency,
              pricing: pv.profile.pricing,
              unmatched: "api",
              plans: pv.profile.plans,
              view: buildV1Export(pv.profile, pv.s, models).view,
            };
            runPreview(JSON.stringify(obj), previewState.label);
          }}
        />
        </div>
      )}

      {tab === "prompt" && (
        <div className="panel-section">
          <div className="section-head"><b>复制 AI 调研提示词</b><span>纯本地生成</span></div>
          <p className="muted-text">粘贴给你自己的 Agent，由它调研套餐并返回 v1 JSON。本页只生成与复制文本，绝不发送模型请求或抓取请求。</p>
          <div className="privacy-note">
            <ShieldCheck size={15} />
            <span>默认不包含实付月费、个人用量与已存方案参数；未填写的需求会标注「待确认」。密钥与账号信息永远不会写入提示词。</span>
          </div>
          <label className="field-col">
            <span>你的目标与愿意分享的信息（留空则标「待确认」）</span>
            <textarea
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="例如：我每月 Codex 实付 368 元、Claude 150 美元，主要写代码，帮我算个人实际费用并生成套餐配置；不确定的地方问我"
            />
          </label>
          <div className="field-col">
            <span>附带目录范围（来自已加载 /models.json，共 {models.length} 条配置）</span>
            <select value={promptScope} onChange={(e) => setPromptScope(e.target.value)}>
              <option value="view">当前视图相关型号（推荐，默认）</option>
              <option value="all">全部目录型号与全部思考档位</option>
            </select>
          </div>
          <label className="inline-check-row">
            <input type="checkbox" checked={includePrivate} onChange={(e) => setIncludePrivate(e.target.checked)} />
            <span>主动附上已存套餐参数（含月费与利用率，默认不勾选）</span>
          </label>
          <label className="field-col">
            <span>提示词完整预览（复制前请核对）</span>
            <textarea className="code-area prompt-preview" rows={9} readOnly value={promptText} spellCheck={false} aria-label="提示词预览" />
          </label>
          <button className="btn primary full" onClick={copyPrompt}><Copy size={15} /> 复制 AI 调研提示词</button>
        </div>
      )}

      {tab === "json" && (
        <div className="panel-section">
          <div className="section-head"><b>粘贴 JSON</b><span>统一 v1 或旧版视图</span></div>
          <p className="muted-text">支持 v1 套餐+视图配置，也兼容旧版平铺视图（按美元 API 原价口径重算，不清空已存套餐）。严格拒绝重复键、未知字段、凭据字段与非本目录型号。</p>
          <textarea
            className="code-area"
            rows={9}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder='在此粘贴 JSON，例如 {"version":1,"currency":"CNY","usdToCurrency":7.2,"pricing":"personal","unmatched":"api","plans":[...]}'
            spellCheck={false}
            aria-label="粘贴配置 JSON"
          />
          <div className="btn-row wrap top-gap">
            <button className="btn primary" disabled={!jsonText.trim()} onClick={() => runPreview(jsonText, "粘贴 JSON")}><Check size={14} /> 解析并预览差异</button>
            <button className="btn secondary small-btn" onClick={() => setJsonText(exportJson)}>填入当前生效配置</button>
            <button className="btn ghost small-btn" onClick={() => setJsonText(JSON.stringify(profileExample, null, 2))}>填入官方示例</button>
          </div>
        </div>
      )}

      {tab === "file" && (
        <div className="panel-section">
          <div className="section-head"><b>导入本地 JSON 文件</b><span>UTF-8</span></div>
          <p className="muted-text">读取本地 .json 文件并立即给出差异预览；只有你点击「确认应用」后才会生效。取消则保持原状。</p>
          <div className="btn-row wrap">
            <button className="btn primary" onClick={() => fileRef.current?.click()}><Upload size={15} /> 选择本地 JSON 文件</button>
            <button className="btn secondary" onClick={() => downloadBlob("profile.example.json", "application/json;charset=utf-8", JSON.stringify(profileExample, null, 2))}>
              <Download size={15} /> 下载官方 v1 示例
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json,text/plain"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setPreviewState(null);
              if (f.size>1048576){setErrorState(new Error("文件不能超过 1 MB"));return;}
              setFileName(f.name);
              try {
                const txt = await f.text();
                setJsonText(txt);
                runPreview(txt, `文件 ${f.name}`);
              } catch (err) {
                setErrorState(err);
              }
            }}
          />
          {fileName && <p className="muted-text top-gap">最近读取文件：{fileName}（状态：{previewState ? "预览中" : errorState ? "校验失败" : "已处理"}）</p>}
        </div>
      )}

      {tab === "form" && (
        <div className="panel-section form-editor">
          <div className="section-head">
            <b>手动编辑套餐与视图</b>
            <button className="mini-text-btn" onClick={() => {
              setFormBase({ currency: profile.currency, usdToCurrency: String(profile.usdToCurrency), pricing: profile.pricing, unmatched: profile.unmatched });
              setFormPlans(initFormPlans(profile));
              setFormView(viewDraftFromS(s));
              setBaseCurrencySnapshot({ currency: profile.currency, rate: profile.usdToCurrency, candidateSnapshot: null });
              notify?.("表单已重置为当前生效配置");
            }}><RotateCcw size={12} /> 重置</button>
          </div>
          <p className="muted-text">图表侧的轴、图例、筛选、前沿与样式改动会同步到此草稿。表单与 JSON 共用同一校验与计价逻辑。</p>

          <div className="form-subhead">币种与汇率</div>
          <div className="limit-grid">
            <label>
              <span>币种 currency（ISO 4217）</span>
              <input list="pricing-currencies" value={formBase.currency} maxLength={3} onChange={(e) => { const c = e.target.value.toUpperCase(); setFormBase({ ...formBase, currency: c, usdToCurrency: c === "USD" ? "1" : formBase.usdToCurrency }); }} aria-label="币种 currency" />
              <datalist id="pricing-currencies">{CURRENCIES.map((c) => <option key={c} value={c} />)}</datalist>
            </label>
            <label>
              <span>1 USD 兑换 {formBase.currency}</span>
              <input type="number" min="0.0001" step="any" value={formBase.usdToCurrency} disabled={formBase.currency === "USD"} onChange={(e) => setFormBase({ ...formBase, usdToCurrency: e.target.value })} aria-label="汇率 usdToCurrency" />
            </label>
          </div>
          {formBase.currency === "USD" && Number(formBase.usdToCurrency) !== 1 && (
            <div className="btn-row compact-gap"><button className="mini-text-btn" onClick={() => setFormBase({ ...formBase, usdToCurrency: "1" })}>USD 汇率需为 1（点击修正）</button></div>
          )}
          {currencyChanged && (
            <div className="info-banner warn col currency-confirm-box">
              <b><AlertTriangle size={14} /> 币种由 {baseCurrencySnapshot.currency} 改为 {formBase.currency}，不能只换符号</b>
              <p>请重新填写或显式换算月费 monthlyPrice、固定单价 taskCost 与预算 maxCost。</p>
              <div className="btn-row wrap">
                <button className="btn secondary small-btn" onClick={convertAllLocalAmounts}>按新旧汇率自动折算</button>
                <button className="btn ghost small-btn" onClick={confirmCurrencyManual}>我已手动改好本币金额</button>
              </div>
            </div>
          )}

          <div className="form-subhead">套餐列表（{formPlans.length}/3，同一厂商限一个套餐）</div>
          {formPlans.map((fp, pi) => (
            <div className="plan-card" key={pi}>
              <div className="plan-card-head">
                <select value={fp.provider} onChange={(e) => updatePlan(pi, { provider: e.target.value })} aria-label={`套餐 ${pi + 1} 厂商`}>
                  {PLAN_PROVIDERS.map((pr) => (
                    <option key={pr} value={pr} disabled={pr !== fp.provider && formPlans.some((x) => x.provider === pr)}>{pr}</option>
                  ))}
                </select>
                <input value={fp.name} placeholder="套餐名称，如 ChatGPT Pro" onChange={(e) => updatePlan(pi, { name: e.target.value })} aria-label={`套餐 ${pi + 1} 名称`} />
                <button className="icon-btn small" title="删除此套餐" aria-label={`删除套餐 ${pi + 1}`} onClick={() => setFormPlans((prev) => prev.filter((_, i) => i !== pi))}><Trash2 size={14} /></button>
              </div>
              <div className="limit-grid">
                <label>
                  <span>税后月费 monthlyPrice（{formBase.currency}）</span>
                  <input type="number" min="0" step="any" value={fp.monthlyPrice} placeholder="用月等值规则时必填" onChange={(e) => updatePlan(pi, { monthlyPrice: e.target.value })} />
                </label>
                <label>
                  <span>利用率 u（0–1，默认 1）</span>
                  <input type="number" min="0.0001" max="1" step="0.05" value={fp.utilization} placeholder="1" onChange={(e) => updatePlan(pi, { utilization: e.target.value })} />
                </label>
              </div>
              <div className="limit-grid">
                <label>
                  <span>规则来源 source（可选）</span>
                  <input value={fp.source} placeholder="如 官方订阅页 + 个人账单" onChange={(e) => updatePlan(pi, { source: e.target.value })} />
                </label>
                <label>
                  <span>估值日期 asOf（可选）</span>
                  <input type="date" value={fp.asOf} onChange={(e) => updatePlan(pi, { asOf: e.target.value })} />
                </label>
              </div>

              <div className="field-col compact-top">
                <span>默认规则（匹配优先级最低，仅对勾选型号生效）</span>
                <div className="segmented three">
                  {[["none", "无默认"], ["V", "月等值 V"], ["F", "系数"]].map(([k, lab]) => (
                    <button key={k} className={fp.defType === k ? "active" : ""} onClick={() => updatePlan(pi, { defType: k })}>{lab}</button>
                  ))}
                </div>
                {fp.defType !== "none" && (
                  <input type="number" min="0" step="any" value={fp.defValue} placeholder={fp.defType === "V" ? "monthlyApiEquivalent（>0，美元月等值）" : "costFactor（≥0 固定换算系数）"} onChange={(e) => updatePlan(pi, { defValue: e.target.value })} />
                )}
              </div>

              {(() => {
                const [search, setSearch] = [fp._modelSearch || "", (v) => updatePlan(pi, { _modelSearch: v })];
                const allProvModels = providerModels(fp.provider);
                const filtered = allProvModels.filter((m) => !search || m.toLowerCase().includes(search.toLowerCase()));
                return (
                  <div className="covered-box">
                    <div className="covered-head">
                      <span>coveredModels 覆盖型号（{fp.coveredModels.length} 个）</span>
                      <div className="covered-btns">
                        <button className="mini-text-btn" onClick={() => updatePlan(pi, { coveredModels: uniq([...fp.coveredModels, ...filtered]) })}>批量选中当前列表</button>
                        <button className="mini-text-btn" onClick={() => updatePlan(pi, { coveredModels: [] })}>清空</button>
                      </div>
                    </div>
                    <input className="covered-search" value={search} placeholder={`搜索 ${fp.provider} 型号…`} onChange={(e) => setSearch(e.target.value)} />
                    <div className="covered-chip-grid">
                      {filtered.slice(0, 40).map((name) => {
                        const on = fp.coveredModels.includes(name);
                        return (
                          <button key={name} type="button" className={"choice-chip" + (on ? " active" : "")} onClick={() => updatePlan(pi, { coveredModels: on ? fp.coveredModels.filter((x) => x !== name) : [...fp.coveredModels, name] })}>
                            {name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              <div className="overrides-box">
                <div className="covered-head">
                  <span>精确规则覆盖 overrides（{fp.overrides.length} 条 · 支持只写单型号单档位）</span>
                  <button className="mini-text-btn" onClick={() => {
                    const firstModel = providerModels(fp.provider)[0] || "";
                    const eff = effortsFor(firstModel);
                    updatePlan(pi, { overrides: [...fp.overrides, { model: firstModel, effort: eff[0] || "", ruleType: "taskCost", value: "", source: "", asOf: "" }] });
                  }}><Plus size={11} /> 添加覆盖</button>
                </div>
                {fp.overrides.map((ov, oi) => (
                  <div className="override-row" key={oi}>
                    <div className="override-grid">
                      <select value={ov.model} onChange={(e) => { const m = e.target.value; const effs = effortsFor(m); updateOverride(pi, oi, { model: m, effort: ov.ruleType === "taskCost" && !effs.includes(ov.effort) ? effs[0] || "" : ov.effort }); }} aria-label={`覆盖 ${oi + 1} 型号`}>
                        {!providerModels(fp.provider).includes(ov.model) && <option value={ov.model}>{ov.model || "请选择型号"}</option>}
                        {providerModels(fp.provider).map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                      <select value={ov.effort} onChange={(e) => updateOverride(pi, oi, { effort: e.target.value })} aria-label={`覆盖 ${oi + 1} 档位`}>
                        <option value="">型号通用档（非 taskCost）</option>
                        {ov.effort && !effortsFor(ov.model).includes(ov.effort) && <option value={ov.effort}>{ov.effort}（非目录档位）</option>}
                        {effortsFor(ov.model).map((e) => <option key={e} value={e}>{e}</option>)}
                      </select>
                      <select value={ov.ruleType} onChange={(e) => updateOverride(pi, oi, { ruleType: e.target.value })}>
                        <option value="taskCost">固定单价 taskCost</option>
                        <option value="costFactor">固定换算 costFactor</option>
                        <option value="monthlyApiEquivalent">月等值 V</option>
                      </select>
                      <input type="number" min="0" step="any" value={ov.value} placeholder="数值" onChange={(e) => updateOverride(pi, oi, { value: e.target.value })} aria-label={`覆盖 ${oi + 1} 数值`} />
                    </div>
                    <div className="override-foot">
                      <input value={ov.source} placeholder="来源（可选）" onChange={(e) => updateOverride(pi, oi, { source: e.target.value })} />
                      <input value={ov.asOf} placeholder="日期 YYYY-MM-DD" onChange={(e) => updateOverride(pi, oi, { asOf: e.target.value })} />
                      <button className="icon-btn tiny" title="删除规则" onClick={() => updatePlan(pi, { overrides: fp.overrides.filter((_, j) => j !== oi) })}>×</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {formPlans.length < 3 && (
            <button className="btn secondary full small-btn" onClick={() => {
              const unused = PLAN_PROVIDERS.find((p) => !formPlans.some((x) => x.provider === p));
              if (!unused) return notify?.("同一厂商最多一个套餐，最多 3 个厂商套餐");

              setFormPlans([...formPlans, { provider: unused, name: `${unused} 套餐`, monthlyPrice: "", utilization: "1", source: "", asOf: "", defType: "none", defValue: "", coveredModels: [], overrides: [] }]);
            }}><Plus size={14} /> 添加厂商套餐</button>
          )}

          <label className="inline-check-row top-gap">
            <input type="checkbox" checked={includeView} onChange={(e) => setIncludeView(e.target.checked)} />
            <span>同时导出/应用视图设置（坐标轴、筛选阈值、图例隐藏、前沿样式）</span>
          </label>
          {includeView && (
            <div className="view-form-box">
              <div className="limit-grid">
                <label><span>横轴 X</span><select value={formView.x} onChange={(e) => setFormView({ ...formView, x: e.target.value })}>{AXIS_KEYS.map((k) => <option key={k} value={k}>{AXIS_LABELS[k]}</option>)}</select></label>
                <label><span>纵轴 Y</span><select value={formView.y} onChange={(e) => setFormView({ ...formView, y: e.target.value })}>{AXIS_KEYS.map((k) => <option key={k} value={k}>{AXIS_LABELS[k]}</option>)}</select></label>
                <label><span>排序</span><select value={formView.sort} onChange={(e) => setFormView({ ...formView, sort: e.target.value })}>{AXIS_KEYS.map((k) => <option key={k} value={k}>{AXIS_LABELS[k]}</option>)}</select></label>
                <label><span>Token 口径</span><select value={formView.tokenMetric} onChange={(e) => setFormView({ ...formView, tokenMetric: e.target.value })}>{TOKEN_METRICS.map((k) => <option key={k} value={k}>{TOKEN_METRIC_LABELS[k]}</option>)}</select></label>
                <label><span>预算 maxCost（{formBase.currency}）</span><input type="number" min="0" step="any" value={formView.maxCost} placeholder="不限" onChange={(e) => setFormView({ ...formView, maxCost: e.target.value })} /></label>
                <label><span>耗时上限（分钟）</span><input type="number" min="0" step="any" value={formView.maxTime} placeholder="不限" onChange={(e) => setFormView({ ...formView, maxTime: e.target.value })} /></label>
                <label><span>最低指数</span><input type="number" min="0" step="any" value={formView.minScore} placeholder="不限" onChange={(e) => setFormView({ ...formView, minScore: e.target.value })} /></label>
                <label><span>标签密度</span><select value={formView.labels} onChange={(e) => setFormView({ ...formView, labels: e.target.value })}>{["智能", "密集", "关闭"].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
                <label><span>前沿线型</span><select value={formView.line} onChange={(e) => setFormView({ ...formView, line: e.target.value })}>{["实线", "虚线", "点线", "隐藏"].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
                <label><span>前沿不透明度 0–100</span><input type="number" min="0" max="100" value={formView.opacity} onChange={(e) => setFormView({ ...formView, opacity: e.target.value })} /></label>
              </div>
              <div className="switch-grid-inline">
                {[["log", "对数轴"], ["only", "仅前沿"], ["open", "仅开放"], ["connections", "展开连线"]].map(([k, lab]) => (
                  <label key={k} className="inline-check-row"><input type="checkbox" checked={!!formView[k]} onChange={(e) => setFormView({ ...formView, [k]: e.target.checked })} /><span>{lab}</span></label>
                ))}
              </div>
              <div className="field-col compact-top">
                <span>系列筛选（空 = 不限；当前型号筛选 {formView.models.length} 项 · 图例隐藏 {formView.hidden.length} 项）</span>
                <div className="covered-chip-grid">
                  {catalogFamilies.map((fam) => {
                    const on = formView.families.includes(fam);
                    return <button key={fam} type="button" className={"choice-chip" + (on ? " active" : "")} onClick={() => setFormView({ ...formView, families: on ? formView.families.filter((x) => x !== fam) : [...formView.families, fam] })}>{fam}</button>;
                  })}
                </div>
              </div>
              <div className="field-col compact-top">
                <span>思考档位筛选（空 = 不限，目录共 {catalogEfforts.length} 种）</span>
                <div className="covered-chip-grid">
                  {catalogEfforts.map((ef) => {
                    const on = formView.efforts.includes(ef);
                    return <button key={ef} type="button" className={"choice-chip" + (on ? " active" : "")} onClick={() => setFormView({ ...formView, efforts: on ? formView.efforts.filter((x) => x !== ef) : [...formView.efforts, ef] })}>{ef}</button>;
                  })}
                </div>
              </div>
            </div>
          )}

          <details className="json-live-details">
            <summary>查看表单实时生成的 v1 JSON</summary>
            <pre className="code-area readonly-json">{formCandidateJson}</pre>
          </details>
          <div className="btn-row wrap">
            <button className="btn primary" onClick={() => {
              if (currencyChanged) return notify?.("币种已变更：请先点击「按新旧汇率自动折算」或「我已手动改好本币金额」确认所有本币金额");
              runPreview(formCandidate, "手动编辑");
            }}><Check size={14} /> 校验并预览表单方案</button>
            <button className="btn secondary small-btn" onClick={async () => {
              const ok = await copyTextToClipboard(JSON.stringify(formCandidate, null, 2));
              notify?.(ok ? "已复制表单 v1 JSON" : "复制失败");
            }}><Copy size={13} /> 复制表单 JSON</button>
          </div>
        </div>
      )}

      {tab === "export" && (
        <div className="panel-section">
          <div className="section-head"><b>导出统一 v1 配置</b><span>含 view 完整状态</span></div>
          <div className="info-banner warn col">
            <b><AlertTriangle size={14} /> 隐私提醒：导出文件包含个人价格信息</b>
            <p>包含套餐月费、利用率、覆盖范围与计价规则，跨设备还原时会带上这些价格。绝不包含 API Key、账号标识、原始日志或聊天记录。</p>
          </div>
          <label className="inline-check-row">
            <input type="checkbox" checked={exportAck} onChange={(e) => setExportAck(e.target.checked)} />
            <span>我已知晓文件包含个人价格，仅导出给可信对象</span>
          </label>
          <div className="btn-row wrap top-gap">
            <button className="btn primary" disabled={!exportAck} onClick={downloadFullConfig}><Download size={15} /> 下载完整 v1 配置</button>
            <button className="btn secondary" disabled={!exportAck} onClick={async () => {
              const ok = await copyTextToClipboard(exportJson);
              notify?.(ok ? "已复制完整 v1 JSON" : "复制失败");
            }}><Copy size={14} /> 复制完整 JSON</button>
          </div>
          <p className="muted-text top-gap">跨设备还原验证：在另一台设备「导入文件」或「粘贴 JSON」导入本文件并确认后，套餐、实付价格、视图与前沿将完整恢复。</p>
          <details className="json-live-details">
            <summary>预览导出 JSON</summary>
            <pre className="code-area readonly-json">{exportJson}</pre>
          </details>
        </div>
      )}

      <div className="panel-section saved-plans-section">
        <div className="section-head">
          <b>已存方案（本机浏览器）</b>
          <button className="mini-text-btn" onClick={undo}><Undo2 size={12} /> 撤销上次变更</button>
        </div>
        <div className="save-view-row">
          <input value={saveName} maxLength={40} placeholder="方案名称，如 我的 CNY 双订阅" onChange={(e) => setSaveName(e.target.value)} />
          <button className="btn secondary" onClick={() => {
            const name = saveName.trim();
            if (!name) return notify?.("请填写方案名称");
            const next = [{ id: Date.now().toString(36), name, savedAt: Date.now(), profile: cloneProfile(profile), view: s }, ...saved.filter((x) => x.name !== name)].slice(0, 30);
            persistSaved(next);
            setSaveName("");
            notify?.(`已保存方案「${name}」到本机`);
          }}><Save size={14} /> 命名保存</button>
        </div>
        <label className="inline-check-row">
          <input type="checkbox" checked={restoreViewWithPlan} onChange={(e) => setRestoreViewWithPlan(e.target.checked)} />
          <span>切换时一并恢复保存时的视图（不勾选则保留当前筛选与坐标轴）</span>
        </label>
        {saved.map((item) => (
          <div className="saved-plan-row" key={item.id}>
            <div className="saved-plan-info">
              <b>{item.name}</b>
              <small>{MODE_LABELS[item.profile?.pricing || "api"]} · {item.profile?.currency || "USD"} · {item.profile?.plans?.length || 0} 个套餐</small>
            </div>
            <div className="saved-plan-btns">
              <button className="btn secondary small-btn" onClick={() => applyProfile(cloneProfile(item.profile), restoreViewWithPlan && item.view ? item.view : { ...s }, { label: `已切换到方案「${item.name}」` })}>切换</button>
              <button className="icon-btn small" title="复制方案（生成副本）" aria-label={`复制方案 ${item.name}`} onClick={() => {
                const copy = { ...item, id: Date.now().toString(36), name: item.name + " 副本", savedAt: Date.now() };
                persistSaved([copy, ...saved].slice(0, 30));
                notify?.(`已复制方案为「${copy.name}」`);
              }}><Copy size={13} /></button>
              <button className="icon-btn small" title="删除方案" aria-label={`删除方案 ${item.name}`} onClick={() => persistSaved(saved.filter((x) => x.id !== item.id))}><Trash2 size={13} /></button>
            </div>
          </div>
        ))}
        {!saved.length && <p className="muted-text">尚未命名保存方案。可保存多套价格后一键切换对比，无需在同厂商塞入两个套餐。</p>}
        <p className="muted-text privacy-foot">价格只保存在你自己的浏览器 localStorage 中，不会自动上传到任何服务器；普通分享链接不包含它们。</p>
      </div>
    </div>
  );
}

function PreviewCard({ preview, label, currency, saveAsName, setSaveAsName, onApply, onSaveApply, onCancel, onSwitchUnmatchedApi }) {
  return (
    <div className="panel-section preview-card" data-preview="profile">
      <div className="section-head">
        <b><Check size={14} /> 差异预览 · 尚未生效</b>
        <span>{preview.kind === "legacy" ? "旧版视图 JSON" : "统一 v1"}</span>
      </div>
      <p className="muted-text">来源：{label}。确认后一次性原子应用整份配置，可用「撤销」还原。</p>

      <div className="diff-kv-grid">
        <div><small>币种 / 汇率</small><b>{preview.profile.currency}（1 USD = {preview.profile.usdToCurrency}）</b></div>
        <div><small>计价模式</small><b>{MODE_LABELS[preview.profile.pricing]} · 未覆盖：{preview.profile.unmatched === "hide" ? "隐藏" : "按 API 价"}</b></div>
        {preview.monthlyPrices.length > 0 && (
          <div className="wide-kv"><small>套餐月费</small><b>{preview.monthlyPrices.map((m) => `${m.provider} ${m.name}：${m.monthlyPrice != null ? m.monthlyPrice + " " + preview.profile.currency : "未填"}`).join("；")}</b></div>
        )}
        {preview.kind === "legacy" && <div className="wide-kv"><small>旧版视图说明</small><b>按 USD API 原价口径重算，已存套餐保留不删除</b></div>}
      </div>

      {preview.changedView.length > 0 && (
        <div className="view-diff-box">
          <small>视图变化（{preview.changedView.length} 项）</small>
          <div className="view-diff-list">
            {preview.changedView.slice(0, 10).map((c) => (
              <div key={c.key} className="view-diff-item"><span>{c.label}</span><code>{fmtBrief(c.from)} → {fmtBrief(c.to)}</code></div>
            ))}
          </div>
        </div>
      )}

      <div className="filter-stat-grid three-col preview-stats">
        <div><small>套餐命中</small><b className="pos-num">{preview.stats.hit}</b></div>
        <div><small>API 回退</small><b>{preview.stats.fallback}</b></div>
        <div><small>未覆盖隐藏</small><b className={preview.stats.hidden ? "warn-text" : ""}>{preview.stats.hidden}</b></div>
        <div><small>入图点数</small><b>{preview.analysis.points.length}</b></div>
        <div><small>帕累托前沿</small><b>{preview.analysis.edge.length}</b></div>
        <div><small>当前筛选保留</small><b>{preview.stats.kept}</b></div>
      </div>

      {preview.samples.length > 0 && (
        <div className="table-scroll">
          <table className="data-table preview-sample-table">
            <thead><tr><th>示例换算</th><th>原始 USD</th><th>API 价</th><th>当前费用</th><th>标签</th></tr></thead>
            <tbody>
              {preview.samples.map((m) => (
                <tr key={m.id}>
                  <td><b>{m.model}</b><small className="block-muted">{m.effort}</small></td>
                  <td>{moneyIn(m.usdCost ?? m.cost, "USD")}</td>
                  <td>{moneyIn(m.apiCost, currency)}</td>
                  <td><b>{moneyIn(m.cost, currency)}</b></td>
                  <td><small>{m.priceInfo?.tag}{m.priceInfo?.asOf ? ` · ${m.priceInfo.asOf}` : ""}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {preview.warnings.length > 0 && (
        <div className="info-banner warn col preview-warnings">
          {preview.warnings.map((w, i) => <div key={i}>· {w}</div>)}
          {preview.profile.pricing !== "api" && preview.profile.unmatched === "hide" && preview.stats.hidden > 0 && (
            <button className="btn secondary small-btn self-start" onClick={onSwitchUnmatchedApi}>改为「按 API 价显示」重新预览</button>
          )}
        </div>
      )}

      <div className="save-as-inline">
        <input value={saveAsName} placeholder="另存方案名称（可选）" onChange={(e) => setSaveAsName(e.target.value)} maxLength={40} />
      </div>
      <div className="btn-row wrap top-gap">
        <button className="btn primary" onClick={onApply}>确认应用整份方案</button>
        <button className="btn secondary" onClick={onSaveApply} disabled={!saveAsName.trim()}>另存为并应用</button>
        <button className="btn ghost" onClick={onCancel}>取消</button>
      </div>
    </div>
  );
}
