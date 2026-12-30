import React, { useMemo, useRef, useState, useEffect } from 'react'
import {
  type AxisMode,
  type FilterConfig,
  type ModelRecord,
  SCORE_METRICS,
} from '../types'
import {
  computeParetoAndCurves,
  formatCost,
  formatTime,
  formatTokens,
  getAxisValues,
  getScoreValue,
  isWithinConstraints,
} from '../lib/analytics'

interface ParetoChartProps {
  models: ModelRecord[]
  config: FilterConfig
  axisModeOverride?: AxisMode
  title?: string
  hoveredModel: ModelRecord | null
  selectedModel: ModelRecord | null
  onHoverModel: (m: ModelRecord | null) => void
  onSelectModel: (m: ModelRecord) => void
  onTogglePinRelease: (slug: string) => void
  compact?: boolean
}

interface PlacedLabel {
  id: string
  model: ModelRecord
  ax: number
  ay: number
  x: number
  y: number
  w: number
  h: number
  isFrontier: boolean
  isPinned: boolean
}

function niceLogTicks(minVal: number, maxVal: number, isTime: boolean): number[] {
  const candidates = isTime
    ? [10, 30, 60, 120, 300, 600, 1200, 1800, 3600]
    : [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]
  return candidates.filter((v) => v >= minVal * 0.9 && v <= maxVal * 1.1)
}

function niceLinearTicks(minVal: number, maxVal: number, count = 6): number[] {
  const span = Math.max(maxVal - minVal, 1e-6)
  const rawStep = span / count
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const norm = rawStep / mag
  const step = norm <= 1 ? mag : norm <= 2 ? 2 * mag : norm <= 5 ? 5 * mag : 10 * mag
  const start = Math.ceil(minVal / step) * step
  const ticks: number[] = []
  for (let v = start; v <= maxVal + step * 0.01; v += step) {
    ticks.push(Number(v.toFixed(6)))
  }
  return ticks
}

export const ParetoChart: React.FC<ParetoChartProps> = ({
  models,
  config,
  axisModeOverride,
  title,
  hoveredModel,
  selectedModel,
  onHoverModel,
  onSelectModel,
  onTogglePinRelease,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 900, height: 560 })
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height })
      }
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const axisMode = axisModeOverride ?? config.axisMode
  const isMobile = size.width < 640
  const isXTime = axisMode === 'score-time'
  const isYTime = axisMode === 'cost-time'

  const pareto = useMemo(
    () => computeParetoAndCurves(models, axisMode, config.metric),
    [models, axisMode, config.metric]
  )

  // Separate positive-X models vs zero-X models (for zero-cost dock)
  const { positiveModels, zeroDockModels } = useMemo(() => {
    const pos: ModelRecord[] = []
    const zero: ModelRecord[] = []
    for (const m of models) {
      const { x, y } = getAxisValues(m, axisMode, config.metric)
      if (y === null) continue
      if (x !== null && x > 0) {
        if (isYTime && y <= 0) continue
        pos.push(m)
      } else if (x === 0 && config.showZeroCostDock && axisMode === 'score-cost') {
        zero.push(m)
      }
    }
    return { positiveModels: pos, zeroDockModels: zero }
  }, [models, axisMode, config.metric, config.showZeroCostDock, isYTime])

  const hasDock = zeroDockModels.length > 0 && config.showZeroCostDock && axisMode === 'score-cost'
  const dockWidth = hasDock ? (isMobile ? 42 : 58) : 0

  const pad = {
    top: isMobile ? 22 : 28,
    right: isMobile ? 16 : 36,
    bottom: isMobile ? 40 : 48,
    left: (isMobile ? 42 : 56) + dockWidth,
  }
  const plotW = Math.max(120, size.width - pad.left - pad.right)
  const plotH = Math.max(120, size.height - pad.top - pad.bottom)

  // Domains
  const { xMin, xMax, yMin, yMax } = useMemo(() => {
    const xs = positiveModels
      .map((m) => getAxisValues(m, axisMode, config.metric).x!)
      .filter((v) => Number.isFinite(v) && v > 0)
    const ys = [...positiveModels, ...zeroDockModels]
      .map((m) => getAxisValues(m, axisMode, config.metric).y!)
      .filter((v) => Number.isFinite(v))

    const rawXMin = xs.length ? Math.min(...xs) : isXTime ? 20 : 0.01
    const rawXMax = xs.length ? Math.max(...xs) : isXTime ? 2000 : 30
    const rawYMin = ys.length ? Math.min(...ys) : 0
    const rawYMax = ys.length ? Math.max(...ys) : 70

    const xLo = config.xScale === 'log' ? rawXMin * 0.72 : Math.max(0, rawXMin - (rawXMax - rawXMin) * 0.05)
    const xHi = config.xScale === 'log' ? rawXMax * 1.38 : rawXMax * 1.08

    const ySpan = Math.max(rawYMax - rawYMin, 5)
    const yLo = isYTime
      ? Math.max(10, rawYMin * 0.75)
      : Math.max(0, Math.floor((rawYMin - ySpan * 0.08) / 5) * 5)
    const yHi = isYTime
      ? rawYMax * 1.25
      : Math.min(100, Math.ceil((rawYMax + ySpan * 0.1) / 5) * 5)

    return { xMin: xLo, xMax: xHi, yMin: yLo, yMax: yHi }
  }, [positiveModels, zeroDockModels, axisMode, config.metric, config.xScale, isXTime, isYTime])

  const xScale = (v: number): number => {
    if (config.xScale === 'log') {
      const lMin = Math.log10(Math.max(xMin, 1e-4))
      const lMax = Math.log10(Math.max(xMax, 1e-3))
      const t = (Math.log10(Math.max(v, 1e-4)) - lMin) / Math.max(lMax - lMin, 1e-6)
      return pad.left + t * plotW
    }
    const t = (v - xMin) / Math.max(xMax - xMin, 1e-6)
    return pad.left + t * plotW
  }

  const yScale = (v: number): number => {
    if (isYTime && config.xScale === 'log') {
      const lMin = Math.log10(Math.max(yMin, 1))
      const lMax = Math.log10(Math.max(yMax, 10))
      const t = (Math.log10(Math.max(v, 1)) - lMin) / Math.max(lMax - lMin, 1e-6)
      return pad.top + plotH - t * plotH
    }
    const t = (v - yMin) / Math.max(yMax - yMin, 1e-6)
    return pad.top + plotH - t * plotH
  }

  const xTicks = useMemo(
    () =>
      config.xScale === 'log'
        ? niceLogTicks(xMin, xMax, isXTime)
        : niceLinearTicks(xMin, xMax, isMobile ? 4 : 6),
    [xMin, xMax, config.xScale, isXTime, isMobile]
  )

  const yTicks = useMemo(
    () =>
      isYTime && config.xScale === 'log'
        ? niceLogTicks(yMin, yMax, true)
        : niceLinearTicks(yMin, yMax, isMobile ? 5 : 7),
    [yMin, yMax, isYTime, config.xScale, isMobile]
  )

  const activeRelease = hoveredModel?.releaseSlug ?? selectedModel?.releaseSlug ?? null
  const pinnedSet = useMemo(() => new Set(config.pinnedReleases), [config.pinnedReleases])

  // Compute screen coordinates for all rendered points
  const points = useMemo(() => {
    const out: {
      model: ModelRecord
      cx: number
      cy: number
      r: number
      isFrontier: boolean
      isNearFrontier: boolean
      isZeroDock: boolean
      inConstraints: boolean
    }[] = []

    const dockCenterX = pad.left - dockWidth / 2
    for (const m of positiveModels) {
      const { x, y, z } = getAxisValues(m, axisMode, config.metric)
      if (x === null || y === null) continue
      const isFrontier = pareto.frontierIds.has(m.id)
      const isNearFrontier = pareto.nearFrontierIds.has(m.id)
      let baseR = isMobile ? 4.5 : 5.2
      if (config.encodeThirdDim && z !== null && z > 0) {
        const zNorm = axisMode === 'cost-time' ? z / 70 : Math.min(1, Math.log10(z + 1) / 3.5)
        baseR = 3.8 + zNorm * 7
      } else {
        baseR += (m.effortRank - 3) * 0.45
      }
      if (isFrontier) baseR += 1.6
      out.push({
        model: m,
        cx: xScale(x),
        cy: yScale(y),
        r: Math.max(3.4, Math.min(11, baseR)),
        isFrontier,
        isNearFrontier,
        isZeroDock: false,
        inConstraints: isWithinConstraints(m, config),
      })
    }

    for (const m of zeroDockModels) {
      const y = getAxisValues(m, axisMode, config.metric).y
      if (y === null) continue
      out.push({
        model: m,
        cx: dockCenterX,
        cy: yScale(y),
        r: isMobile ? 4.8 : 5.8,
        isFrontier: false,
        isNearFrontier: false,
        isZeroDock: true,
        inConstraints: isWithinConstraints(m, config),
      })
    }
    return out
  }, [
    positiveModels,
    zeroDockModels,
    axisMode,
    config,
    pareto,
    pad.left,
    dockWidth,
    plotW,
    plotH,
    xMin,
    xMax,
    yMin,
    yMax,
    isMobile,
  ])

  // Collision-avoidance floating pills for Pareto frontier & pinned releases
  const labels = useMemo<PlacedLabel[]>(() => {
    const candidates = points.filter((p) => {
      if (pinnedSet.has(p.model.releaseSlug)) return true
      if (p.isFrontier) return true
      if (p.isZeroDock && !isMobile) return true
      return false
    })

    // On mobile, cap to top 7 evenly spaced frontier points to keep canvas super clean
    let chosen = candidates
    if (isMobile && candidates.length > 7) {
      const step = Math.ceil(candidates.length / 7)
      chosen = candidates.filter((c, i) => pinnedSet.has(c.model.releaseSlug) || i % step === 0 || i === candidates.length - 1)
    }

    const labelH = isMobile ? 18 : 22
    const placed: PlacedLabel[] = chosen.map((p) => {
      const text = isMobile
        ? p.model.shortName.replace(/\s*\([^)]+\)/, '')
        : `${p.model.shortName} · ${(getScoreValue(p.model, config.metric) ?? 0).toFixed(1)}`
      const w = Math.min(isMobile ? 112 : 210, text.length * (isMobile ? 5.6 : 6.4) + (isMobile ? 14 : 26))
      return {
        id: p.model.id,
        model: p.model,
        ax: p.cx,
        ay: p.cy,
        x: Math.min(size.width - pad.right - w, Math.max(pad.left + 4, p.cx + 10)),
        y: Math.max(pad.top + 4, p.cy - labelH - 8),
        w,
        h: labelH,
        isFrontier: p.isFrontier,
        isPinned: pinnedSet.has(p.model.releaseSlug),
      }
    })

    // 16 iterations of lightweight box repulsion
    for (let iter = 0; iter < 16; iter++) {
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i]
          const b = placed[j]
          const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + 4
          const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + 4
          if (overlapX > 0 && overlapY > 0) {
            if (overlapY <= overlapX) {
              const shift = overlapY * 0.55
              if (a.y <= b.y) {
                a.y -= shift
                b.y += shift
              } else {
                a.y += shift
                b.y -= shift
              }
            } else {
              const shift = overlapX * 0.35
              if (a.x <= b.x) {
                a.x -= shift
                b.x += shift
              } else {
                a.x += shift
                b.x -= shift
              }
            }
          }
        }
        // Clamp inside viewport
        const a = placed[i]
        a.x = Math.min(size.width - pad.right - a.w, Math.max(pad.left + 2, a.x))
        a.y = Math.min(pad.top + plotH - a.h - 2, Math.max(pad.top + 2, a.y))
      }
    }
    return placed
  }, [points, pinnedSet, isMobile, config.metric, size.width, pad.left, pad.right, pad.top, plotH])

  // Pareto polyline & area path
  const paretoPath = useMemo(() => {
    if (pareto.frontierOrdered.length < 2) return { line: '', area: '' }
    const coords = pareto.frontierOrdered.map((m) => {
      const { x, y } = getAxisValues(m, axisMode, config.metric)
      return [xScale(x!), yScale(y!)] as const
    })
    const line = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
    const bottomY = pad.top + plotH
    const area = `${line} L${coords[coords.length - 1][0].toFixed(1)},${bottomY.toFixed(1)} L${coords[0][0].toFixed(1)},${bottomY.toFixed(1)} Z`
    return { line, area }
  }, [pareto.frontierOrdered, axisMode, config.metric, xMin, xMax, yMin, yMax, plotW, plotH, pad.top, pad.left])

  // Feasible region rectangle from constraints
  const feasibleRect = useMemo(() => {
    const hasAny = config.maxCost !== null || config.maxTime !== null || config.minScore !== null
    if (!hasAny) return null
    let x1 = pad.left
    let x2 = pad.left + plotW
    let y1 = pad.top
    let y2 = pad.top + plotH

    if (axisMode === 'score-cost' && config.maxCost !== null) {
      x2 = Math.max(pad.left, Math.min(pad.left + plotW, xScale(config.maxCost)))
    }
    if (axisMode === 'score-time' && config.maxTime !== null) {
      x2 = Math.max(pad.left, Math.min(pad.left + plotW, xScale(config.maxTime)))
    }
    if (axisMode !== 'cost-time' && config.minScore !== null) {
      y2 = Math.max(pad.top, Math.min(pad.top + plotH, yScale(config.minScore)))
    }
    if (axisMode === 'cost-time') {
      if (config.maxCost !== null) x2 = Math.max(pad.left, Math.min(pad.left + plotW, xScale(config.maxCost)))
      if (config.maxTime !== null) y1 = Math.max(pad.top, Math.min(pad.top + plotH, yScale(config.maxTime)))
    }
    return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) }
  }, [config.maxCost, config.maxTime, config.minScore, axisMode, pad.left, pad.top, plotW, plotH, xMin, xMax, yMin, yMax])

  // Magnetic nearest-point interaction for touch / pointer
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    setPointerPos({ x: mx, y: my })

    let nearest: ModelRecord | null = null
    let bestDist = isMobile ? 42 : 28
    for (const pt of points) {
      const d = Math.hypot(pt.cx - mx, pt.cy - my)
      if (d < bestDist) {
        bestDist = d
        nearest = pt.model
      }
    }
    if (nearest?.id !== hoveredModel?.id) {
      onHoverModel(nearest)
    }
  }

  const metricMeta = SCORE_METRICS.find((m) => m.id === config.metric)
  const xAxisLabel = isXTime
    ? `平均单任务耗时 Time per Task (${config.xScale === 'log' ? 'Log10' : 'Linear'}) → 越左越快`
    : `平均单任务金额 Cost per Task (${config.xScale === 'log' ? 'Log10' : 'Linear'}) → 越左越省`
  const yAxisLabel = isYTime
    ? `Time per Task (s)`
    : `${metricMeta?.shortLabel ?? 'Intelligence'} ↑`

  const focusModel = hoveredModel ?? selectedModel

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full select-none overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${compact ? 'min-h-[300px]' : 'min-h-[340px]'}`}
    >
      {/* Top-left subtle chart header */}
      {title && (
        <div className="pointer-events-none absolute top-2.5 left-3.5 z-10 flex items-center gap-2">
          <span className="rounded-md bg-[#8842FD]/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[#C394FF]">
            {title}
          </span>
          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
            {positiveModels.length + zeroDockModels.length} pts · {pareto.frontierOrdered.length} frontier
          </span>
        </div>
      )}

      <svg
        width={size.width}
        height={size.height}
        className="block touch-none cursor-crosshair"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => {
          setPointerPos(null)
          onHoverModel(null)
        }}
        onClick={() => {
          if (hoveredModel) onSelectModel(hoveredModel)
        }}
        onDoubleClick={() => {
          if (hoveredModel) onTogglePinRelease(hoveredModel.releaseSlug)
        }}
      >
        <defs>
          <linearGradient id={`pareto-grad-${axisMode}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8842FD" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#8842FD" stopOpacity="0.0" />
          </linearGradient>
          <marker
            id="gen-arrow"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#C394FF" fillOpacity="0.8" />
          </marker>
        </defs>

        {/* Zero-Cost Dock Band */}
        {hasDock && (
          <g>
            <rect
              x={pad.left - dockWidth}
              y={pad.top}
              width={dockWidth - 6}
              height={plotH}
              rx={6}
              fill="var(--dock-bg)"
              stroke="rgba(136, 66, 253, 0.25)"
              strokeDasharray="3 3"
            />
            <text
              x={pad.left - dockWidth / 2 - 3}
              y={pad.top + plotH + 16}
              textAnchor="middle"
              className="fill-[#C394FF] text-[10px] font-medium"
            >
              $0/免
            </text>
          </g>
        )}

        {/* Horizontal Grid & Y Ticks */}
        {yTicks.map((t) => {
          const y = yScale(t)
          return (
            <g key={`y-${t}`}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={y}
                y2={y}
                stroke="var(--grid-line)"
                strokeWidth={1}
              />
              <text
                x={pad.left - dockWidth - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-[var(--text-muted)] text-[10px] font-mono tabular-nums"
              >
                {isYTime ? formatTime(t) : t}
              </text>
            </g>
          )
        })}

        {/* Vertical Grid & X Ticks */}
        {xTicks.map((t) => {
          const x = xScale(t)
          return (
            <g key={`x-${t}`}>
              <line
                x1={x}
                x2={x}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="var(--grid-line)"
                strokeWidth={1}
              />
              <text
                x={x}
                y={pad.top + plotH + 16}
                textAnchor="middle"
                className="fill-[var(--text-muted)] text-[10px] font-mono tabular-nums"
              >
                {isXTime ? formatTime(t) : formatCost(t)}
              </text>
            </g>
          )
        })}

        {/* Axis Titles */}
        <text
          x={pad.left + plotW / 2}
          y={size.height - 8}
          textAnchor="middle"
          className="fill-[var(--text-secondary)] text-[11px] font-medium"
        >
          {xAxisLabel}
        </text>
        <text
          x={14}
          y={pad.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90, 14, ${pad.top + plotH / 2})`}
          className="fill-[var(--text-secondary)] text-[11px] font-medium"
        >
          {yAxisLabel}
        </text>

        {/* Feasible Region Box */}
        {feasibleRect && feasibleRect.w > 0 && feasibleRect.h > 0 && (
          <g>
            <rect
              x={feasibleRect.x}
              y={feasibleRect.y}
              width={feasibleRect.w}
              height={feasibleRect.h}
              fill="rgba(136, 66, 253, 0.08)"
              stroke="#8842FD"
              strokeWidth={1.2}
              strokeDasharray="5 4"
              rx={4}
            />
            <text
              x={feasibleRect.x + 8}
              y={feasibleRect.y + 15}
              className="fill-[#C394FF] text-[10px] font-semibold"
            >
              可行域 Feasible Zone
            </text>
          </g>
        )}

        {/* Layer 1: Pareto Frontier Envelope */}
        {config.showParetoLine && paretoPath.line && (
          <g>
            {axisMode !== 'cost-time' && (
              <path d={paretoPath.area} fill={`url(#pareto-grad-${axisMode})`} />
            )}
            <path
              d={paretoPath.line}
              fill="none"
              stroke="#8842FD"
              strokeWidth={2.4}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Layer 3: Generation Evolution Curves */}
        {config.showGenCurves &&
          pareto.genCurves.map((curve) => {
            const pts = curve.models
              .map((m) => {
                const { x, y } = getAxisValues(m, axisMode, config.metric)
                return `${xScale(x!).toFixed(1)},${yScale(y!).toFixed(1)}`
              })
              .join(' ')
            return (
              <polyline
                key={`gen-${curve.key}`}
                points={pts}
                fill="none"
                stroke={curve.color === '#1f1f1f' ? '#C394FF' : curve.color}
                strokeWidth={1.6}
                strokeDasharray="7 3 2 3"
                strokeOpacity={0.55}
                markerMid="url(#gen-arrow)"
                markerEnd="url(#gen-arrow)"
              />
            )
          })}

        {/* Layer 2: Effort Scaling Curves */}
        {config.showEffortCurves &&
          pareto.effortCurves.map((curve) => {
            const isHighlighted =
              activeRelease === curve.releaseSlug || pinnedSet.has(curve.releaseSlug)
            const strokeColor =
              curve.color.toLowerCase() === '#1f1f1f' || curve.color.toLowerCase() === '#000000'
                ? '#C394FF'
                : curve.color
            const pts = curve.models
              .map((m) => {
                const { x, y } = getAxisValues(m, axisMode, config.metric)
                return `${xScale(x!).toFixed(1)},${yScale(y!).toFixed(1)}`
              })
              .join(' ')
            return (
              <g key={`eff-${curve.releaseSlug}`}>
                <polyline
                  points={pts}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isHighlighted ? 2.4 : 1.15}
                  strokeDasharray={isHighlighted ? '5 3' : '3 3'}
                  strokeOpacity={isHighlighted ? 0.95 : activeRelease ? 0.08 : 0.24}
                  className="transition-opacity duration-150"
                />
              </g>
            )
          })}

        {/* Crosshair when hovering */}
        {pointerPos && hoveredModel && (
          <g className="pointer-events-none">
            {(() => {
              const pt = points.find((p) => p.model.id === hoveredModel.id)
              if (!pt) return null
              return (
                <>
                  <line
                    x1={pt.cx}
                    x2={pt.cx}
                    y1={pad.top}
                    y2={pad.top + plotH}
                    stroke="#8842FD"
                    strokeOpacity={0.35}
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={pad.left}
                    x2={pad.left + plotW}
                    y1={pt.cy}
                    y2={pt.cy}
                    stroke="#8842FD"
                    strokeOpacity={0.35}
                    strokeDasharray="3 3"
                  />
                </>
              )
            })()}
          </g>
        )}

        {/* Scatter Nodes */}
        {points.map((pt) => {
          const isHovered = hoveredModel?.id === pt.model.id
          const isSelected = selectedModel?.id === pt.model.id
          const isSameRelease = activeRelease === pt.model.releaseSlug
          const isPinned = pinnedSet.has(pt.model.releaseSlug)

          let opacity = 0.88
          if (config.dimNonFrontier && !pt.isFrontier && !isPinned && !isSameRelease) {
            opacity = config.showNearFrontierBand && pt.isNearFrontier ? 0.65 : 0.22
          }
          if (!pt.inConstraints) {
            opacity = Math.min(opacity, 0.18)
          }
          if (activeRelease && !isSameRelease && !pt.isFrontier && !isPinned) {
            opacity = Math.min(opacity, 0.25)
          }
          if (isHovered || isSelected || isSameRelease || isPinned) {
            opacity = 1
          }

          const fillColor =
            pt.model.creatorColor.toLowerCase() === '#1f1f1f' ||
            pt.model.creatorColor.toLowerCase() === '#000000'
              ? '#e4defa'
              : pt.model.creatorColor

          return (
            <g key={pt.model.id} style={{ opacity }} className="transition-opacity duration-150">
              {(pt.isFrontier || isPinned || isSelected || isHovered) && (
                <circle
                  cx={pt.cx}
                  cy={pt.cy}
                  r={pt.r + (isHovered || isSelected ? 5 : 3)}
                  fill="none"
                  stroke={isPinned || isSelected ? '#C394FF' : '#8842FD'}
                  strokeWidth={isHovered || isSelected ? 2 : 1.4}
                  strokeOpacity={isHovered || isSelected ? 0.95 : 0.65}
                />
              )}
              <circle
                cx={pt.cx}
                cy={pt.cy}
                r={isHovered || isSelected ? pt.r + 1.5 : pt.r}
                fill={fillColor}
                stroke="var(--bg-surface)"
                strokeWidth={1.3}
              />
            </g>
          )
        })}

        {/* Collision-Avoided Floating Pills */}
        <g className="pointer-events-none">
          {labels.map((lb) => {
            const isDim =
              activeRelease !== null &&
              activeRelease !== lb.model.releaseSlug &&
              !lb.isPinned
            const scoreVal = getScoreValue(lb.model, config.metric)
            const text = isMobile
              ? lb.model.shortName.replace(/\s*\([^)]+\)/, '')
              : `${lb.model.shortName} · ${scoreVal?.toFixed(1) ?? ''}`
            return (
              <g key={`lb-${lb.id}`} style={{ opacity: isDim ? 0.35 : 0.96 }}>
                <line
                  x1={lb.ax}
                  y1={lb.ay}
                  x2={lb.x + (lb.x > lb.ax ? 0 : lb.w)}
                  y2={lb.y + lb.h / 2}
                  stroke={lb.isPinned ? '#C394FF' : '#8842FD'}
                  strokeOpacity={0.35}
                  strokeWidth={1}
                />
                <rect
                  x={lb.x}
                  y={lb.y}
                  width={lb.w}
                  height={lb.h}
                  rx={6}
                  fill="var(--bg-surface)"
                  fillOpacity={0.92}
                  stroke={lb.isPinned ? '#C394FF' : lb.isFrontier ? 'rgba(136,66,253,0.55)' : 'var(--border-subtle)'}
                  strokeWidth={lb.isPinned ? 1.3 : 1}
                />
                {!isMobile && lb.model.creatorLogo && (
                  <image
                    href={lb.model.creatorLogo}
                    x={lb.x + 5}
                    y={lb.y + 4}
                    width={13}
                    height={13}
                  />
                )}
                <text
                  x={lb.x + (isMobile ? 6 : 22)}
                  y={lb.y + lb.h / 2 + 3.5}
                  className="fill-[var(--text-primary)] font-medium tabular-nums"
                  style={{ fontSize: isMobile ? 9.5 : 10.5 }}
                >
                  {text}
                </text>
              </g>
            )
          })}
        </g>
      </svg>

      {/* Rich Floating Inspector Tooltip (Desktop Hover) */}
      {!isMobile && focusModel && hoveredModel && (
        <div
          className="pointer-events-none absolute z-20 w-72 rounded-xl border border-[#8842FD]/40 bg-[var(--bg-surface)]/95 p-3 shadow-2xl backdrop-blur-md"
          style={{
            right: 14,
            bottom: 14,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {hoveredModel.creatorLogo && (
                <img
                  src={hoveredModel.creatorLogo}
                  alt={hoveredModel.creator}
                  className="h-5 w-5 rounded bg-white/90 p-0.5 object-contain shrink-0"
                />
              )}
              <div className="truncate">
                <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {hoveredModel.shortName}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  {hoveredModel.creator} · {hoveredModel.subFamily} · v{hoveredModel.generation}
                </div>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[#8842FD]/20 px-2 py-0.5 text-[10px] font-semibold text-[#C394FF]">
              {hoveredModel.reasoningEffort}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-lg bg-[var(--bg-surface-2)] p-2 text-center tabular-nums">
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">{metricMeta?.shortLabel}</div>
              <div className="text-sm font-bold text-[#C394FF]">
                {getScoreValue(hoveredModel, config.metric)?.toFixed(1) ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">单任务金额</div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {formatCost(hoveredModel.costPerTask)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-muted)]">单任务时间</div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {formatTime(hoveredModel.timePerTask)}
              </div>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--text-secondary)] tabular-nums">
            <span>吞吐 {hoveredModel.outputSpeed ? `${hoveredModel.outputSpeed.toFixed(0)} tok/s` : '—'}</span>
            <span>估算输出 {formatTokens(hoveredModel.estimatedOutputTokensPerTask)}</span>
            <span>{hoveredModel.isOpenWeights ? '开源' : '闭源'}</span>
          </div>
          <div className="mt-1.5 text-[10px] text-[var(--text-muted)]">
            单击查看甜点档分析 · 双击固定该型号思考曲线
          </div>
        </div>
      )}
    </div>
  )
}
