import React, { useMemo, useState } from 'react'
import {
  type FilterConfig,
  type ModelRecord,
  type SnapshotDiffSummary,
  type SnapshotIndexEntry,
} from '../types'
import {
  analyzeEffortSweetSpot,
  computeRoutingRecommendation,
  formatCost,
  formatTime,
  getScoreValue,
} from '../lib/analytics'
import { Activity, Compass, GitCompare, Pin, Code2, Copy, Check } from 'lucide-react'

interface AnalysisPanelProps {
  allModels: ModelRecord[]
  filteredModels: ModelRecord[]
  config: FilterConfig
  selectedModel: ModelRecord | null
  snapshots: SnapshotIndexEntry[]
  snapshotDiff: SnapshotDiffSummary | null
  selectedPrevSnapshot: string
  onSelectPrevSnapshot: (filename: string) => void
  onChangeConfig: (patch: Partial<FilterConfig>) => void
  onTogglePinRelease: (slug: string) => void
  onSelectModel: (m: ModelRecord) => void
}

export const AnalysisPanel: React.FC<AnalysisPanelProps> = ({
  allModels,
  filteredModels,
  config,
  selectedModel,
  snapshots,
  snapshotDiff,
  selectedPrevSnapshot,
  onSelectPrevSnapshot,
  onChangeConfig,
  onTogglePinRelease,
  onSelectModel,
}) => {
  const [tab, setTab] = useState<'sweetspot' | 'routing' | 'diff' | 'agent'>('sweetspot')
  const [copied, setCopied] = useState(false)
  const [jsonInput, setJsonInput] = useState('')
  const [jsonErr, setJsonErr] = useState('')

  // Multi-effort releases for Sweet-Spot dropdown
  const multiEffortReleases = useMemo(() => {
    const counts = new Map<string, { slug: string; name: string; creator: string; maxScore: number; count: number }>()
    for (const m of allModels) {
      const s = getScoreValue(m, config.metric)
      if (s === null) continue
      const cur = counts.get(m.releaseSlug)
      if (!cur) {
        counts.set(m.releaseSlug, {
          slug: m.releaseSlug,
          name: m.releaseName,
          creator: m.creator,
          maxScore: s,
          count: 1,
        })
      } else {
        cur.count += 1
        cur.maxScore = Math.max(cur.maxScore, s)
      }
    }
    return Array.from(counts.values())
      .filter((r) => r.count >= 2)
      .sort((a, b) => b.maxScore - a.maxScore)
  }, [allModels, config.metric])

  const activeReleaseSlug = useMemo(() => {
    if (selectedModel && multiEffortReleases.some((r) => r.slug === selectedModel.releaseSlug)) {
      return selectedModel.releaseSlug
    }
    return multiEffortReleases[0]?.slug ?? ''
  }, [selectedModel, multiEffortReleases])

  const [manualRelease, setManualRelease] = useState<string>('')
  const targetRelease = manualRelease || activeReleaseSlug

  const effortSteps = useMemo(
    () => (targetRelease ? analyzeEffortSweetSpot(allModels, targetRelease, config.metric) : []),
    [allModels, targetRelease, config.metric]
  )

  const routing = useMemo(
    () => computeRoutingRecommendation(filteredModels, config),
    [filteredModels, config]
  )

  const isPinned = config.pinnedReleases.includes(targetRelease)

  const copyJson = () => {
    navigator.clipboard.writeText(JSON.stringify(config, null, 2))
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const applyRawJson = () => {
    try {
      const parsed = JSON.parse(jsonInput)
      onChangeConfig(parsed)
      setJsonErr('')
    } catch (e) {
      setJsonErr((e as Error).message)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden text-xs">
      {/* Sub-tabs */}
      <div className="grid grid-cols-4 gap-1 border-b border-[var(--border-subtle)] p-2">
        {(
          [
            ['sweetspot', '甜点档', Activity],
            ['routing', '路由推荐', Compass],
            ['diff', '快照对比', GitCompare],
            ['agent', 'Agent JSON', Code2],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition ${
              tab === id
                ? 'bg-[#8842FD] text-white'
                : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon className="h-3 w-3" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {/* TAB 1: Effort Sweet-Spot */}
        {tab === 'sweetspot' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <select
                value={targetRelease}
                onChange={(e) => setManualRelease(e.target.value)}
                className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[#8842FD]"
              >
                {multiEffortReleases.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name} ({r.creator} · {r.count} 档)
                  </option>
                ))}
              </select>
              <button
                onClick={() => targetRelease && onTogglePinRelease(targetRelease)}
                title="在帕累托图中固定高亮此模型思考轨迹"
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                  isPinned
                    ? 'border-[#8842FD] bg-[#8842FD]/25 text-[#C394FF]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Pin className="h-3 w-3" />
                {isPinned ? '已固定' : '高亮曲线'}
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              {effortSteps.map((st) => {
                const badgeMap = {
                  baseline: { text: '基准档', cls: 'bg-slate-500/20 text-slate-300' },
                  'sweet-spot': { text: '甜点档 ★', cls: 'bg-[#8842FD]/25 text-[#C394FF] border border-[#8842FD]/50' },
                  efficient: { text: '正向收益', cls: 'bg-emerald-500/15 text-emerald-400' },
                  diminishing: { text: '边际递减', cls: 'bg-amber-500/15 text-amber-400' },
                  dominated: { text: '低效/被支配', cls: 'bg-rose-500/15 text-rose-400' },
                }[st.tag]

                return (
                  <div
                    key={st.model.id}
                    onClick={() => onSelectModel(st.model)}
                    className={`cursor-pointer rounded-xl border p-2.5 transition ${
                      selectedModel?.id === st.model.id
                        ? 'border-[#8842FD] bg-[#8842FD]/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/50 hover:border-[#8842FD]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {st.model.reasoningEffort}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeMap.cls}`}>
                        {badgeMap.text}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                      <div>
                        <span className="text-[var(--text-muted)]">得分 </span>
                        <span className="font-bold text-[var(--text-primary)]">{st.score.toFixed(1)}</span>
                        {st.deltaScore !== null && (
                          <span className={st.deltaScore >= 0 ? 'ml-1 text-emerald-400' : 'ml-1 text-rose-400'}>
                            {st.deltaScore >= 0 ? '+' : ''}
                            {st.deltaScore.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-[var(--text-muted)]">金额 </span>
                        <span className="font-medium text-[var(--text-primary)]">{formatCost(st.cost)}</span>
                      </div>
                      <div>
                        <span className="text-[var(--text-muted)]">耗时 </span>
                        <span className="font-medium text-[var(--text-primary)]">{formatTime(st.time)}</span>
                      </div>
                    </div>
                    {st.scorePerDollar !== null && (
                      <div className="mt-1 text-[10px] text-[var(--text-muted)] tabular-nums">
                        边际效率：<span className="text-[#C394FF] font-semibold">{st.scorePerDollar.toFixed(1)} 分 / 美元</span>
                        {st.deltaCost !== null && ` (Δ$${st.deltaCost.toFixed(2)})`}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* TAB 2: Routing Advisor */}
        {tab === 'routing' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/60 p-2.5">
              <div className="mb-2 font-semibold text-[var(--text-primary)]">
                业务约束条件（同步在图中绘制可行域）
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] text-[var(--text-muted)]">预算上限 ($/task)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="不限"
                    value={config.maxCost ?? ''}
                    onChange={(e) =>
                      onChangeConfig({
                        maxCost: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="mt-0.5 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs tabular-nums outline-none focus:border-[#8842FD]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-muted)]">耗时上限 (秒)</label>
                  <input
                    type="number"
                    step="10"
                    min="0"
                    placeholder="不限"
                    value={config.maxTime ?? ''}
                    onChange={(e) =>
                      onChangeConfig({
                        maxTime: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="mt-0.5 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs tabular-nums outline-none focus:border-[#8842FD]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-muted)]">最低得分</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    placeholder="不限"
                    value={config.minScore ?? ''}
                    onChange={(e) =>
                      onChangeConfig({
                        minScore: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="mt-0.5 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs tabular-nums outline-none focus:border-[#8842FD]"
                  />
                </div>
              </div>
              {(config.maxCost !== null || config.maxTime !== null || config.minScore !== null) && (
                <button
                  onClick={() => onChangeConfig({ maxCost: null, maxTime: null, minScore: null })}
                  className="mt-2 text-[10px] text-[#C394FF] hover:underline"
                >
                  清除全部约束
                </button>
              )}
            </div>

            <div className="text-[11px] text-[var(--text-muted)]">
              当前可行域命中 <span className="font-bold text-[var(--text-primary)]">{routing.feasibleCount}</span> 个模型配置
            </div>

            {(
              [
                ['主力前沿模型 · Primary', routing.primary, '可行域内最高分'],
                ['性价比兜底 · Value Fallback', routing.valueFallback, '保 80%+ 能力的最省选择'],
                ['极速响应 · Fastest', routing.fastest, '可行域内最低单任务耗时'],
              ] as const
            ).map(([title, model, sub]) => (
              <div
                key={title}
                onClick={() => model && onSelectModel(model)}
                className="cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/50 p-2.5 transition hover:border-[#8842FD]/50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#C394FF]">
                    {title}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">{sub}</span>
                </div>
                {model ? (
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {model.creatorLogo && (
                        <img
                          src={model.creatorLogo}
                          alt={model.creator}
                          className="h-5 w-5 rounded bg-white/90 p-0.5 object-contain shrink-0"
                        />
                      )}
                      <div className="truncate font-semibold text-[var(--text-primary)]">
                        {model.shortName}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div className="font-bold text-[#C394FF]">
                        {getScoreValue(model, config.metric)?.toFixed(1)}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {formatCost(model.costPerTask)} · {formatTime(model.timePerTask)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-[var(--text-muted)]">无符合条件的模型，请放宽约束</div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: Snapshot Diff */}
        {tab === 'diff' && (
          <div className="flex flex-col gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                对比历史快照 ({snapshots.length} 份已归档)
              </label>
              <select
                value={selectedPrevSnapshot}
                onChange={(e) => onSelectPrevSnapshot(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                {snapshots.map((s) => (
                  <option key={s.filename} value={s.filename}>
                    {s.filename} ({s.scoredModels} scored)
                  </option>
                ))}
              </select>
            </div>
            {snapshots.length < 2 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-[11px] text-[var(--text-muted)] leading-relaxed">
                当前仅有 1 份快照。再次运行 <code className="text-[#C394FF]">python3 scraper/scrape_aa.py</code> 或点击顶栏「同步数据」后，这里会自动展示新上榜模型、降价变动与帕累托前沿突破简报。
              </div>
            ) : snapshotDiff ? (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-lg bg-[var(--bg-surface-2)] p-2">
                    <div className="text-[10px] text-[var(--text-muted)]">新增上榜</div>
                    <div className="text-sm font-bold text-emerald-400">{snapshotDiff.addedModels.length}</div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface-2)] p-2">
                    <div className="text-[10px] text-[var(--text-muted)]">指标变动</div>
                    <div className="text-sm font-bold text-[#C394FF]">{snapshotDiff.changedModels.length}</div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface-2)] p-2">
                    <div className="text-[10px] text-[var(--text-muted)]">新晋前沿</div>
                    <div className="text-sm font-bold text-amber-400">{snapshotDiff.newFrontierBreakthroughs.length}</div>
                  </div>
                </div>
                {snapshotDiff.changedModels.slice(0, 12).map((c) => (
                  <div key={c.model.id} className="rounded-lg border border-[var(--border-subtle)] p-2 text-[11px]">
                    <div className="font-semibold text-[var(--text-primary)]">{c.model.shortName}</div>
                    <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                      Score Δ {c.deltaScore?.toFixed(2) ?? '0'} · Cost Δ {c.deltaCost !== null ? `$${c.deltaCost.toFixed(3)}` : '0'}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 4: Agent JSON Config */}
        {tab === 'agent' && (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--text-secondary)]">
                当前视图 FilterConfig JSON
              </span>
              <button
                onClick={copyJson}
                className="flex items-center gap-1 rounded-md bg-[var(--bg-surface-2)] px-2 py-1 text-[10px] text-[#C394FF] hover:bg-[#8842FD]/20"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? '已复制' : '复制 JSON'}
              </button>
            </div>
            <pre className="max-h-48 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2 font-mono text-[10px] text-[var(--text-secondary)]">
              {JSON.stringify(config, null, 2)}
            </pre>
            <div className="text-[10px] text-[var(--text-muted)]">
              Agent 也可在浏览器控制台直接调用 <code className="text-[#C394FF]">window.__BETTER_AA__.setConfig(patch)</code> 或粘贴 JSON 覆盖：
            </div>
            <textarea
              rows={4}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{"creators": ["OpenAI", "Anthropic"], "latestGenOnly": true}'
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] p-2 font-mono text-[10px] text-[var(--text-primary)] outline-none focus:border-[#8842FD]"
            />
            {jsonErr && <div className="text-[10px] text-rose-400">{jsonErr}</div>}
            <button
              onClick={applyRawJson}
              className="rounded-lg bg-[#8842FD] py-1.5 text-xs font-semibold text-white hover:bg-[#7532e8]"
            >
              应用 JSON 配置
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
