import React, { useMemo, useState } from 'react'
import {
  EFFORT_LABELS,
  EFFORT_ORDER,
  type FilterConfig,
  type ModelRecord,
  type ReasoningEffort,
  SCORE_METRICS,
  type ScoreMetric,
} from '../types'
import { subFamilyKey } from '../lib/analytics'
import { ChevronDown, ChevronRight, RotateCcw, Sparkles } from 'lucide-react'

interface FilterSidebarProps {
  allModels: ModelRecord[]
  config: FilterConfig
  onChange: (patch: Partial<FilterConfig>) => void
  onReset: () => void
  onApplyPreset: (prompt: string) => void
}

const QUICK_PRESETS = [
  { label: '全量前沿', prompt: '重置' },
  { label: '中美头部最新代', prompt: '中美头部 最新一代' },
  { label: '御三家全档位', prompt: '御三家 全档位' },
  { label: '仅看 Max 档', prompt: '仅看最高档 最新一代' },
  { label: '开源性价比', prompt: '开源' },
  { label: '≤$1 甜点区', prompt: '不超过 $1 最新一代' },
]

export const FilterSidebar: React.FC<FilterSidebarProps> = ({
  allModels,
  config,
  onChange,
  onReset,
  onApplyPreset,
}) => {
  const [expandedCreators, setExpandedCreators] = useState<Set<string>>(
    new Set(['OpenAI', 'Anthropic', 'Google'])
  )

  const scored = useMemo(() => allModels.filter((m) => m.intelligenceIndex !== null), [allModels])

  const creatorTree = useMemo(() => {
    const map = new Map<
      string,
      {
        creator: string
        logo: string
        color: string
        count: number
        subFamilies: Map<string, number>
      }
    >()
    for (const m of scored) {
      let entry = map.get(m.creator)
      if (!entry) {
        entry = {
          creator: m.creator,
          logo: m.creatorLogo,
          color: m.creatorColor,
          count: 0,
          subFamilies: new Map(),
        }
        map.set(m.creator, entry)
      }
      entry.count += 1
      entry.subFamilies.set(m.subFamily, (entry.subFamilies.get(m.subFamily) ?? 0) + 1)
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count)
  }, [scored])

  const toggleCreator = (creator: string) => {
    const set = new Set(config.creators)
    if (set.has(creator)) set.delete(creator)
    else set.add(creator)
    onChange({ creators: Array.from(set) })
  }

  const toggleSubFamily = (creator: string, sf: string) => {
    const key = subFamilyKey(creator, sf)
    const set = new Set(config.subFamilies)
    if (set.has(key)) set.delete(key)
    else set.add(key)
    onChange({ subFamilies: Array.from(set) })
  }

  const toggleEffort = (ef: ReasoningEffort) => {
    const set = new Set(config.efforts)
    if (set.has(ef)) set.delete(ef)
    else set.add(ef)
    onChange({ efforts: Array.from(set) })
  }

  const toggleExpand = (creator: string) => {
    const next = new Set(expandedCreators)
    if (next.has(creator)) next.delete(creator)
    else next.add(creator)
    setExpandedCreators(next)
  }

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-y-auto p-3.5 text-xs">
      {/* Presets */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
            <Sparkles className="h-3.5 w-3.5 text-[#8842FD]" />
            高频视角预设
          </span>
          <button
            onClick={onReset}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" />
            重置
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => onApplyPreset(p.prompt)}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[#8842FD]/60 hover:text-[var(--text-primary)]"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Score Metric */}
      <div>
        <label className="mb-1 block font-semibold text-[var(--text-secondary)]">
          纵轴评测指标
        </label>
        <select
          value={config.metric}
          onChange={(e) => onChange({ metric: e.target.value as ScoreMetric })}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[#8842FD]"
        >
          {SCORE_METRICS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {/* Level 3: Latest Gen + Open Weights */}
      <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/60 p-2.5">
        <label className="flex cursor-pointer items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-[var(--text-primary)]">仅看各系列最新代际</div>
            <div className="text-[10px] text-[var(--text-muted)]">自动折叠历史过时版本，大幅降噪</div>
          </div>
          <input
            type="checkbox"
            checked={config.latestGenOnly}
            onChange={(e) => onChange({ latestGenOnly: e.target.checked })}
            className="h-4 w-4 accent-[#8842FD]"
          />
        </label>

        <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--bg-surface)] p-0.5 text-[11px]">
          {(
            [
              ['all', '全部'],
              ['proprietary', '闭源'],
              ['open', '开源'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              onClick={() => onChange({ openWeights: val })}
              className={`rounded-md py-1 font-medium transition ${
                config.openWeights === val
                  ? 'bg-[#8842FD] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Level 4: Reasoning Effort */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-semibold text-[var(--text-secondary)]">Level 4 · 思考强度档位</span>
          {config.efforts.length > 0 && (
            <button
              onClick={() => onChange({ efforts: [] })}
              className="text-[10px] text-[#C394FF] hover:underline"
            >
              全选
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {EFFORT_ORDER.map((ef) => {
            const active = config.efforts.includes(ef)
            return (
              <button
                key={ef}
                onClick={() => toggleEffort(ef)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-[#8842FD] bg-[#8842FD]/25 text-[#C394FF]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:border-[#8842FD]/40'
                }`}
              >
                {EFFORT_LABELS[ef]}
              </button>
            )
          })}
        </div>
      </div>

      {/* Visual Layers */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/60 p-2.5">
        <div className="mb-2 font-semibold text-[var(--text-secondary)]">连线与视觉层级</div>
        <div className="grid grid-cols-1 gap-1.5 text-[11px]">
          {(
            [
              ['showParetoLine', '帕累托前沿包络线（主紫实线）'],
              ['showEffortCurves', '同型号思考档位轨迹（虚线）'],
              ['showGenCurves', '同系列代际演进连线（箭头点划线）'],
              ['dimNonFrontier', '压暗非前沿散点（突出前沿）'],
              ['showNearFrontierBand', '高亮前沿次优带（≤ 3 分）'],
              ['showZeroCostDock', '保留 $0 / 未定价停靠带'],
              ['encodeThirdDim', '气泡尺寸编码第三维指标'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)]">{label}</span>
              <input
                type="checkbox"
                checked={config[key]}
                onChange={(e) => onChange({ [key]: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#8842FD]"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Level 1 & 2: Creator -> Sub-family Tree */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-semibold text-[var(--text-secondary)]">
            Level 1–2 · 厂商与子系列 ({creatorTree.length})
          </span>
          {(config.creators.length > 0 || config.subFamilies.length > 0) && (
            <button
              onClick={() => onChange({ creators: [], subFamilies: [] })}
              className="text-[10px] text-[#C394FF] hover:underline"
            >
              清空
            </button>
          )}
        </div>

        <div className="flex flex-col gap-1">
          {creatorTree.map((item) => {
            const creatorSelected = config.creators.includes(item.creator)
            const isExpanded = expandedCreators.has(item.creator)
            const subs = Array.from(item.subFamilies.entries()).sort((a, b) => b[1] - a[1])

            return (
              <div
                key={item.creator}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/40"
              >
                <div className="flex items-center justify-between px-2 py-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      onClick={() => toggleExpand(item.creator)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <input
                      type="checkbox"
                      checked={creatorSelected}
                      onChange={() => toggleCreator(item.creator)}
                      className="h-3.5 w-3.5 accent-[#8842FD]"
                    />
                    {item.logo && (
                      <img
                        src={item.logo}
                        alt={item.creator}
                        className="h-4 w-4 rounded bg-white/90 p-0.5 object-contain shrink-0"
                      />
                    )}
                    <span
                      onClick={() => toggleCreator(item.creator)}
                      className="cursor-pointer truncate font-medium text-[var(--text-primary)]"
                    >
                      {item.creator}
                    </span>
                  </div>
                  <span className="text-[10px] text-[var(--text-muted)] tabular-nums">
                    {item.count}
                  </span>
                </div>

                {isExpanded && subs.length > 0 && (
                  <div className="flex flex-wrap gap-1 border-t border-[var(--border-subtle)] px-2.5 py-1.5">
                    {subs.map(([sf, cnt]) => {
                      const sfKey = subFamilyKey(item.creator, sf)
                      const sfActive = config.subFamilies.includes(sfKey)
                      return (
                        <button
                          key={sfKey}
                          onClick={() => toggleSubFamily(item.creator, sf)}
                          className={`rounded px-1.5 py-0.5 text-[10px] transition ${
                            sfActive
                              ? 'bg-[#8842FD] text-white'
                              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {sf} <span className="opacity-65">({cnt})</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
