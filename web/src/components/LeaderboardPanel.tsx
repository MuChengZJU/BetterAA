import React, { useMemo, useState } from 'react'
import { type FilterConfig, type ModelRecord, SCORE_METRICS } from '../types'
import { formatCost, formatTime, formatTokens, getScoreValue } from '../lib/analytics'
import { ArrowUpDown, Pin } from 'lucide-react'

interface LeaderboardPanelProps {
  models: ModelRecord[]
  config: FilterConfig
  frontierIds: Set<string>
  selectedModel: ModelRecord | null
  onSelectModel: (m: ModelRecord) => void
  onHoverModel: (m: ModelRecord | null) => void
  onTogglePinRelease: (slug: string) => void
}

type SortKey = 'score' | 'cost' | 'time' | 'speed' | 'tokens'

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({
  models,
  config,
  frontierIds,
  selectedModel,
  onSelectModel,
  onHoverModel,
  onTogglePinRelease,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('score')
  const [sortAsc, setSortAsc] = useState(false)

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc)
    } else {
      setSortKey(key)
      setSortAsc(key === 'cost' || key === 'time')
    }
  }

  const sorted = useMemo(() => {
    const arr = [...models]
    const getVal = (m: ModelRecord): number => {
      if (sortKey === 'score') return getScoreValue(m, config.metric) ?? -Infinity
      if (sortKey === 'cost') return m.costPerTask ?? Infinity
      if (sortKey === 'time') return m.timePerTask ?? Infinity
      if (sortKey === 'speed') return m.outputSpeed ?? -Infinity
      return m.estimatedOutputTokensPerTask ?? Infinity
    }
    arr.sort((a, b) => {
      const va = getVal(a)
      const vb = getVal(b)
      return sortAsc ? va - vb : vb - va
    })
    return arr
  }, [models, sortKey, sortAsc, config.metric])

  const maxScore = useMemo(
    () => Math.max(1, ...sorted.map((m) => getScoreValue(m, config.metric) ?? 0)),
    [sorted, config.metric]
  )

  const metricLabel = SCORE_METRICS.find((m) => m.id === config.metric)?.shortLabel ?? 'Score'
  const pinnedSet = useMemo(() => new Set(config.pinnedReleases), [config.pinnedReleases])

  return (
    <div className="flex h-full flex-col overflow-hidden text-xs">
      {/* Sort Header Bar */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2 text-[11px]">
        <span className="font-semibold text-[var(--text-secondary)]">
          榜单明细 ({sorted.length})
        </span>
        <div className="flex items-center gap-1">
          {(
            [
              ['score', metricLabel],
              ['cost', '金额'],
              ['time', '耗时'],
              ['speed', '速度'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => handleSort(k)}
              className={`flex items-center gap-0.5 rounded px-2 py-0.5 text-[10px] font-medium transition ${
                sortKey === k
                  ? 'bg-[#8842FD]/25 text-[#C394FF]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {lbl}
              {sortKey === k && <ArrowUpDown className="h-2.5 w-2.5" />}
            </button>
          ))}
        </div>
      </div>

      {/* Compact Two-Row Cards (Works seamlessly in narrow 4K sidebar AND mobile portrait!) */}
      <div className="flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto">
        {sorted.map((m, idx) => {
          const score = getScoreValue(m, config.metric)
          const isFrontier = frontierIds.has(m.id)
          const isSelected = selectedModel?.id === m.id
          const isPinned = pinnedSet.has(m.releaseSlug)
          const pct = score !== null ? Math.min(100, (score / maxScore) * 100) : 0

          return (
            <div
              key={m.id}
              onMouseEnter={() => onHoverModel(m)}
              onMouseLeave={() => onHoverModel(null)}
              onClick={() => onSelectModel(m)}
              className={`cursor-pointer px-3 py-2 transition ${
                isSelected
                  ? 'bg-[#8842FD]/15'
                  : 'hover:bg-[var(--bg-surface-2)]/70'
              }`}
            >
              {/* Row 1: Rank + Logo + Model Name + Frontier Badge + Score */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 text-right font-mono text-[10px] text-[var(--text-muted)] tabular-nums shrink-0">
                    {idx + 1}
                  </span>
                  {m.creatorLogo && (
                    <img
                      src={m.creatorLogo}
                      alt={m.creator}
                      className="h-4 w-4 rounded bg-white/90 p-0.5 object-contain shrink-0"
                    />
                  )}
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {m.shortName}
                  </span>
                  {isFrontier && (
                    <span className="shrink-0 rounded bg-[#8842FD]/25 px-1.5 py-0.5 text-[9px] font-bold text-[#C394FF]">
                      前沿
                    </span>
                  )}
                  {m.isOpenWeights && (
                    <span className="shrink-0 rounded bg-emerald-500/15 px-1 py-0.5 text-[9px] font-medium text-emerald-400">
                      OS
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      onTogglePinRelease(m.releaseSlug)
                    }}
                    title="固定此型号思考曲线"
                    className={`rounded p-0.5 transition ${
                      isPinned
                        ? 'text-[#C394FF]'
                        : 'text-[var(--text-muted)] opacity-50 hover:opacity-100'
                    }`}
                  >
                    <Pin className="h-3 w-3" />
                  </button>
                  <span className="w-10 text-right font-mono text-xs font-bold text-[#C394FF] tabular-nums">
                    {score !== null ? score.toFixed(1) : '—'}
                  </span>
                </div>
              </div>

              {/* Mini Score Bar + Row 2 Metrics */}
              <div className="mt-1.5 flex items-center justify-between gap-2 pl-7 text-[10px] text-[var(--text-muted)] tabular-nums">
                <div className="flex items-center gap-2.5">
                  <span>
                    金额 <strong className="text-[var(--text-secondary)]">{formatCost(m.costPerTask)}</strong>
                  </span>
                  <span>
                    耗时 <strong className="text-[var(--text-secondary)]">{formatTime(m.timePerTask)}</strong>
                  </span>
                  <span className="hidden sm:inline">
                    输出 <strong className="text-[var(--text-secondary)]">{formatTokens(m.estimatedOutputTokensPerTask)}</strong>
                  </span>
                  <span className="hidden sm:inline">
                    {m.outputSpeed ? `${Math.round(m.outputSpeed)} t/s` : ''}
                  </span>
                </div>
                <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[var(--bg-surface-2)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#741A66] to-[#8842FD]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
