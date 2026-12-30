import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  SlidersHorizontal,
  ListOrdered,
  Info,
  BarChart3,
  Share2,
  Sparkles,
  Sun,
  Moon,
  Search,
  X,
  RefreshCw,
  AlertTriangle,
  Crosshair,
  RotateCcw,
  LayoutGrid,
  Menu,
  GitCompare,
  ArrowLeftRight,
  Check,
  ExternalLink,
  Wallet,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import { Chart } from "./Chart";
import { Logo } from "./logos";
import { FloatingPanel } from "./FloatingPanel";
import { FilterPanel, FilterFooter, buildFilterChips } from "./panels/FilterPanel";
import { RankPanel } from "./panels/RankPanel";
import { DetailPanel } from "./panels/DetailPanel";
import { AnalysisPanel } from "./panels/AnalysisPanel";
import { AxisStylePanel, QuickFilterPanel, SharePanel } from "./panels/ToolsPanels";
import { PricingPanel } from "./panels/PricingPanel";
import {
  analyze,
  configure,
  currencySymbol,
  initial,
  isCostAxis,
  presets,
  select,
  toggle,
  uniq,
} from "./core";
import {
  DEFAULT_PROFILE,
  MODE_LABELS,
  applyPricing,
  candidatePool,
  cloneProfile,
  summarizePricing,
} from "./pricing";
import { decodeShareState } from "./exportUtils";
import {
  formatFullTime,
  formatSnapshotTime,
  useDataLoader,
} from "./useDataLoader";

const SNAP_KEY = "betteraa.localSnapshots.v1";
const PROFILE_KEY = "betteraa.profile.v1";

function readStoredProfile() {
  try {
    const obj = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    if (obj && obj.version === 1 && typeof obj.currency === "string" && Array.isArray(obj.plans) && obj.plans.length <= 3) {
      return { ...cloneProfile(DEFAULT_PROFILE), ...obj };
    }
  } catch { /* ignore */ }
  return cloneProfile(DEFAULT_PROFILE);
}

function storeProfile(profile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch { /* private mode */ }
}

const FILTER_KEYS = [
  "providers", "families", "subFamilies", "models", "efforts", "modelEfforts",
  "hidden", "query", "minScore", "maxCost", "maxTime", "only", "open", "latestOnly",
];

const PANEL_META = {
  filter: { title: "分层筛选", icon: SlidersHorizontal, width: 410 },
  rank: { title: "配置榜单", icon: ListOrdered, width: 430 },
  detail: { title: "型号详情与档位对比", icon: Crosshair, width: 470 },
  analysis: { title: "数据分析", icon: BarChart3, width: 440 },
  style: { title: "坐标轴与连线样式", icon: ArrowLeftRight, width: 410 },
  share: { title: "视图、分享与导出", icon: Share2, width: 420 },
  pricing: { title: "我的套餐与计价", icon: Wallet, width: 520 },
  ai: { title: "快捷筛选", icon: Sparkles, width: 440 },
  info: { title: "数据来源与计算口径", icon: Info, width: 430 },
  menu: { title: "更多工具", icon: Menu, width: 360 },
};

function readSnapshots() {
  try {
    const arr = JSON.parse(localStorage.getItem(SNAP_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function storeSnapshots(list) {
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // Quota exceeded or private mode: keep in memory only.
  }
}

function App() {
  const { data, status, source, networkStale, lastError, retry } = useDataLoader();
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("betteraa.theme") || "light"; } catch { return "light"; }
  });
  const [s, setStateRaw] = useState(() => JSON.parse(JSON.stringify(initial)));
  const [profile, setProfileState] = useState(readStoredProfile);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [externalImport, setExternalImport] = useState(null);
  const [pricingTab, setPricingTab] = useState(null);
  const historyRef = useRef([]);
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const [compareIds, setCompareIds] = useState([]);
  const [openSet, setOpenSet] = useState(() => new Set());
  const [mobilePanel, setMobilePanel] = useState(null);
  const [detent, setDetent] = useState("half");
  const [command, setCommand] = useState(null);
  const [obstacleVersion, setObstacleVersion] = useState(0);
  const [toast, setToast] = useState("");
  const [shareNotice, setShareNotice] = useState("");
  const [snapshots, setSnapshots] = useState(readSnapshots);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 760);
  const handledHash = useRef("");
  const cameraSavedRef = useRef(false);
  const searchRef = useRef(null);
  const toastTimer = useRef(null);
  const tempPlanFallbackRef = useRef(false);

  const models = data?.models || [];
  const pricedModels = useMemo(() => applyPricing(models, profile), [models, profile]);
  const candidateModels = useMemo(() => candidatePool(pricedModels), [pricedModels]);
  const analysis = useMemo(() => analyze(candidateModels, s), [candidateModels, s]);
  const pricingStats = useMemo(() => summarizePricing(select(pricedModels, s), profile), [pricedModels, s, profile]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("betteraa.theme", theme); } catch { /* ignore */ }
  }, [theme]);

  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth < 760);
      setObstacleVersion((v) => v + 1);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Auto-keep a local copy of each distinct daily snapshot so future visits can diff real history.
  useEffect(() => {
    if (!data?.updated || !Array.isArray(data.models)) return;
    setSnapshots((prev) => {
      if (prev.some((x) => x.updated === data.updated)) return prev;
      const entry = {
        id: data.updated,
        updated: data.updated,
        version: data.version,
        modelsCount: data.models.length,
        savedAt: Date.now(),
        snapshot: { updated: data.updated, version: data.version, models: data.models },
      };
      const next = [entry, ...prev.filter((x) => x.id !== entry.id)].slice(0, 12);
      storeSnapshots(next);
      return next;
    });
  }, [data]);

  const bumpObstacles = useCallback(() => {
    requestAnimationFrame(() => setObstacleVersion((v) => v + 1));
    setTimeout(() => setObstacleVersion((v) => v + 1), 80);
  }, []);

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  }, []);

  const setS = useCallback((patch, opts = {}) => {
    setStateRaw((prev) => {
      const nextPatch = typeof patch === "function" ? patch(prev) : patch;
      const merged = { ...prev, ...nextPatch };
      if (!opts.noHistory) {
        historyRef.current = [...historyRef.current.slice(-29), { s: prev, profile: profileRef.current }];
      }
      return merged;
    });
  }, []);

  const applyProfile = useCallback((nextProfile, nextS, opts = {}) => {
    tempPlanFallbackRef.current = false;
    const cleanProfile = cloneProfile(nextProfile);
    historyRef.current = [...historyRef.current.slice(-29), { s, profile }];
    setStateRaw({ ...nextS });
    setProfileState(cleanProfile);
    profileRef.current = cleanProfile;
    if (opts.persist !== false) storeProfile(cleanProfile);
    if (opts.label) notify(opts.label);
  }, [s, profile, notify]);

  const changePricingMode = useCallback((mode) => {
    tempPlanFallbackRef.current = false;
    const nextProfile = { ...cloneProfile(profile), pricing: mode };
    const nextS = { ...s };
    let conflictNote = "";
    if (mode === "api" && isCostAxis(nextS.x) && isCostAxis(nextS.y)) {
      if (nextS.x === "cost") nextS.y = "score";
      else if (nextS.y === "cost") nextS.x = "score";
      else nextS.y = "score";
      conflictNote = "；当前费用与 API 原价口径重复，另一轴已切为智能指数";
    }
    historyRef.current = [...historyRef.current.slice(-29), { s, profile }];
    setStateRaw(nextS);
    setProfileState(nextProfile);
    profileRef.current = nextProfile;
    storeProfile(nextProfile);
    notify(`已切换为${MODE_LABELS[mode]}：预算阈值与当前费用单位现按 ${nextProfile.currency}/任务 计算${conflictNote}`);
  }, [s, profile, notify]);

  const changeUnmatched = useCallback((unmatched) => {
    tempPlanFallbackRef.current = false;
    const next = { ...cloneProfile(profile), unmatched };
    historyRef.current = [...historyRef.current.slice(-29), { s, profile }];
    setProfileState(next);
    profileRef.current = next;
    storeProfile(next);
    notify(unmatched === "hide" ? "未配套餐模型已隐藏：已从图、榜单、推荐、前沿、计数与 CSV 剔除" : "未配套餐模型已恢复按 API 原价显示");
  }, [s, profile, notify]);

  const undo = useCallback(() => {
    const prev = historyRef.current.pop();
    if (prev) {
      const prevS = prev.s || prev;
      const prevP = prev.profile || profileRef.current;
      tempPlanFallbackRef.current = false;
      profileRef.current = prevP;
      setStateRaw(prevS);
      setProfileState(prevP);
      storeProfile(prevP);
      notify("已撤销上次筛选/套餐变更");
    } else {
      notify("没有可撤销的变更记录");
    }
  }, [notify]);

  const clearFilters = useCallback((resetViewToo = false) => {
    const keep = {};
    for (const [k, v] of Object.entries(s)) {
      if (!FILTER_KEYS.includes(k) && !(resetViewToo && ["x", "y", "log"].includes(k))) keep[k] = v;
    }
    setS({ ...JSON.parse(JSON.stringify(initial)), ...keep });
  }, [s, setS]);

  const isOpen = (key) => (isMobile ? mobilePanel === key : openSet.has(key));

  const openPanel = (key, opts = {}) => {
    if (isMobile) {
      setMobilePanel(key);
      setDetent(opts.detent || (key === "pricing" ? "full" : "half"));
      if (key === "menu") setDetent("half");
      bumpObstacles();
    } else {
      setOpenSet((prev) => new Set([...prev, key]));
      bumpObstacles();
    }
  };

  const closePanel = (key) => {
    if (isMobile) {
      if (mobilePanel === key) setMobilePanel(null);
    } else {
      setOpenSet((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
    bumpObstacles();
    const remainingMobile = mobilePanel && mobilePanel !== key;
    const remainingDesktop = [...openSet].filter((k) => k !== key);
    if (!remainingMobile && !remainingDesktop.length && cameraSavedRef.current) {
      cameraSavedRef.current = false;
      issueCommand({ type: "restore" });
    }
  };

  const togglePanel = (key) => {
    if (isMobile && mobilePanel === "menu" && key !== "menu") {
      setMobilePanel(null);
    }
    if (isOpen(key)) closePanel(key);
    else openPanel(key);
  };

  const closeAllPanels = useCallback(() => {
    setMobilePanel(null);
    setOpenSet(new Set());
    bumpObstacles();
    if (cameraSavedRef.current) {
      cameraSavedRef.current = false;
      setCommand({ type: "restore", nonce: Date.now() + Math.random() });
    }
  }, [bumpObstacles]);

  const issueCommand = (cmd) => setCommand({ ...cmd, nonce: Date.now() + Math.random() });

  // Apply share link hash once snapshot models are available.
  useEffect(() => {
    if (!models.length) return;
    const hash = window.location.hash || "";
    if (!hash || hash === handledHash.current) return;
    try {
      const decoded = decodeShareState(hash, models);
      if (!decoded) return;
      handledHash.current = hash;
      if (decoded.usesPlan) {
        const tempProfile = { ...cloneProfile(profileRef.current), currency: "USD", usdToCurrency: 1, pricing: "api", unmatched: "api" };
        tempPlanFallbackRef.current = true;
        profileRef.current = tempProfile;
        setProfileState(tempProfile);
        setStateRaw({ ...decoded.s, maxCost: "" });
        setShareNotice("该分享链接依赖发送方本地套餐：已暂按 API 原价（USD）显示并暂停原套餐费用预算阈值，不会改动你本机已存套餐。如需复现对方实付费用，请让对方在「我的套餐 → 导出配置」单独发送完整配置文件后导入。");
      } else {
        if (tempPlanFallbackRef.current) {
          const stored = readStoredProfile();
          tempPlanFallbackRef.current = false;
          profileRef.current = stored;
          setProfileState(stored);
        }
        setS(decoded.s);
      }
      if (decoded.selectedId && models.some((m) => m.id === decoded.selectedId)) {
        setSelectedId(decoded.selectedId);
        setTimeout(() => issueCommand({ type: "ensureVisible", id: decoded.selectedId }), 150);
      }
      if (!decoded.usesPlan && decoded.updated) {
        if (decoded.updated !== data.updated) {
          setShareNotice(`该分享链接创建于快照 ${formatFullTime(decoded.updated)}，当前接口快照为 ${formatFullTime(data.updated)}。已跟随最新数据打开，筛选与轴配置保持一致（历史数值不承诺还原）。`);
        } else {
          setShareNotice(`已载入分享视图，快照日期一致：${formatFullTime(data.updated)}。`);
        }
      } else if (!decoded.usesPlan) {
        setShareNotice("已载入分享视图，默认跟随当前最新数据。");
      }
    } catch (e) {
      setShareNotice("分享链接解析失败：" + (e.message || "格式无效") + "，已保留默认视图。");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models.length > 0, data?.updated]);

  // Global keyboard shortcuts: Esc closes, '/' focuses search, 'f' filters, 'r' rank.
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "Escape") {
        if (isMobile && mobilePanel) closeAllPanels();
        else if (openSet.size) closeAllPanels();
      } else if (!typing && e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (!typing && (e.key === "f" || e.key === "F") && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        togglePanel("filter");
      } else if (!typing && (e.key === "r" || e.key === "R") && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        togglePanel("rank");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const handleSelect = (id, opts = {}) => {
    setSelectedId(id);
    if (!opts.quiet) {
      if (isMobile) {
        setMobilePanel("detail");
        setDetent("half");
        bumpObstacles();
        setTimeout(() => issueCommand({ type: "ensureVisible", id }), 90);
      } else {
        setOpenSet((prev) => new Set([...prev, "detail"]));
        bumpObstacles();
        setTimeout(() => issueCommand({ type: "ensureVisible", id }), 60);
      }
    }
  };

  const locateModel = (id, focus = false) => {
    const m = models.find((x) => x.id === id);
    if (!m) return;
    // If currently filtered out, still locate on chart via reference context or clear blocking filters only on request.
    issueCommand({ type: focus ? "locate" : "ensureVisible", id, boost: focus ? 1.8 : 1 });
  };

  const togglePin = (id) => {
    setS({ pinned: toggle(s.pinned, id) }, { noHistory: true });
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) {
        notify("并排对比最多同时比较 6 个配置");
        return prev;
      }
      return [...prev, id];
    });
  };

  const selectedModel = useMemo(
    () => pricedModels.find((m) => m.id === selectedId) || null,
    [pricedModels, selectedId],
  );

  const activeChips = useMemo(() => buildFilterChips(s, candidateModels, profile.currency), [s, candidateModels, profile.currency]);
  const activeFilterCount = activeChips.length;

  const applyPreset = (key) => {
    setS(presets(models, key));
    setSelectedId(null);
    issueCommand({ type: "reset" });
    notify({ all: "已切换：全量浏览", frontier: "已切换：仅前沿", gpt: "已切换：GPT 全系列全档位", budget: `已切换：预算内最优（≤${currencySymbol(profile.currency)}1 · ≤10分钟 · ≥40分）` }[key]);
  };

  const stale = data?.sync === "stale";
  const is4k = typeof window !== "undefined" && window.innerWidth >= 2500;

  const panelContent = (key) => {
    switch (key) {
      case "filter":
        return (
          <FilterPanel
            s={s}
            setS={setS}
            models={candidateModels}
            analysis={analysis}
            resetFilters={() => clearFilters(true)}
            clearLevelFilters={() => clearFilters(false)}
            currency={profile.currency}
          />
        );
      case "rank":
        return (
          <RankPanel
            s={s}
            setS={setS}
            analysis={analysis}
            selectedId={selectedId}
            onSelect={handleSelect}
            onLocate={(id) => locateModel(id, false)}
            onOpenDetail={(id) => { setSelectedId(id); openPanel("detail"); }}
            compareIds={compareIds}
            onToggleCompare={toggleCompare}
            onTogglePin={togglePin}
            currency={profile.currency}
            pricing={profile.pricing}
          />
        );
      case "detail":
        return (
          <DetailPanel
            model={selectedModel}
            allModels={candidateModels}
            data={data}
            s={s}
            setS={setS}
            onSelect={(id) => setSelectedId(id)}
            onLocate={(id) => locateModel(id, false)}
            compareIds={compareIds}
            onToggleCompare={toggleCompare}
            onTogglePin={togglePin}
            currency={profile.currency}
            pricing={profile.pricing}
          />
        );
      case "analysis":
        return (
          <AnalysisPanel
            models={candidateModels}
            currency={profile.currency}
            data={data}
            s={s}
            setS={setS}
            selectedId={selectedId}
            onSelect={(id) => setSelectedId(id)}
            onLocate={(id) => locateModel(id, false)}
            snapshots={snapshots}
            onSaveSnapshot={() => {
              const entry = {
                id: data.updated,
                updated: data.updated,
                version: data.version,
                modelsCount: data.models.length,
                savedAt: Date.now(),
                snapshot: { updated: data.updated, version: data.version, models: data.models },
              };
              setSnapshots((prev) => {
                const next = [entry, ...prev.filter((x) => x.id !== entry.id)].slice(0, 12);
                storeSnapshots(next);
                return next;
              });
            }}
            onImportSnapshot={(obj) => {
              const list = Array.isArray(obj) ? obj : obj?.models;
              if (!Array.isArray(list) || !list.length || !list[0]?.id)
                throw Error("文件内未找到有效的 models 数组");
              const updated = obj.updated || new Date().toISOString();
              const entry = {
                id: updated + "-" + Date.now(),
                updated,
                version: obj.version || "导入",
                modelsCount: list.length,
                savedAt: Date.now(),
                snapshot: { updated, version: obj.version || "导入", models: list },
              };
              setSnapshots((prev) => {
                const next = [entry, ...prev].slice(0, 12);
                storeSnapshots(next);
                return next;
              });
            }}
            onDeleteSnapshot={(id) => {
              setSnapshots((prev) => {
                const next = prev.filter((x) => x.id !== id);
                storeSnapshots(next);
                return next;
              });
            }}
          />
        );
      case "style":
        return <AxisStylePanel s={s} setS={setS} currency={profile.currency} pricing={profile.pricing} notify={notify} />;
      case "share":
        return (
          <SharePanel
            s={s}
            setS={setS}
            allModels={candidateModels}
            data={data}
            analysis={analysis}
            selectedId={selectedId}
            notify={notify}
            profile={profile}
            onOpenPricing={() => openPanel("pricing")}
            onImportAnyText={(text) => {
              setExternalImport({ text, nonce: Date.now() + Math.random() });
              openPanel("pricing");
            }}
          />
        );
      case "pricing":
        return (
          <PricingPanel
            models={models}
            pricedModels={pricedModels}
            profile={profile}
            s={s}
            setS={setS}
            applyProfile={applyProfile}
            changePricingMode={changePricingMode}
            changeUnmatched={changeUnmatched}
            undo={undo}
            notify={notify}
            externalImport={externalImport}
            onExternalImportConsumed={() => setExternalImport(null)}
            initialTab={pricingTab}
            onInitialTabConsumed={() => setPricingTab(null)}
            onPreviewExpand={() => {
              if (isMobile) {
                setDetent("full");
                bumpObstacles();
              }
            }}
          />
        );
      case "ai":
        return <QuickFilterPanel s={s} setS={setS} models={candidateModels} notify={notify} />;
      case "info":
        return <InfoContent data={data} source={source} status={status} onRetry={retry} />;
      case "menu":
        return (
          <div className="more-menu-grid">
            {[
              ["pricing", "我的套餐", Wallet],
              ["style", "坐标与线型", ArrowLeftRight],
              ["ai", "快捷筛选 / AI", Sparkles],
              ["share", "分享与导出", Share2],
              ["info", "数据与口径", Info],
            ].map(([k, label, Icon]) => (
              <button key={k} className="more-menu-item" onClick={() => { setMobilePanel(k); setDetent("half"); bumpObstacles(); }}>
                <Icon size={22} />
                <span>{label}</span>
              </button>
            ))}
            <button className="more-menu-item" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <Sun size={22} /> : <Moon size={22} />}
              <span>{theme === "dark" ? "切换浅色" : "切换深色"}</span>
            </button>
            <button className="more-menu-item" onClick={() => { setMobilePanel(null); issueCommand({ type: "reset" }); }}>
              <RotateCcw size={22} />
              <span>还原全图</span>
            </button>
          </div>
        );
      default:
        return null;
    }
  };

  const panelPreferred = (key) => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (key === "filter") return { x: 20, y: 132 };
    if (key === "rank") return { x: W - 446, y: 80 };
    if (key === "detail") return { x: W - 500, y: 82 };
    if (key === "analysis") return { x: Math.round(W * 0.5 - 220), y: 100 };
    return { x: W - (PANEL_META[key]?.width || 400) - 24, y: 90 };
  };

  if (status === "loading" && !data) {
    return (
      <div className={"boot-screen " + theme} data-theme={theme}>
        <div className="boot-mark"><Logo family="GPT" size={38} /></div>
        <h1>BetterAA · AA Lens</h1>
        <p>正在从同源接口读取最新模型快照…</p>
      </div>
    );
  }

  if (status === "error" && !data) {
    return (
      <div className="boot-screen error-screen" data-theme={theme}>
        <AlertTriangle size={36} />
        <h1>模型数据读取失败</h1>
        <p>无法获取同源 <code>/models.json</code>：{lastError || "网络异常"}。不会触发任何抓取任务。</p>
        <button className="btn primary" onClick={retry}><RefreshCw size={15} /> 重新加载数据</button>
      </div>
    );
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <Chart
        s={s}
        set={(patch) => setS(patch, { noHistory: true })}
        models={candidateModels}
        analysis={analysis}
        selectedId={selectedId}
        hoveredId={hoveredId}
        onSelect={handleSelect}
        onOpenDetail={(id) => { setSelectedId(id); openPanel("detail"); }}
        onHover={setHoveredId}
        compareIds={compareIds}
        command={command}
        obstacleVersion={`${obstacleVersion}:${mobilePanel || ""}:${detent}:${openSet.size}`}
        dataVersion={data?.version || ""}
        dark={theme === "dark"}
        onResetFilters={() => { clearFilters(true); issueCommand({ type: "reset" }); }}
        onUndo={undo}
        currency={profile.currency}
        pricing={profile.pricing}
        pricingStats={pricingStats}
        onOpenPricing={() => openPanel("pricing")}
      />

      {/* Top-left brand, search and presets */}
      <div className="top-left-cluster" data-obstacle="topLeft">
        <div className="brand-bar glass-card">
          <div className="brand-lockup" onClick={() => applyPreset("all")} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && applyPreset("all")} title="BetterAA · 返回全量视图">
            <span className="brand-glyph">AA</span>
            <span className="brand-text">
              <b>BetterAA</b>
              {!isMobile && <small>AA Lens 画布</small>}
            </span>
            {!isMobile && data?.version && <span className="ver-chip">v{data.version}</span>}
          </div>
          <div className="search-box">
            <Search size={15} />
            <input
              ref={searchRef}
              value={s.query}
              onChange={(e) => setS({ query: e.target.value }, { noHistory: true })}
              placeholder={isMobile ? "搜索型号…" : "搜索型号、厂商、系列…（/）"}
              aria-label="全局型号搜索"
            />
            {s.query && <button className="icon-btn tiny" onClick={() => setS({ query: "" }, { noHistory: true })} aria-label="清空搜索"><X size={14} /></button>}
          </div>
          {isMobile && (
            <button className="m-share-btn" onClick={() => openPanel("share")} aria-label="打开分享导出" title="分享与导出">
              <Share2 size={17} />
            </button>
          )}
        </div>

        <div className="preset-strip glass-card" data-obstacle="presetStrip" role="group" aria-label="视图预设">
          {[
            ["all", "全量"],
            ["frontier", "仅前沿"],
            ["gpt", "GPT 全档位"],
            ["budget", `预算 ≤${currencySymbol(profile.currency)}1`],
          ].map(([k, label]) => {
            const active = isPresetActive(s, k);
            return (
              <button key={k} className={active ? "active" : ""} onClick={() => applyPreset(k)}>{label}</button>
            );
          })}
          {isMobile && (
            <button className={"plan-strip-btn" + (profile.pricing !== "api" ? " active" : "")} onClick={() => openPanel("pricing")} aria-label="打开我的套餐">
              <Wallet size={12} /> 套餐
            </button>
          )}
          {!isMobile && (
            <>
              <span className="strip-divider" />
              <button className={"swap-inline" + (s.log ? " active-log" : "")} onClick={() => setS({ log: !s.log })} title="切换费用对数/线性">
                费用{s.log ? "对数" : "线性"}
              </button>
              <button className="swap-inline" onClick={() => setS({ x: s.y, y: s.x })} title="交换横纵轴">
                <ArrowLeftRight size={13} /> 换轴
              </button>
            </>
          )}
        </div>

        {activeChips.length > 0 && !isMobile && (
          <div className="active-chips-bar glass-card" data-obstacle="activeChips">
            {activeChips.slice(0, 7).map((c) => (
              <button key={c.key} className="filter-chip-x" onClick={() => setS(c.patch)} title="移除此条件">
                <span className="ellipsis">{c.label}</span> <X size={12} />
              </button>
            ))}
            {activeChips.length > 7 && <span className="more-chips">+{activeChips.length - 7}</span>}
            <button className="clear-chips-btn" onClick={() => clearFilters(false)}>清空筛选</button>
          </div>
        )}
      </div>

      {/* Top-right desktop dock */}
      {!isMobile && (
        <nav className="top-right-dock glass-card" data-obstacle="topRightDock" aria-label="主工具栏">
          {[
            ["filter", "筛选", SlidersHorizontal],
            ["rank", "榜单", ListOrdered],
            ["detail", "详情", Crosshair],
            ["analysis", "数据分析", BarChart3],
            ["ai", "快捷筛选", Sparkles],
            ["style", "轴与连线", ArrowLeftRight],
            ["share", "分享导出", Share2],
            ["pricing", "我的套餐", Wallet],
          ].map(([key, label, Icon]) => (
            <button
              key={key}
              className={"dock-btn" + (isOpen(key) ? " active" : "")}
              onClick={() => togglePanel(key)}
              title={`打开${label}`}
            >
              <Icon size={16} />
              <span>{label}</span>
              {key === "filter" && activeFilterCount > 0 && <em className="count-badge">{activeFilterCount}</em>}
              {key === "detail" && selectedId && <i className="sel-dot" />}
            </button>
          ))}
          <span className="dock-sep" />
          <button className="dock-btn icon-only" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title={theme === "dark" ? "切换浅色主题" : "切换深色主题"} aria-label="切换深浅色主题">
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            className={"source-pill" + (stale || networkStale ? " stale" : "")}
            onClick={() => openPanel("info")}
            title="数据状态与来源说明"
          >
            <i className={"status-dot " + (stale || networkStale ? "warn" : "ok")} />
            {stale ? "可能过期" : networkStale ? "离线缓存" : source === "kv" ? "云端最新" : "数据最新"}
          </button>
        </nav>
      )}

      {/* Mobile share shortcut sits inside the brand bar; bottom dock covers the rest. */}

      {/* Status banners */}
      <div className="status-banner-stack" data-obstacle="statusBanner">
        {(stale || networkStale) && (
          <div className="stale-banner glass-card" role="status">
            <AlertTriangle size={15} />
            <span>
              <b>{networkStale ? "网络读取失败，已保留上次可用数据" : "数据可能过期"}</b>
              {" · 快照时间 "}{formatFullTime(data?.updated)}
            </span>
            <button onClick={retry}><RefreshCw size={13} /> 重试</button>
          </div>
        )}
        {shareNotice && (
          <div className="share-notice glass-card" role="status">
            <Info size={14} />
            <span>{shareNotice}</span>
            <button className="icon-btn tiny" onClick={() => setShareNotice("")} aria-label="关闭提示"><X size={13} /></button>
          </div>
        )}
      </div>

      {/* Canvas bottom stats & provenance */}
      {!isMobile && (
        <div className="canvas-caption glass-card" data-obstacle="caption">
          <span>候选 <b>{candidateModels.length}</b> 条{pricingStats.hidden > 0 ? `（隐藏 ${pricingStats.hidden}）` : ""} · 匹配 <b>{analysis.matched.length}</b> · 入图 <b>{analysis.points.length}</b> · 前沿 <b>{analysis.edge.length}</b></span>
          <i />
          <button onClick={() => openPanel("info")} title="查看数据口径与来源">快照 {formatSnapshotTime(data?.updated)} · 独立项目</button>
        </div>
      )}

      {!isMobile && (
        <button
          type="button"
          className={"plan-axis-entry glass-card" + (profile.pricing !== "api" ? " plan-active" : "")}
          data-obstacle="planEntry"
          onClick={() => openPanel("pricing")}
          title="配置套餐、计价模式与未覆盖模型策略"
        >
          <Wallet size={14} />
          <span>我的套餐 · {MODE_LABELS[profile.pricing]}</span>
          {profile.pricing !== "api" && <em>{currencySymbol(profile.currency)}</em>}
        </button>
      )}

      {isMobile && (stale || networkStale) && (
        <div className="mobile-stale-badge">{(networkStale ? "离线缓存" : "数据可能过期")}</div>
      )}

      {/* Compare tray */}
      {compareIds.length > 0 && (
        <div className="compare-tray glass-card" data-obstacle="compareTray">
          <GitCompare size={15} />
          <span>对比 {compareIds.length}/6</span>
          <div className="tray-logos">
            {compareIds.slice(0, 4).map((id) => {
              const m = models.find((x) => x.id === id);
              return m ? <Logo key={id} model={m} size={20} /> : null;
            })}
          </div>
          <button className="btn primary small-btn" onClick={() => { if (!selectedId) setSelectedId(compareIds[0]); openPanel("detail"); }}>并排查看</button>
          <button className="icon-btn small" onClick={() => setCompareIds([])} aria-label="清空对比"><X size={14} /></button>
        </div>
      )}

      {/* Floating panels */}
      {!isMobile && [...openSet].map((key) => {
        const meta = PANEL_META[key];
        const width = is4k ? (key === "detail" ? 880 : key === "rank" ? 820 : meta.width + 320) : meta.width;
        return (
          <FloatingPanel
            key={key}
            panelKey={key}
            title={meta.title}
            icon={meta.icon}
            subtitle={subtitleFor(key, analysis, selectedModel, profile)}
            width={width}
            defaultHeight={key === "detail" ? 680 : 600}
            preferred={panelPreferred(key)}
            onClose={() => closePanel(key)}
            onGeometryChange={bumpObstacles}
            footer={key === "filter" ? (
              <FilterFooter
                resetFilters={() => clearFilters(true)}
                clearLevelFilters={() => clearFilters(false)}
                close={() => closePanel("filter")}
                analysis={analysis}
              />
            ) : null}
          >
            {panelContent(key)}
          </FloatingPanel>
        );
      })}

      {/* Mobile bottom sheet */}
      {isMobile && mobilePanel && (
        <FloatingPanel
          key={mobilePanel}
          mobile
          panelKey={mobilePanel}
          title={PANEL_META[mobilePanel]?.title}
          icon={PANEL_META[mobilePanel]?.icon}
          subtitle={subtitleFor(mobilePanel, analysis, selectedModel, profile)}
          detent={detent}
          setDetent={(d) => { setDetent(d); bumpObstacles(); }}
          onClose={() => closePanel(mobilePanel)}
          footer={mobilePanel === "filter" ? (
            <FilterFooter
              mobile
              resetFilters={() => clearFilters(true)}
              clearLevelFilters={() => clearFilters(false)}
              close={() => closePanel("filter")}
              analysis={analysis}
            />
          ) : null}
        >
          {panelContent(mobilePanel)}
        </FloatingPanel>
      )}

      {/* Mobile bottom navigation dock */}
      {isMobile && (
        <nav className="mobile-bottom-dock glass-card" data-obstacle="mobileDock" aria-label="移动端底部导航">
          {[
            ["filter", "筛选", SlidersHorizontal],
            ["rank", "榜单", ListOrdered],
            ["detail", "详情", Crosshair],
            ["analysis", "分析", BarChart3],
            ["menu", "更多", LayoutGrid],
          ].map(([key, label, Icon]) => {
            const active = mobilePanel === key || (key === "menu" && ["style", "ai", "share", "info", "pricing"].includes(mobilePanel));
            return (
              <button key={key} className={active ? "active" : ""} onClick={() => (active ? closePanel(key) : openPanel(key))} aria-label={`底部导航 ${label}`}>
                <span className="m-dock-icon">
                  <Icon size={20} />
                  {key === "filter" && activeFilterCount > 0 && <em className="count-badge">{activeFilterCount}</em>}
                  {key === "detail" && selectedId && <i className="sel-dot" />}
                </span>
                <small>{label}</small>
              </button>
            );
          })}
        </nav>
      )}

      {toast && <div className="toast" data-obstacle="toast" role="status" title={toast}>{toast}</div>}
    </div>
  );
}

function subtitleFor(key, analysis, selectedModel, profile) {
  if (key === "filter") return `匹配 ${analysis.matched.length} · 入图 ${analysis.points.length} · 前沿 ${analysis.edge.length}`;
  if (key === "rank") return `排序与定位实时联动 · 未入图 ${analysis.excluded} 条可查`;
  if (key === "detail") return selectedModel ? selectedModel.name : "点击散点或榜单行查看";
  if (key === "style") return `X：费用/耗时/指数可选 · 对数跟随费用轴`;
  if (key === "pricing" && profile) return `${MODE_LABELS[profile.pricing]} · ${profile.currency} · 套餐 ${profile.plans.length}/3`;
  return null;
}

function isPresetActive(s, key) {
  if (key === "all") return !s.only && !s.families.length && !s.models.length && s.maxCost === "" && s.minScore === "";
  if (key === "frontier") return !!s.only && !s.families.length;
  if (key === "gpt") return s.families.includes("GPT") && s.families.length === 1 && !s.efforts.length;
  if (key === "budget") return String(s.maxCost) === "1" && String(s.maxTime) === "10";
  return false;
}

function InfoContent({ data, source, status, onRetry }) {
  return (
    <div className="info-content">
      <div className="panel-section">
        <div className="section-head"><b>BetterAA · AA Lens</b><span>独立可视化项目</span></div>
        <p className="muted-text">
          本项目基于 Artificial Analysis 公开评测数据进行可视化与选型分析，与 AA 官方无隶属关系。品牌色与原厂 Logo 仅用于标识模型归属。线上数据唯一来源为同源只读接口 <code>/models.json</code>。
        </p>
      </div>
      <div className="kv-grid">
        <div className="kv-item"><small>指数版本</small><span>v{data?.version || "—"}</span></div>
        <div className="kv-item"><small>采集状态 sync</small><span>{data?.sync || "本地内置快照"}</span></div>
        <div className="kv-item"><small>接口来源</small><span>{source === "kv" ? "云端 KV 快照" : source === "build" ? "构建随附快照" : source === "offline" ? "离线内置种子" : source || "首次加载中"}</span></div>
        <div className="kv-item"><small>采集计划</small><span>{data?.schedule || "—"}</span></div>
        <div className="kv-item wide"><small>快照最后成功更新时间（明确时区）</small><span>{formatFullTime(data?.updated)}</span></div>
        <div className="kv-item"><small>上游目录总数</small><span>{data?.total ?? "—"}</span></div>
        <div className="kv-item"><small>已收录有分数配置</small><span>{data?.models?.length ?? 0} 条</span></div>
      </div>
      <button className="btn secondary full" onClick={onRetry}><RefreshCw size={14} /> 重新读取同源接口（不触发抓取）</button>
      <div className="btn-row wrap">
        {data?.source && <a className="source-link" href={data.source} target="_blank" rel="noreferrer">AA 模型榜单 <ExternalLink size={12} /></a>}
        {data?.index && <a className="source-link" href={data.index} target="_blank" rel="noreferrer">AA 智能指数评测页 <ExternalLink size={12} /></a>}
      </div>

      <div className="panel-section">
        <div className="section-head"><b>更新与刷新策略</b></div>
        <ul className="bullet-list">
          <li>首次打开与标签页恢复可见时请求 <code>/models.json</code>（<code>cache: "no-cache"</code>）。</li>
          <li>常开页面在北京时间每天 08:15（00:15 UTC）复查；收到 <code>stale</code> 后每 15 分钟复查一次。</li>
          <li>并发请求合并为一个 Promise；刷新时保留当前筛选、轴设置和选中项。</li>
          <li><code>X-BetterAA-Source: kv</code> 或 <code>build</code> 都可能返回 HTTP 200；时效以 <code>sync</code> 字段判断。</li>
          <li>后续网络失败保留上次可用结果并显示“数据可能过期/网络异常”及快照时间，绝不使用请求时间冒充更新时间。</li>
        </ul>
      </div>

      <div className="panel-section">
        <div className="section-head"><b>指标与计算口径</b></div>
        <ul className="bullet-list">
          <li><b>score</b>：AA 智能指数（越高越好）；<b>time</b>：秒/任务（越低越好）。筛选中的耗时上限单位为分钟，内部换算为秒。</li>
          <li><b>三种费用口径</b>：<b>当前费用 cost</b> 随「API 原价 / 订阅用满 / 个人实际」计价模式变化；<b>API 原价费用 apiCost</b> 始终为 C×R 换算价；AA 原始 USD 成本永久保留、单独展示。包月价 P 为本币，公式 C×P/V 与 C×P/(V×u) 不再乘汇率 R；固定单价直接取 taskCost，固定换算取 C×costFactor。</li>
          <li><b>零与缺失</b>：缺失显示“—”且不能通过数值阈值；0 元月费、0 元固定单价合法（线性轴可绘、入榜，对数轴排除），0 利用率非法。</li>
          <li><b>帕累托前沿</b>：先应用全部筛选（含预算），排除缺失或不符合对数定义的点，再用未舍入原值做严格支配比较。完全并列全部保留，按 X 数值排序连线。“仅前沿”在计算后生效。</li>
          <li><b>思考档位</b>：只认 AA 明确披露的档位；仅知推理但未知档位显示“推理 · 档位未知”，绝不默认补 High。固定参考点只增强可见性，不进入前沿计算。</li>
          <li><b>Token 口径</b>：输入、总输出、思考、回答 Token 分开展示；单价单位为美元/百万 Token；评测总费用与单任务费用分开呈现。</li>
          <li><b>两份固定样本差异说明</b>：GPT 与 Gemini 固定快照在同 ID 上存在部分档位标签差异，本前端以线上接口返回的 <code>effort</code> 原值与型号后缀为准。</li>
        </ul>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
