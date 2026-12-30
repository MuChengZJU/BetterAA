import React, { useEffect, useMemo, useState, useCallback } from 'react'
import {
  type AxisMode,
  DEFAULT_FILTER_CONFIG,
  type FilterConfig,
  type ModelRecord,
  type SnapshotDiffSummary,
  type SnapshotIndexEntry,
  type SnapshotPayload,
} from './types'
import {
  computeParetoAndCurves,
  computeSnapshotDiff,
  filterModels,
  formatCost,
  formatTime,
  getScoreValue,
} from './lib/analytics'
import {
  callOptionalOpenAIConfig,
  type LlmEndpointConfig,
  parseNaturalLanguageConfig,
} from './lib/nlConfig'
import { ParetoChart } from './components/ParetoChart'
import { FilterSidebar } from './components/FilterSidebar'
import { AnalysisPanel } from './components/AnalysisPanel'
import { LeaderboardPanel } from './components/LeaderboardPanel'
import {
  Columns2,
  ListFilter,
  Moon,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react'

declare global {
  interface Window {
    __BETTER_AA__?: {
      getConfig: () => FilterConfig
      setConfig: (patch: Partial<FilterConfig>) => void
      resetConfig: () => void
      applyPrompt: (prompt: string) => void
      getModels: () => ModelRecord[]
    }
  }
}

export default function App() {
  const [payload, setPayload] = useState<SnapshotPayload | null>(null)
  const [snapshots, setSnapshots] = useState<SnapshotIndexEntry[]>([])
  const [selectedPrevSnapshot, setSelectedPrevSnapshot] = useState<string>('')
  const [prevPayload, setPrevPayload] = useState<SnapshotPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [syncToast, setSyncToast] = useState<string | null>(null)

  const [config, setConfig] = useState<FilterConfig>(() => {
    try {
      const hash = new URLSearchParams(window.location.search).get('config')
      if (hash) return { ...DEFAULT_FILTER_CONFIG, ...JSON.parse(hash) }
    } catch {
      // ignore invalid URL config
    }
    return DEFAULT_FILTER_CONFIG
  })

  const [dark, setDark] = useState(true)
  const [hoveredModel, setHoveredModel] = useState<ModelRecord | null>(null)
  const [selectedModel, setSelectedModel] = useState<ModelRecord | null>(null)
  const [rightTab, setRightTab] = useState<'leaderboard' | 'analysis'>('leaderboard')
  const [mobileSheet, setMobileSheet] = useState<'none' | 'filters' | 'analysis'>('none')
  const [showLlmModal, setShowLlmModal] = useState(false)

  // NL AI Input Bar
  const [nlPrompt, setNlPrompt] = useState('')
  const [nlFeedback, setNlFeedback] = useState<string | null>(null)
  const [nlLoading, setNlLoading] = useState(false)

  // Optional OpenAI-compatible LLM config
  const [llmConfig, setLlmConfig] = useState<LlmEndpointConfig>(() => {
    try {
      const saved = localStorage.getItem('better_aa_llm')
      if (saved) return JSON.parse(saved)
    } catch {
      // ignore
    }
    return { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' }
  })

  // Apply dark class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  // Load latest data & snapshot index
  const loadData = useCallback(async () => {
    try {
      const [latestRes, snapRes] = await Promise.all([
        fetch(`/data/latest.json?t=${Date.now()}`),
        fetch(`/data/snapshots.json?t=${Date.now()}`).catch(() => null),
      ])
      if (latestRes.ok) {
        const data: SnapshotPayload = await latestRes.json()
        setPayload(data)
        const firstScored = data.models.find((m) => m.intelligenceIndex !== null)
        if (firstScored) setSelectedModel((prev) => prev ?? firstScored)
      }
      if (snapRes && snapRes.ok) {
        const list: SnapshotIndexEntry[] = await snapRes.json()
        setSnapshots(list)
        if (list.length >= 2) {
          setSelectedPrevSnapshot(list[1].filename)
        } else if (list.length === 1) {
          setSelectedPrevSnapshot(list[0].filename)
        }
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Load previous snapshot for diff
  useEffect(() => {
    if (!selectedPrevSnapshot || snapshots.length < 2) {
      setPrevPayload(null)
      return
    }
    fetch(`/data/snapshots/${selectedPrevSnapshot}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPrevPayload(d))
      .catch(() => setPrevPayload(null))
  }, [selectedPrevSnapshot, snapshots.length])

  const updateConfig = useCallback((patch: Partial<FilterConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }))
  }, [])

  const resetConfig = useCallback(() => {
    setConfig(DEFAULT_FILTER_CONFIG)
    setNlFeedback('已重置为默认视图')
  }, [])

  const togglePinRelease = useCallback((slug: string) => {
    setConfig((prev) => {
      const set = new Set(prev.pinnedReleases)
      if (set.has(slug)) set.delete(slug)
      else set.add(slug)
      return { ...prev, pinnedReleases: Array.from(set), showEffortCurves: true }
    })
  }, [])

  const allModels = payload?.models ?? []

  const applyNaturalLanguage = useCallback(
    async (text: string) => {
      if (!text.trim()) return
      setNlLoading(true)
      try {
        if (llmConfig.apiKey.trim()) {
          const res = await callOptionalOpenAIConfig(text, allModels, config, llmConfig)
          updateConfig(res.patch)
          setNlFeedback(res.summary)
        } else {
          const res = parseNaturalLanguageConfig(text, allModels, config)
          updateConfig(res.patch)
          setNlFeedback(res.summary)
        }
      } catch {
        // Fallback smoothly to deterministic zero-key parser
        const res = parseNaturalLanguageConfig(text, allModels, config)
        updateConfig(res.patch)
        setNlFeedback(`${res.summary}（本地引擎）`)
      } finally {
        setNlLoading(false)
      }
    },
    [allModels, config, llmConfig, updateConfig]
  )

  // Expose programmatic API for AI Agents
  useEffect(() => {
    window.__BETTER_AA__ = {
      getConfig: () => config,
      setConfig: updateConfig,
      resetConfig,
      applyPrompt: (p: string) => {
        setNlPrompt(p)
        applyNaturalLanguage(p)
      },
      getModels: () => allModels,
    }
  }, [config, updateConfig, resetConfig, applyNaturalLanguage, allModels])

  const filteredModels = useMemo(() => filterModels(allModels, config), [allModels, config])

  const paretoPrimary = useMemo(
    () => computeParetoAndCurves(filteredModels, config.axisMode, config.metric),
    [filteredModels, config.axisMode, config.metric]
  )

  const snapshotDiff: SnapshotDiffSummary | null = useMemo(() => {
    if (!payload || !prevPayload) return null
    return computeSnapshotDiff(payload, prevPayload)
  }, [payload, prevPayload])

  const handleSyncLive = async () => {
    setSyncing(true)
    setSyncToast('正在免 Key 同步 Artificial Analysis 最新榜单...')
    try {
      const res = await fetch('/api/refresh', { method: 'POST' })
      const data = await res.json()
      if (res.ok && data.ok) {
        await loadData()
        setSyncToast('同步成功，已生成新快照')
      } else {
        setSyncToast('请在终端运行 python3 scraper/scrape_aa.py 更新快照')
      }
    } catch {
      setSyncToast('仅在本地 dev 模式支持一键刷新，请运行 python3 scraper/scrape_aa.py')
    } finally {
      setSyncing(false)
      setTimeout(() => setSyncToast(null), 3500)
    }
  }

  const saveLlmSettings = () => {
    localStorage.setItem('better_aa_llm', JSON.stringify(llmConfig))
    setShowLlmModal(false)
    setNlFeedback(llmConfig.apiKey ? '已启用自定义 OpenAI 兼容 LLM 配置器' : '已切换为免 Key 本地自然语言引擎')
  }

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-secondary)]">
        正在加载 Artificial Analysis 榜单数据...
      </div>
    )
  }

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Top Studio Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 lg:px-4">
        {/* Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#8842FD] to-[#43003B] text-white shadow-md shadow-[#8842FD]/25">
            <span className="font-display text-sm font-bold tracking-tight">AA</span>
          </div>
          <div className="hidden sm:block leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-sm font-bold tracking-tight">BetterAA</span>
              <span className="rounded bg-[#8842FD]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#C394FF]">
                Pareto Studio
              </span>
            </div>
            <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
              {payload?.scoredModels ?? 0} scored · 更新于{' '}
              {payload?.fetchedAt ? new Date(payload.fetchedAt).toLocaleString('zh-CN', { hour12: false }) : '—'}
            </div>
          </div>
        </div>

        {/* Center: AI Natural Language Configurator Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            applyNaturalLanguage(nlPrompt)
          }}
          className="relative flex flex-1 max-w-2xl items-center"
        >
          <Sparkles className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#8842FD]" />
          <input
            type="text"
            value={nlPrompt}
            onChange={(e) => setNlPrompt(e.target.value)}
            placeholder="AI 配置视图：如“中美头部最新一代，对比 GPT-6.3 Astra 全档位，≤$5”..."
            className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] py-1.5 pl-8 pr-16 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:border-[#8842FD]"
          />
          <button
            type="submit"
            disabled={nlLoading}
            className="absolute right-1 rounded-full bg-[#8842FD] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#7532e8] disabled:opacity-50"
          >
            {nlLoading ? '...' : '应用'}
          </button>
        </form>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Axis Switcher (Desktop) */}
          <div className="hidden xl:flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-0.5 text-[11px]">
            {(
              [
                ['score-cost', '分 × 金额'],
                ['score-time', '分 × 耗时'],
                ['cost-time', '金额 × 耗时'],
              ] as [AxisMode, string][]
            ).map(([mode, lbl]) => (
              <button
                key={mode}
                onClick={() => updateConfig({ axisMode: mode, dualChart: false })}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  !config.dualChart && config.axisMode === mode
                    ? 'bg-[#8842FD] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* 4K Dual Chart Toggle */}
          <button
            onClick={() => updateConfig({ dualChart: !config.dualChart })}
            title="4K 大屏双帕累托图联动（左：金额，右：耗时）"
            className={`hidden lg:flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
              config.dualChart
                ? 'border-[#8842FD] bg-[#8842FD]/25 text-[#C394FF]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">双图联动</span>
          </button>

          {/* Log / Linear Toggle */}
          <button
            onClick={() => updateConfig({ xScale: config.xScale === 'log' ? 'linear' : 'log' })}
            title="切换对数 / 线性横轴"
            className="hidden sm:flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-1.5 font-mono text-[11px] font-semibold text-[#C394FF] hover:border-[#8842FD]/60"
          >
            {config.xScale === 'log' ? 'LOG₁₀' : 'LIN'}
          </button>

          {/* Live Sync Button */}
          <button
            onClick={handleSyncLive}
            disabled={syncing}
            title="免 Key 实时同步 Artificial Analysis 最新数据"
            className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[#8842FD]/60 hover:text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-[#8842FD]' : ''}`} />
            <span className="hidden md:inline">同步</span>
          </button>

          {/* Optional LLM Settings */}
          <button
            onClick={() => setShowLlmModal(true)}
            title="配置可选 LLM 接口"
            className="hidden sm:flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>

          {/* Dark/Light Toggle */}
          <button
            onClick={() => setDark(!dark)}
            title="切换深色 / 浅色模式"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Subtle Feedback / Toast Strip */}
      {(nlFeedback || syncToast) && (
        <div className="flex shrink-0 items-center justify-between border-b border-[#8842FD]/25 bg-[#8842FD]/10 px-4 py-1 text-[11px] text-[#C394FF]">
          <span className="truncate">{syncToast ?? nlFeedback}</span>
          <button
            onClick={() => {
              setNlFeedback(null)
              setSyncToast(null)
            }}
            className="ml-2 opacity-70 hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Mobile Compact Axis & Sheet Bar */}
      <div className="flex lg:hidden shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-surface-2)] p-0.5">
          {(
            [
              ['score-cost', '按金额'],
              ['score-time', '按耗时'],
              ['cost-time', '钱×时'],
            ] as [AxisMode, string][]
          ).map(([m, l]) => (
            <button
              key={m}
              onClick={() => updateConfig({ axisMode: m })}
              className={`rounded-md px-2 py-1 font-medium ${
                config.axisMode === m ? 'bg-[#8842FD] text-white' : 'text-[var(--text-secondary)]'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => updateConfig({ xScale: config.xScale === 'log' ? 'linear' : 'log' })}
            className="rounded-md bg-[var(--bg-surface-2)] px-2 py-1 font-mono text-[10px] font-bold text-[#C394FF]"
          >
            {config.xScale === 'log' ? 'LOG' : 'LIN'}
          </button>
          <button
            onClick={() => setMobileSheet('filters')}
            className="flex items-center gap-1 rounded-md bg-[var(--bg-surface-2)] px-2.5 py-1 font-medium text-[var(--text-primary)]"
          >
            <ListFilter className="h-3 w-3 text-[#8842FD]" />
            筛选
          </button>
          <button
            onClick={() => setMobileSheet('analysis')}
            className="flex items-center gap-1 rounded-md bg-[#8842FD]/20 px-2.5 py-1 font-medium text-[#C394FF]"
          >
            <SlidersHorizontal className="h-3 w-3" />
            AI分析
          </button>
        </div>
      </div>

      {/* Main Responsive Workspace: 4K 3-Column Studio on Desktop | Vertical Chart+Card Flow on Mobile */}
      <main className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* Left Sidebar: 4-Level Orthogonal Filter Tree (Desktop Only) */}
        <aside className="hidden lg:flex w-72 xl:w-80 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <FilterSidebar
            allModels={allModels}
            config={config}
            onChange={updateConfig}
            onReset={resetConfig}
            onApplyPreset={(p) => {
              setNlPrompt(p)
              applyNaturalLanguage(p)
            }}
          />
        </aside>

        {/* Center: Full-Bleed Pareto Canvas (or Dual-Chart Split on 4K) */}
        <section className="flex flex-1 min-w-0 flex-col p-2 lg:p-3 gap-2 overflow-hidden">
          <div
            className={`flex-1 min-h-[290px] lg:min-h-0 grid gap-2.5 ${
              config.dualChart ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {config.dualChart ? (
              <>
                <ParetoChart
                  models={filteredModels}
                  config={config}
                  axisModeOverride="score-cost"
                  title="性价比前沿 · Score × Cost"
                  hoveredModel={hoveredModel}
                  selectedModel={selectedModel}
                  onHoverModel={setHoveredModel}
                  onSelectModel={(m) => {
                    setSelectedModel(m)
                    setRightTab('analysis')
                  }}
                  onTogglePinRelease={togglePinRelease}
                />
                <ParetoChart
                  models={filteredModels}
                  config={config}
                  axisModeOverride="score-time"
                  title="速度效率前沿 · Score × Time"
                  hoveredModel={hoveredModel}
                  selectedModel={selectedModel}
                  onHoverModel={setHoveredModel}
                  onSelectModel={(m) => {
                    setSelectedModel(m)
                    setRightTab('analysis')
                  }}
                  onTogglePinRelease={togglePinRelease}
                />
              </>
            ) : (
              <ParetoChart
                models={filteredModels}
                config={config}
                title={
                  config.axisMode === 'score-cost'
                    ? 'Intelligence × Cost per Task'
                    : config.axisMode === 'score-time'
                    ? 'Intelligence × Time per Task'
                    : 'Cost × Time per Task'
                }
                hoveredModel={hoveredModel}
                selectedModel={selectedModel}
                onHoverModel={setHoveredModel}
                onSelectModel={(m) => setSelectedModel(m)}
                onTogglePinRelease={togglePinRelease}
              />
            )}
          </div>

          {/* Mobile Selected Model Compact Bar (below chart) */}
          {selectedModel && (
            <div className="flex lg:hidden shrink-0 items-center justify-between gap-2 rounded-xl border border-[#8842FD]/35 bg-[var(--bg-surface)] px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {selectedModel.creatorLogo && (
                  <img
                    src={selectedModel.creatorLogo}
                    alt={selectedModel.creator}
                    className="h-5 w-5 rounded bg-white/90 p-0.5 object-contain shrink-0"
                  />
                )}
                <div className="truncate">
                  <div className="truncate font-semibold">{selectedModel.shortName}</div>
                  <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                    {formatCost(selectedModel.costPerTask)} · {formatTime(selectedModel.timePerTask)} ·{' '}
                    {selectedModel.reasoningEffort}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-sm font-bold text-[#C394FF] tabular-nums">
                  {getScoreValue(selectedModel, config.metric)?.toFixed(1) ?? '—'}
                </span>
                <button
                  onClick={() => setMobileSheet('analysis')}
                  className="rounded-md bg-[#8842FD]/20 px-2 py-1 text-[10px] font-semibold text-[#C394FF]"
                >
                  甜点分析
                </button>
              </div>
            </div>
          )}

          {/* Mobile Leaderboard Below Chart */}
          <div className="flex lg:hidden h-[36dvh] shrink-0 flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <LeaderboardPanel
              models={filteredModels}
              config={config}
              frontierIds={paretoPrimary.frontierIds}
              selectedModel={selectedModel}
              onSelectModel={setSelectedModel}
              onHoverModel={setHoveredModel}
              onTogglePinRelease={togglePinRelease}
            />
          </div>

          {/* Desktop Footer Attribution & Status */}
          <div className="hidden lg:flex shrink-0 items-center justify-between px-1 text-[10px] text-[var(--text-muted)]">
            <span>
              Data sourced from{' '}
              <a
                href="https://artificialanalysis.ai"
                target="_blank"
                rel="noreferrer"
                className="text-[#C394FF] hover:underline"
              >
                Artificial Analysis
              </a>{' '}
              · 悬停任意节点高亮同型号思考档位曲线，双击固定
            </span>
            <span className="tabular-nums">
              已显示 {filteredModels.length} / {payload?.scoredModels ?? 0} 模型 · 固定曲线 {config.pinnedReleases.length} 条
            </span>
          </div>
        </section>

        {/* Right Panel: Leaderboard & AI Analysis (Desktop Only) */}
        <aside className="hidden lg:flex w-80 xl:w-96 2xl:w-[420px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="grid grid-cols-2 border-b border-[var(--border-subtle)] p-1.5 text-xs">
            <button
              onClick={() => setRightTab('leaderboard')}
              className={`rounded-lg py-1.5 font-semibold transition ${
                rightTab === 'leaderboard'
                  ? 'bg-[#8842FD] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              榜单明细 ({filteredModels.length})
            </button>
            <button
              onClick={() => setRightTab('analysis')}
              className={`rounded-lg py-1.5 font-semibold transition ${
                rightTab === 'analysis'
                  ? 'bg-[#8842FD] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              AI 深度分析
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {rightTab === 'leaderboard' ? (
              <LeaderboardPanel
                models={filteredModels}
                config={config}
                frontierIds={paretoPrimary.frontierIds}
                selectedModel={selectedModel}
                onSelectModel={(m) => setSelectedModel(m)}
                onHoverModel={setHoveredModel}
                onTogglePinRelease={togglePinRelease}
              />
            ) : (
              <AnalysisPanel
                allModels={allModels}
                filteredModels={filteredModels}
                config={config}
                selectedModel={selectedModel}
                snapshots={snapshots}
                snapshotDiff={snapshotDiff}
                selectedPrevSnapshot={selectedPrevSnapshot}
                onSelectPrevSnapshot={setSelectedPrevSnapshot}
                onChangeConfig={updateConfig}
                onTogglePinRelease={togglePinRelease}
                onSelectModel={setSelectedModel}
              />
            )}
          </div>
        </aside>
      </main>

      {/* Mobile Bottom Sheet Drawer */}
      {mobileSheet !== 'none' && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/60 backdrop-blur-xs lg:hidden">
          <div className="flex h-[78dvh] flex-col overflow-hidden rounded-t-2xl border-t border-[#8842FD]/40 bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                {mobileSheet === 'filters' ? '四级模型筛选与连线配置' : 'AI 甜点档与路由分析'}
              </span>
              <button
                onClick={() => setMobileSheet('none')}
                className="rounded-lg bg-[var(--bg-surface-2)] p-1 text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              {mobileSheet === 'filters' ? (
                <FilterSidebar
                  allModels={allModels}
                  config={config}
                  onChange={updateConfig}
                  onReset={resetConfig}
                  onApplyPreset={(p) => {
                    setNlPrompt(p)
                    applyNaturalLanguage(p)
                    setMobileSheet('none')
                  }}
                />
              ) : (
                <AnalysisPanel
                  allModels={allModels}
                  filteredModels={filteredModels}
                  config={config}
                  selectedModel={selectedModel}
                  snapshots={snapshots}
                  snapshotDiff={snapshotDiff}
                  selectedPrevSnapshot={selectedPrevSnapshot}
                  onSelectPrevSnapshot={setSelectedPrevSnapshot}
                  onChangeConfig={updateConfig}
                  onTogglePinRelease={togglePinRelease}
                  onSelectModel={setSelectedModel}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Optional OpenAI-Compatible LLM Settings Modal */}
      {showLlmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#8842FD]/40 bg-[var(--bg-surface)] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">可选 LLM 自然语言配置引擎</h3>
              <button onClick={() => setShowLlmModal(false)} className="text-[var(--text-muted)]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[var(--text-muted)] leading-relaxed">
              留空 API Key 时默认使用内置免 Key 本地自然语言解析器。填入任意 OpenAI 兼容接口（如本地 LM Studio / Ollama / 中转站）可获得更自由的语义配置与分析。
            </p>
            <div className="mt-3 flex flex-col gap-2.5 text-xs">
              <div>
                <label className="text-[var(--text-secondary)]">Base URL</label>
                <input
                  type="text"
                  value={llmConfig.baseUrl}
                  onChange={(e) => setLlmConfig({ ...llmConfig, baseUrl: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-1.5 outline-none focus:border-[#8842FD]"
                />
              </div>
              <div>
                <label className="text-[var(--text-secondary)]">API Key（仅保存在本地浏览器）</label>
                <input
                  type="password"
                  placeholder="留空则使用免 Key 本地引擎"
                  value={llmConfig.apiKey}
                  onChange={(e) => setLlmConfig({ ...llmConfig, apiKey: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-1.5 outline-none focus:border-[#8842FD]"
                />
              </div>
              <div>
                <label className="text-[var(--text-secondary)]">Model</label>
                <input
                  type="text"
                  value={llmConfig.model}
                  onChange={(e) => setLlmConfig({ ...llmConfig, model: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-3 py-1.5 outline-none focus:border-[#8842FD]"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setShowLlmModal(false)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
              >
                取消
              </button>
              <button
                onClick={saveLlmSettings}
                className="rounded-lg bg-[#8842FD] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#7532e8]"
              >
                保存设置
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
