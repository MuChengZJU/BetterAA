import {
  type AxisMode,
  type EffortStepAnalysis,
  type FilterConfig,
  type ModelRecord,
  type RoutingRecommendation,
  type ScoreMetric,
  SCORE_METRICS,
  type SnapshotDiffSummary,
  type SnapshotPayload,
} from '../types'

export function getScoreValue(model: ModelRecord, metric: ScoreMetric): number | null {
  if (metric === 'intelligenceIndex') return model.intelligenceIndex
  if (metric === 'omniscience') return model.omniscience
  const raw = model.scores?.[metric]
  if (raw === undefined || raw === null) return null
  const meta = SCORE_METRICS.find((m) => m.id === metric)
  return meta?.scale100 ? raw * 100 : raw
}

export function getAxisValues(
  model: ModelRecord,
  axisMode: AxisMode,
  metric: ScoreMetric
): { x: number | null; y: number | null; z: number | null } {
  const score = getScoreValue(model, metric)
  const cost = model.costPerTask
  const time = model.timePerTask
  if (axisMode === 'score-cost') return { x: cost, y: score, z: time }
  if (axisMode === 'score-time') return { x: time, y: score, z: cost }
  return { x: cost, y: time, z: score }
}

export function subFamilyKey(creator: string, subFamily: string): string {
  return `${creator}::${subFamily}`
}

export function filterModels(models: ModelRecord[], config: FilterConfig): ModelRecord[] {
  const q = config.searchQuery.trim().toLowerCase()
  const creatorSet = new Set(config.creators)
  const subSet = new Set(config.subFamilies)
  const effortSet = new Set(config.efforts)
  const pinnedSet = new Set(config.pinnedReleases)

  return models.filter((m) => {
    const score = getScoreValue(m, config.metric)
    if (score === null) return false

    // Always allow explicitly pinned releases through creator/subFamily filters if needed?
    // Keep orthogonal semantics clean: apply all active filters.
    if (creatorSet.size > 0 && !creatorSet.has(m.creator)) return false
    if (subSet.size > 0 && !subSet.has(subFamilyKey(m.creator, m.subFamily))) return false
    if (config.latestGenOnly && !m.isLatestInSubFamily && !pinnedSet.has(m.releaseSlug)) return false
    if (effortSet.size > 0 && !effortSet.has(m.reasoningEffort)) return false

    if (config.openWeights === 'open' && !m.isOpenWeights) return false
    if (config.openWeights === 'proprietary' && m.isOpenWeights) return false

    if (q) {
      const hay = `${m.name} ${m.shortName} ${m.creator} ${m.family} ${m.subFamily} ${m.releaseName} ${m.reasoningEffort}`.toLowerCase()
      if (!hay.includes(q)) return false
    }

    return true
  })
}

export function isWithinConstraints(model: ModelRecord, config: FilterConfig): boolean {
  const score = getScoreValue(model, config.metric)
  if (config.minScore !== null && (score === null || score < config.minScore)) return false
  if (config.maxCost !== null && (model.costPerTask === null || model.costPerTask > config.maxCost)) return false
  if (config.maxTime !== null && (model.timePerTask === null || model.timePerTask > config.maxTime)) return false
  return true
}

export interface ParetoComputation {
  frontierIds: Set<string>
  frontierOrdered: ModelRecord[]
  nearFrontierIds: Set<string>
  effortCurves: { releaseSlug: string; releaseName: string; creator: string; color: string; models: ModelRecord[] }[]
  genCurves: { key: string; label: string; creator: string; color: string; models: ModelRecord[] }[]
}

export function computeParetoAndCurves(
  models: ModelRecord[],
  axisMode: AxisMode,
  metric: ScoreMetric
): ParetoComputation {
  // For score-cost & score-time: minimize X, maximize Y.
  // For cost-time: minimize X, minimize Y.
  const minimizeY = axisMode === 'cost-time'

  const valid = models
    .map((m) => ({ m, ...getAxisValues(m, axisMode, metric) }))
    .filter((p): p is { m: ModelRecord; x: number; y: number; z: number | null } => {
      if (p.x === null || p.y === null) return false
      if (p.x <= 0) return false
      if (minimizeY && p.y <= 0) return false
      return true
    })

  valid.sort((a, b) => {
    if (a.x !== b.x) return a.x - b.x
    return minimizeY ? a.y - b.y : b.y - a.y
  })

  const frontierOrdered: ModelRecord[] = []
  const frontierIds = new Set<string>()
  const frontierPoints: { x: number; y: number }[] = []

  let bestY = minimizeY ? Infinity : -Infinity
  for (const pt of valid) {
    const isBetter = minimizeY ? pt.y < bestY : pt.y > bestY
    if (isBetter) {
      frontierIds.add(pt.m.id)
      frontierOrdered.push(pt.m)
      frontierPoints.push({ x: pt.x, y: pt.y })
      bestY = pt.y
    }
  }

  // Near-frontier band: within 3.0 score points of the frontier envelope at the same X
  const nearFrontierIds = new Set<string>()
  if (!minimizeY && frontierPoints.length >= 2) {
    for (const pt of valid) {
      if (frontierIds.has(pt.m.id)) {
        nearFrontierIds.add(pt.m.id)
        continue
      }
      // Find frontier Y at pt.x (step envelope: max frontier y with fx <= pt.x)
      let envY = -Infinity
      for (const fp of frontierPoints) {
        if (fp.x <= pt.x && fp.y > envY) envY = fp.y
      }
      if (envY !== -Infinity && envY - pt.y <= 3.0) {
        nearFrontierIds.add(pt.m.id)
      }
    }
  }

  // Effort scaling curves: group by releaseSlug, sort by effortRank
  const byRelease = new Map<string, ModelRecord[]>()
  for (const m of models) {
    const { x, y } = getAxisValues(m, axisMode, metric)
    if (x === null || y === null || x <= 0) continue
    const list = byRelease.get(m.releaseSlug) ?? []
    list.push(m)
    byRelease.set(m.releaseSlug, list)
  }
  const effortCurves = Array.from(byRelease.entries())
    .filter(([, list]) => list.length >= 2)
    .map(([releaseSlug, list]) => {
      list.sort((a, b) => a.effortRank - b.effortRank)
      return {
        releaseSlug,
        releaseName: list[0].releaseName,
        creator: list[0].creator,
        color: list[0].creatorColor,
        models: list,
      }
    })

  // Generation evolution curves: for each (creator, family), connect highest-scoring point of each releaseSlug sorted by versionTuple
  const byFamily = new Map<string, Map<string, ModelRecord>>()
  for (const m of models) {
    const { x, y } = getAxisValues(m, axisMode, metric)
    if (x === null || y === null || x <= 0) continue
    const famKey = `${m.creator}::${m.family}`
    const relMap = byFamily.get(famKey) ?? new Map<string, ModelRecord>()
    const prev = relMap.get(m.releaseSlug)
    const curScore = getScoreValue(m, metric) ?? -1
    const prevScore = prev ? (getScoreValue(prev, metric) ?? -1) : -1
    if (!prev || curScore > prevScore) {
      relMap.set(m.releaseSlug, m)
    }
    byFamily.set(famKey, relMap)
  }

  const genCurves = Array.from(byFamily.entries())
    .map(([key, relMap]) => {
      const list = Array.from(relMap.values())
      list.sort((a, b) => {
        const len = Math.max(a.versionTuple.length, b.versionTuple.length)
        for (let i = 0; i < len; i++) {
          const av = a.versionTuple[i] ?? 0
          const bv = b.versionTuple[i] ?? 0
          if (av !== bv) return av - bv
        }
        return (getScoreValue(a, metric) ?? 0) - (getScoreValue(b, metric) ?? 0)
      })
      return {
        key,
        label: `${list[0].creator} ${list[0].family}`,
        creator: list[0].creator,
        color: list[0].creatorColor,
        models: list,
      }
    })
    .filter((g) => g.models.length >= 2)

  return { frontierIds, frontierOrdered, nearFrontierIds, effortCurves, genCurves }
}

export function analyzeEffortSweetSpot(
  allModels: ModelRecord[],
  releaseSlug: string,
  metric: ScoreMetric
): EffortStepAnalysis[] {
  const group = allModels
    .filter((m) => m.releaseSlug === releaseSlug && getScoreValue(m, metric) !== null)
    .sort((a, b) => a.effortRank - b.effortRank)

  if (group.length === 0) return []

  const steps: EffortStepAnalysis[] = []
  let bestEffIdx = -1
  let bestEffVal = -Infinity

  for (let i = 0; i < group.length; i++) {
    const m = group[i]
    const score = getScoreValue(m, metric)!
    const cost = m.costPerTask
    const time = m.timePerTask
    if (i === 0) {
      steps.push({
        model: m,
        score,
        cost,
        time,
        deltaScore: null,
        deltaCost: null,
        deltaTime: null,
        scorePerDollar: null,
        tag: 'baseline',
      })
      continue
    }
    const prev = steps[i - 1]
    const deltaScore = score - prev.score
    const deltaCost = cost !== null && prev.cost !== null ? cost - prev.cost : null
    const deltaTime = time !== null && prev.time !== null ? time - prev.time : null
    const scorePerDollar =
      deltaCost !== null && deltaCost > 0.0001 ? deltaScore / deltaCost : null

    let tag: EffortStepAnalysis['tag'] = 'efficient'
    if (deltaScore <= 0 && (deltaCost ?? 0) >= 0) {
      tag = 'dominated'
    } else if (scorePerDollar !== null && scorePerDollar < 1.0 && deltaCost !== null && deltaCost > 1.5) {
      tag = 'diminishing'
    }

    if (scorePerDollar !== null && deltaScore > 0 && scorePerDollar > bestEffVal) {
      bestEffVal = scorePerDollar
      bestEffIdx = i
    }

    steps.push({
      model: m,
      score,
      cost,
      time,
      deltaScore,
      deltaCost,
      deltaTime,
      scorePerDollar,
      tag,
    })
  }

  if (bestEffIdx > 0 && steps[bestEffIdx].tag !== 'dominated') {
    steps[bestEffIdx].tag = 'sweet-spot'
  }
  return steps
}

export function computeRoutingRecommendation(
  models: ModelRecord[],
  config: FilterConfig
): RoutingRecommendation {
  const feasible = models.filter((m) => isWithinConstraints(m, config))
  if (feasible.length === 0) {
    return { feasibleCount: 0, primary: null, valueFallback: null, fastest: null }
  }

  const byScore = [...feasible].sort(
    (a, b) => (getScoreValue(b, config.metric) ?? -1) - (getScoreValue(a, config.metric) ?? -1)
  )
  const primary = byScore[0]
  const primaryScore = getScoreValue(primary, config.metric) ?? 0

  // Value fallback: highest score/cost ratio among models within 12 pts of primary (or cheapest >= 80% of primary score)
  const priced = feasible.filter((m) => m.costPerTask !== null && m.costPerTask > 0)
  const nearTop = priced.filter((m) => (getScoreValue(m, config.metric) ?? 0) >= primaryScore * 0.8)
  const valuePool = nearTop.length > 0 ? nearTop : priced
  const valueFallback =
    [...valuePool].sort((a, b) => (a.costPerTask ?? Infinity) - (b.costPerTask ?? Infinity))[0] ?? null

  const timed = feasible.filter((m) => m.timePerTask !== null && m.timePerTask > 0)
  const fastest =
    [...timed].sort((a, b) => (a.timePerTask ?? Infinity) - (b.timePerTask ?? Infinity))[0] ?? null

  return {
    feasibleCount: feasible.length,
    primary,
    valueFallback: valueFallback?.id === primary.id ? (valuePool[1] ?? valueFallback) : valueFallback,
    fastest,
  }
}

export function computeSnapshotDiff(
  current: SnapshotPayload,
  previous: SnapshotPayload
): SnapshotDiffSummary {
  const prevMap = new Map(previous.models.map((m) => [m.id, m]))
  const curMap = new Map(current.models.map((m) => [m.id, m]))

  const addedModels: ModelRecord[] = []
  const changedModels: SnapshotDiffSummary['changedModels'] = []
  const newFrontierBreakthroughs: ModelRecord[] = []

  for (const m of current.models) {
    const prev = prevMap.get(m.id)
    if (!prev) {
      if (m.intelligenceIndex !== null) addedModels.push(m)
      if (m.isGlobalParetoCost) newFrontierBreakthroughs.push(m)
      continue
    }
    const ds =
      m.intelligenceIndex !== null && prev.intelligenceIndex !== null
        ? m.intelligenceIndex - prev.intelligenceIndex
        : null
    const dc =
      m.costPerTask !== null && prev.costPerTask !== null ? m.costPerTask - prev.costPerTask : null
    if ((ds !== null && Math.abs(ds) >= 0.2) || (dc !== null && Math.abs(dc) >= 0.01)) {
      changedModels.push({
        model: m,
        prevScore: prev.intelligenceIndex,
        prevCost: prev.costPerTask,
        deltaScore: ds,
        deltaCost: dc,
      })
    }
    if (m.isGlobalParetoCost && !prev.isGlobalParetoCost) {
      newFrontierBreakthroughs.push(m)
    }
  }

  const removedNames = previous.models
    .filter((m) => !curMap.has(m.id) && m.intelligenceIndex !== null)
    .map((m) => m.shortName)

  return {
    previousFetchedAt: previous.fetchedAt,
    addedModels,
    removedNames,
    changedModels,
    newFrontierBreakthroughs,
  }
}

export function formatCost(cost: number | null): string {
  if (cost === null) return '—'
  if (cost === 0) return '$0.00'
  if (cost < 0.01) return `$${cost.toFixed(4)}`
  if (cost < 1) return `$${cost.toFixed(3)}`
  return `$${cost.toFixed(2)}`
}

export function formatTime(sec: number | null): string {
  if (sec === null) return '—'
  if (sec === 0) return '0s'
  if (sec < 60) return `${sec.toFixed(0)}s`
  const min = sec / 60
  if (min < 10) return `${min.toFixed(1)}m`
  return `${Math.round(min)}m`
}

export function formatTokens(tokens: number | null): string {
  if (tokens === null) return '—'
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}k`
  return String(tokens)
}
