import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  Upload,
  Link2,
  Save,
  Trash2,
  Send,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
  Wand2,
  Table as TableIcon,
} from "lucide-react";
import { axisDirection, axisUnitFor, isCostAxis, presets, select } from "../core";
import { AI_PROVIDERS, buildAiScope, buildExternalPrompt, callOptionalModel, previewConfigPatch, parsePastedConfig } from "../ai";
import { downloadBlob, encodeShareState, exportChartSvg, toCsv } from "../exportUtils";
import { AXIS_KEYS, AXIS_LABELS, TOKEN_METRIC_LABELS, TOKEN_METRICS } from "../pricing";
import { excludeReason } from "./RankPanel";
import { SwitchRow } from "../FloatingPanel";

const BASE_PAIRS = [
  ["cost", "score"],
  ["time", "score"],
  ["apiCost", "score"],
  ["tokens", "score"],
  ["cost", "time"],
  ["score", "cost"],
  ["score", "tokens"],
  ["apiCost", "tokens"],
];

export async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      return true;
    } catch {
      return false;
    }
  }
}

export function AxisStylePanel({ s, setS, currency = "USD", pricing = "api", notify }) {
  const lineDashOpts = ["实线", "虚线", "点线"];
  const frontDashOpts = ["实线", "虚线", "点线", "隐藏"];
  const thirdKey = AXIS_KEYS.find((k) => k !== s.x && k !== s.y && k !== "apiCost");
  const labelOf = (k) => (k === "cost" ? `当前费用` : k === "apiCost" ? `API 原价费用` : AXIS_LABELS[k] || k);
  const pairs = pricing === "api" ? BASE_PAIRS.filter(([x, y]) => !(isCostAxis(x) && isCostAxis(y))) : BASE_PAIRS;
  const applyAxis = (nextX, nextY) => {
    if (nextX === nextY) return;
    if (pricing === "api" && isCostAxis(nextX) && isCostAxis(nextY)) {
      notify?.("API 原价模式下「当前费用」与「API 原价费用」口径相同，另一轴已切为智能指数");
      return;
    }
    setS({ x: nextX, y: nextY });
  };
  return (
    <div className="style-content">
      <div className="panel-section">
        <div className="section-head"><b>坐标轴组合</b><span>{currency}</span></div>
        <div className="axis-pair-grid">
          {pairs.map(([x, y]) => (
            <button
              key={x + y}
              className={"axis-pair-btn" + (s.x === x && s.y === y ? " active" : "")}
              onClick={() => applyAxis(x, y)}
            >
              <small>X · {labelOf(x)}</small>
              <b>Y · {labelOf(y)}</b>
            </button>
          ))}
        </div>
        <div className="axis-select-row">
          <label>
            <span>横轴 X</span>
            <select value={s.x} onChange={(e) => {
              const x = e.target.value;
              applyAxis(x, x === s.y ? s.x : s.y);
            }}>
              {AXIS_KEYS.map((k) => <option key={k} value={k}>{labelOf(k)}（{axisUnitFor(k, currency)}）</option>)}
            </select>
          </label>
          <button className="icon-btn swap-axes" title="交换横纵轴" aria-label="交换横纵轴" onClick={() => applyAxis(s.y, s.x)}>
            <ArrowLeftRight size={17} />
          </button>
          <label>
            <span>纵轴 Y</span>
            <select value={s.y} onChange={(e) => {
              const y = e.target.value;
              applyAxis(y === s.x ? s.y : y, y);
            }}>
              {AXIS_KEYS.map((k) => <option key={k} value={k}>{labelOf(k)}（{axisUnitFor(k, currency)}）</option>)}
            </select>
          </label>
        </div>
        {(s.x === "tokens" || s.y === "tokens" || s.sort === "tokens") && (
          <label className="field-row">
            <span>Token 统计口径</span>
            <select value={s.tokenMetric || "total"} onChange={(e) => setS({ tokenMetric: e.target.value })}>
              {TOKEN_METRICS.map((k) => <option key={k} value={k}>{TOKEN_METRIC_LABELS[k]}</option>)}
            </select>
          </label>
        )}
        <label className="field-row">
          <span>榜单排序指标</span>
          <select value={s.sort} onChange={(e) => setS({ sort: e.target.value })}>
            {AXIS_KEYS.map((k) => <option key={k} value={k}>{labelOf(k)}（{k === "score" ? "越高越好" : "越低越好"}）</option>)}
          </select>
        </label>
        <p className="axis-direction-note">
          X「{labelOf(s.x)}」{axisDirection(s.x)} · Y「{labelOf(s.y)}」{axisDirection(s.y)}（对数开关跟随当前费用与 API 费用轴）
        </p>
        <SwitchRow
          label="费用对数轴"
          hint={isCostAxis(s.x) || isCostAxis(s.y) ? "费用为 0 的记录在对数轴不入图，切到线性费用轴恢复" : "当前坐标不含费用轴，切回费用轴时生效"}
          checked={s.log}
          onChange={(v) => setS({ log: v })}
        />
        <SwitchRow
          label="点面积编码第三指标"
          hint={`第三指标：${labelOf(thirdKey)}（${axisUnitFor(thirdKey, currency)}），默认关闭`}
          checked={s.sizeByThird}
          onChange={(v) => setS({ sizeByThird: v })}
        />
      </div>

      <div className="panel-section">
        <div className="section-head"><b>标签密度</b></div>
        <div className="segmented three">
          {["智能", "密集", "关闭"].map((v) => (
            <button key={v} className={s.labels === v ? "active" : ""} onClick={() => setS({ labels: v })}>{v}</button>
          ))}
        </div>
        <p className="muted-text">关闭标签时散点始终保留；放大画布会按语义层级自动补充型号、档位和数值。</p>
      </div>

      <LineStyleSection
        title="帕累托前沿线"
        badge="默认开启"
        s={s}
        setS={setS}
        kind="frontier"
        dashOptions={frontDashOpts}
        extra={<SwitchRow label="仅显示前沿" hint="在前沿计算完成后生效" checked={s.only} onChange={(v) => setS({ only: v })} />}
      />

      <LineStyleSection
        title="同型号思考档位连线"
        subtitle="按真实思考强度顺序连接；被筛选掉的中间档位不会跨越连线"
        s={s}
        setS={setS}
        kind="effortLine"
        dashOptions={lineDashOpts}
        expandKey="connections"
        expandLabel="展开所有入图型号的档位连线"
        expandHint="关闭时仅突出选中或悬停型号的档位序列"
      />

      <LineStyleSection
        title="同子系列代际连线"
        subtitle="仅连接同子系列、同思考档位且相邻版本的可比型号"
        s={s}
        setS={setS}
        kind="genLine"
        dashOptions={lineDashOpts}
        expandKey="genConnections"
        expandLabel="展开全部可比代际连线"
        expandHint="关闭时仅突出选中或悬停型号所在代际序列"
      />
    </div>
  );
}

function LineStyleSection({ title, subtitle, badge, s, setS, kind, dashOptions, expandKey, expandLabel, expandHint, extra }) {
  const isFront = kind === "frontier";
  const cfg = isFront
    ? { on: s.line !== "隐藏", color: s.frontierColor, width: s.frontierWidth, opacity: s.opacity, dash: s.line === "隐藏" ? "虚线" : s.line }
    : s[kind];
  const patch = (obj) => {
    if (isFront) {
      const next = {};
      if ("dash" in obj || "on" in obj) {
        const nextOn = "on" in obj ? obj.on : s.line !== "隐藏";
        next.line = nextOn ? (obj.dash || cfg.dash) : "隐藏";
      }
      if ("color" in obj) next.frontierColor = obj.color;
      if ("width" in obj) next.frontierWidth = obj.width;
      if ("opacity" in obj) next.opacity = obj.opacity;
      setS(next);
    } else {
      setS({ [kind]: { ...s[kind], ...obj } });
    }
  };
  return (
    <div className="panel-section line-style-card">
      <div className="section-head">
        <b>{title}</b>
        <span>{isFront ? (s.line !== "隐藏" ? badge : "已隐藏") : cfg.on ? "开启" : "关闭"}</span>
      </div>
      {subtitle && <p className="muted-text">{subtitle}</p>}
      <SwitchRow label="显示此类连线" checked={isFront ? s.line !== "隐藏" : cfg.on} onChange={(on) => patch({ on })} />
      <div className="style-grid">
        <label>
          <span>颜色</span>
          <div className="color-input-wrap">
            <input type="color" value={cfg.color || "#2563eb"} onChange={(e) => patch({ color: e.target.value })} aria-label={`${title}颜色`} />
            {!isFront && <button className="mini-text-btn" onClick={() => patch({ color: "" })}>品牌色</button>}
          </div>
        </label>
        <label>
          <span>线型</span>
          <select value={cfg.dash} onChange={(e) => patch({ dash: e.target.value })}>
            {dashOptions.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label>
          <span>粗细 {Number(cfg.width).toFixed(1)}px</span>
          <input type="range" min="0.6" max="5" step="0.2" value={cfg.width} onChange={(e) => patch({ width: Number(e.target.value) })} />
        </label>
        <label>
          <span>不透明度 {cfg.opacity}%</span>
          <input type="range" min="10" max="100" step="5" value={cfg.opacity} onChange={(e) => patch({ opacity: Number(e.target.value) })} />
        </label>
      </div>
      {expandKey && (
        <SwitchRow label={expandLabel} hint={expandHint} checked={s[expandKey]} onChange={(v) => setS({ [expandKey]: v })} />
      )}
      {extra}
    </div>
  );
}

const VIEWS_KEY = "betteraa.savedViews.v1";

export function SharePanel({ s, setS, allModels, data, analysis, selectedId, notify, profile, onOpenPricing, onImportAnyText }) {
  const [saved, setSaved] = useState(() => {
    try { return JSON.parse(localStorage.getItem(VIEWS_KEY) || "[]") || []; } catch { return []; }
  });
  const [viewName, setViewName] = useState("");
  const [includeDate, setIncludeDate] = useState(false);
  const [importText, setImportText] = useState("");
  const fileRef = useRef(null);

  const currency = profile?.currency || "USD";
  const usesPlan = profile?.pricing !== "api" || Number(profile?.usdToCurrency ?? 1) !== 1;

  const persist = (next) => {
    setSaved(next);
    try { localStorage.setItem(VIEWS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const shareHash = useMemo(
    () => encodeShareState({ s, selectedId, updated: includeDate ? data?.updated : undefined, includeUpdated: includeDate, usesPlan }),
    [s, selectedId, includeDate, data?.updated, usesPlan],
  );
  const shareUrl = `${window.location.origin}${window.location.pathname}#${shareHash}`;

  const copyText = async (text, msg) => {
    const ok = await copyTextToClipboard(text);
    notify?.(ok ? msg || "已复制" : "复制失败，请手动选择文本复制");
  };

  const nonPrivateViewConfig = () => {
    const out = { ...s };
    if (usesPlan) delete out.maxCost;
    return out;
  };

  const routeImport = (text) => {
    if (onImportAnyText) onImportAnyText(text);
  };

  const pointsIds = useMemo(() => new Set(analysis.points.map((m) => m.id)), [analysis.points]);

  return (
    <div className="share-content">
      <div className="panel-section">
        <div className="section-head"><b>视图预设</b><span>立即应用</span></div>
        <div className="preset-grid">
          {[["all", "全量浏览"], ["frontier", "仅前沿"], ["gpt", "GPT 全系列全档位"], ["budget", "预算内最优"]].map(([k, label]) => (
            <button key={k} className="preset-btn" onClick={() => { setS(presets(allModels, k)); notify?.(`已应用预设：${label}`); }}>{label}</button>
          ))}
        </div>
      </div>

      <div className="panel-section">
        <div className="section-head"><b>跨设备分享链接</b><span>仅非私密视图</span></div>
        <p className="muted-text">只保留坐标、筛选、线型样式与固定点，不含套餐实付价格或密钥，默认跟随最新数据。</p>
        {usesPlan && (
          <div className="info-banner warn compact-info">
            当前视图依赖本地套餐或非美元汇率：链接不会携带价格或费用阈值，接收方打开后暂按 API 原价（USD）显示并暂停原套餐预算阈值，如需复现请另行发送完整配置文件。
          </div>
        )}
        <label className="inline-check-row">
          <input type="checkbox" checked={includeDate} onChange={(e) => setIncludeDate(e.target.checked)} />
          <span>附带当前数据更新时间供接收端比对（当前快照 {data?.updated?.slice(0, 10) || "—"}）</span>
        </label>
        <div className="share-url-box mono">{shareUrl}</div>
        <button className="btn primary full" onClick={() => copyText(shareUrl, "分享链接已复制")}><Link2 size={15} /> 复制分享链接</button>
      </div>

      <div className="panel-section">
        <div className="section-head"><b>本机保存视图</b><span>{saved.length} 个</span></div>
        <div className="save-view-row">
          <input value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="视图名称，如：1美元预算GPT" maxLength={40} />
          <button
            className="btn secondary"
            onClick={() => {
              const name = viewName.trim();
              if (!name) return notify?.("请填写视图名称");
              const next = [{ id: Date.now().toString(36), name, config: { ...s }, createdAt: Date.now() }, ...saved].slice(0, 30);
              persist(next);
              setViewName("");
              notify?.("已保存到本机浏览器");
            }}
          >
            <Save size={14} /> 保存
          </button>
        </div>
        {saved.length > 0 && (
          <div className="saved-view-list">
            {saved.map((v) => (
              <div className="saved-view-row" key={v.id}>
                <button className="grow ellipsis saved-apply" onClick={() => { setS(v.config); notify?.(`已应用视图：${v.name}`); }} title="应用此视图">{v.name}</button>
                <button className="icon-btn small" aria-label={`删除视图 ${v.name}`} onClick={() => persist(saved.filter((x) => x.id !== v.id))}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel-section">
        <div className="section-head"><b>文件导入与导出</b></div>
        <div className="export-grid">
          <button className="export-card" onClick={() => downloadBlob(`BetterAA-榜单-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv;charset=utf-8", toCsv(analysis.ranked, (m) => excludeReason(m, s, pointsIds), { currency }))}>
            <TableIcon size={20} />
            <b>榜单 CSV</b>
            <small>{analysis.ranked.length} 条 · 含计价来源与单位</small>
          </button>
          <button className="export-card" onClick={async () => {
            try {
              await exportChartSvg(document.getElementById("scatter"), data, `BetterAA-帕累托-${s.x}-${s.y}.svg`);
              notify?.("矢量 SVG 已导出");
            } catch (e) { notify?.("SVG 导出失败：" + e.message); }
          }}>
            <Download size={20} />
            <b>矢量 SVG</b>
            <small>可无限放大 · 矢量图形</small>
          </button>
          <button className="export-card" onClick={() => downloadBlob("BetterAA-视图配置.json", "application/json;charset=utf-8", JSON.stringify({ kind: "view", app: "BetterAA", snapshot: { updated: data?.updated, version: data?.version }, config: nonPrivateViewConfig() }, null, 2))}>
            <Download size={20} />
            <b>导出视图 JSON</b>
            <small>非私密视图 · 无价格无密钥</small>
          </button>
          <button className="export-card" onClick={() => fileRef.current?.click()}>
            <Upload size={20} />
            <b>导入 JSON</b>
            <small>统一 v1 / 旧版视图</small>
          </button>
          <button className="export-card wide" onClick={() => onOpenPricing?.()}>
            <Download size={20} />
            <b>完整套餐配置（v1）</b>
            <small>含套餐与实付价格，请在「我的套餐」确认后导出</small>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const txt = await f.text();
              setImportText(txt);
              routeImport(txt);
            }}
          />
        </div>
        <textarea
          className="code-area"
          rows={4}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder='粘贴统一 v1 配置或旧版平铺视图 JSON…'
          spellCheck={false}
        />
        {importText.trim() && (
          <button className="btn secondary full" onClick={() => routeImport(importText)}><Check size={15} /> 在「我的套餐」中校验并预览</button>
        )}
      </div>
    </div>
  );
}

const QUICK_EXAMPLES = [
  "费用 1 美元以内、10 分钟以内、指数 40 以上",
  "只看 GPT 全档位",
  "Claude 开放权重，指数 50 以上",
  "预算 4 美元内 GPT-6.3 Astra high xhigh",
  "只看最新一代且开放权重，指数 45 以上",
];

export function QuickFilterPanel({ s, setS, models, notify }) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState("rule");
  const [candidate, setCandidate] = useState(null);
  const [preview, setPreview] = useState(null);
  const [err, setErr] = useState("");

  const [providerId, setProviderId] = useState("openai");
  const provider = AI_PROVIDERS.find((p) => p.id === providerId) || AI_PROVIDERS[0];
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl);
  const [modelName, setModelName] = useState(provider.defaultModel);
  const [apiKey, setApiKey] = useState("");
  const [prompt, setPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [aiErr, setAiErr] = useState("");

  const scope = useMemo(() => buildAiScope(models, s), [models, s]);

  const runLocalPreview = (input) => {
    setErr("");
    setCandidate(null);
    setPreview(null);
    try {
      const next = parsePastedConfig(input, models);
      setCandidate(next);
      setPreview(previewConfigPatch(s, next, models));
    } catch (e) {
      setErr(e.message || "解析失败，原视图未改动");
    }
  };

  const applyCandidate = (next, msg) => {
    setS(next);
    setCandidate(null);
    setPreview(null);
    setAiResult(null);
    notify?.(msg || "筛选已应用");
  };

  return (
    <div className="quick-filter-panel">
      <div className="segmented two">
        <button className={mode === "rule" ? "active" : ""} onClick={() => setMode("rule")}><Wand2 size={14} /> 快捷筛选（本地规则）</button>
        <button className={mode === "ai" ? "active" : ""} onClick={() => setMode("ai")}><Sparkles size={14} /> 可选真实 AI</button>
      </div>

      <div className="info-banner soft">
        “快捷筛选”与“数据分析”始终离线可用、无需任何密钥。AI 不会代替本地功能，也不会暗示使用 ChatGPT 订阅。
      </div>

      {mode === "rule" && (
        <div className="panel-section">
          <p className="muted-text">用自然语言或 JSON 描述条件。粘贴 JSON 时会校验字段、枚举、数值范围和型号，并在应用前展示前后对比。</p>
          <textarea
            className="code-area"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='例如：费用 1 美元以内、10 分钟以内、指数 40 以上；或粘贴 {"families":["GPT"],"efforts":["high"]}'
            spellCheck={false}
            aria-label="快捷筛选输入"
          />
          <div className="chip-cloud quick-examples">
            {QUICK_EXAMPLES.map((ex) => <button key={ex} className="choice-chip small" onClick={() => { setText(ex); runLocalPreview(ex); }}>{ex}</button>)}
          </div>
          <div className="btn-row wrap">
            <button className="btn primary grow" onClick={() => runLocalPreview(text)}>解析并预览</button>
            <button className="btn ghost" onClick={() => { setText(""); setCandidate(null); setPreview(null); setErr(""); }}>清空</button>
          </div>

          {err && <div className="info-banner error"><AlertTriangle size={15} /> {err}（当前视图保持不变）</div>}
          {preview && candidate && (
            <div className="preview-card">
              <div className="preview-stats">
                <div><small>匹配配置</small><b>{preview.beforeCount} → <em>{preview.afterCount}</em></b></div>
                <div><small>帕累托前沿</small><b>{preview.beforeEdge} → <em>{preview.afterEdge}</em></b></div>
              </div>
              <ul className="preview-changes">
                {preview.changed.slice(0, 8).map((c, i) => <li key={i}>{c}</li>)}
              </ul>
              <div className="btn-row">
                <button className="btn primary grow" onClick={() => applyCandidate(candidate)}>确认应用</button>
                <button className="btn ghost" onClick={() => { setCandidate(null); setPreview(null); }}>取消</button>
              </div>
            </div>
          )}
        </div>
      )}

      {mode === "ai" && (
        <div className="panel-section">
          <div className={"ai-status-banner" + (apiKey.trim() ? " connected" : "")}>
            <ShieldCheck size={17} />
            <div>
              <b>{apiKey.trim() ? "已在本页内存填写 Key（尚未发起请求）" : "未连接 · 未配置 API Key"}</b>
              <small>密钥仅保存在当前组件内存，不写入本地存储、不随链接或文件导出；刷新或关闭面板即清除。</small>
            </div>
          </div>

          <label className="field-row">
            <span>服务商</span>
            <select value={providerId} onChange={(e) => {
              const p = AI_PROVIDERS.find((x) => x.id === e.target.value);
              setProviderId(p.id);
              setBaseUrl(p.baseUrl);
              setModelName(p.defaultModel);
              setAiResult(null);
              setAiErr("");
            }}>
              {AI_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="field-row">
            <span>请求目标</span>
            <div className="readonly-endpoint mono">{baseUrl}/chat/completions</div>
          </label>
          <label className="field-row">
            <span>模型名称</span>
            <input value={modelName} onChange={(e) => setModelName(e.target.value)} list="ai-model-options" spellCheck={false} />
            <datalist id="ai-model-options">
              {provider.models.map((m) => <option key={m} value={m} />)}
            </datalist>
          </label>
          <label className="field-row">
            <span>API Key</span>
            <input type="password" autoComplete="off" value={apiKey} onChange={(e) => { setApiKey(e.target.value); setAiResult(null); }} placeholder="sk-...（仅内存，默认不保存）" />
          </label>

          <div className="ai-disclosure">
            <p><b>发送数据范围：</b>{scope.dataScope}，以及当前视图配置字段。不上传页面其他隐私信息。</p>
            <p><b>费用承担方：</b>请求直接由浏览器发往上方官方地址，费用由你的 {provider.label} 账户承担，与 ChatGPT 订阅无关。</p>
          </div>

          <textarea
            className="code-area"
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="你的需求，例如：帮我找 1 美元以内、10 分钟以内 GPT 和 Claude 的高分模型"
          />

          {aiErr && <div className="info-banner error"><AlertTriangle size={15} /> {aiErr}<small>本地筛选、榜单和分析仍可正常使用，没有任何付费回退。</small></div>}

          {aiResult && (
            <div className="preview-card">
              <b>{aiResult.summary}</b>
              <div className="preview-stats top-gap-sm">
                <div><small>匹配配置</small><b>{aiResult.preview.beforeCount} → <em>{aiResult.preview.afterCount}</em></b></div>
                <div><small>帕累托前沿</small><b>{aiResult.preview.beforeEdge} → <em>{aiResult.preview.afterEdge}</em></b></div>
              </div>
              <ul className="preview-changes">
                {aiResult.preview.changed.slice(0, 8).map((c, i) => <li key={i}>{c}</li>)}
              </ul>
              <div className="btn-row">
                <button className="btn primary grow" onClick={() => applyCandidate(aiResult.next, "已应用 AI 建议的已校验配置")}>应用此配置</button>
                <button className="btn ghost" onClick={() => setAiResult(null)}>丢弃</button>
              </div>
            </div>
          )}

          <button
            className="btn primary full"
            disabled={aiBusy}
            onClick={async () => {
              setAiBusy(true);
              setAiErr("");
              setAiResult(null);
              try {
                const res = await callOptionalModel({
                  baseUrl,
                  apiKey,
                  model: modelName,
                  prompt: prompt || "根据当前数据给出更好的预算与分数选型视图",
                  currentConfig: s,
                  models,
                });
                setAiResult({ ...res, preview: previewConfigPatch(s, res.next, models) });
              } catch (e) {
                setAiErr(e.message || "模型调用失败");
              } finally {
                setAiBusy(false);
              }
            }}
          >
            <Send size={15} /> {aiBusy ? "请求模型中（30 秒超时）…" : "主动发送给模型并预览结果"}
          </button>
          <p className="muted-text center">只有你点击上方按钮才会发出模型请求。返回的配置必须通过本地严格校验并预览后才会应用。</p>
        </div>
      )}

      <div className="panel-section">
        <div className="section-head"><b>免密钥路径：复制数据与提示词</b></div>
        <p className="muted-text">复制当前匹配数据的精简摘要与提示词，粘贴到你已有的任意助手对话中，再把它返回的 JSON 粘贴到上方“快捷筛选”。</p>
        <button
          className="btn secondary full"
          onClick={async () => {
            const ok = await copyTextToClipboard(buildExternalPrompt(models, s));
            notify?.(ok ? "已复制数据摘要与提示词，可粘贴到外部助手" : "复制失败");
          }}
        >
          <Copy size={15} /> 复制当前数据 + 提示词（{scope.rows.length} 条摘要）
        </button>
      </div>
    </div>
  );
}
