export type ReasoningEffort =
  | 'non-reasoning'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'persistent'

export const EFFORT_ORDER: ReasoningEffort[] = [
  'non-reasoning',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'persistent',
]

export const EFFORT_LABELS: Record<ReasoningEffort, string> = {
  'non-reasoning': 'Non-Reason',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'XHigh',
  max: 'Max',
  persistent: 'Persistent',
}

export type AxisMode = 'score-cost' | 'score-time' | 'cost-time'
export type ScaleMode = 'log' | 'linear'
export type OpenWeightFilter = 'all' | 'open' | 'proprietary'

export type ScoreMetric =
  | 'intelligenceIndex'
  | 'omniscience'
  | 'frontiercode-2-0'
  | 'terminalbench-4-1'
  | 'hle-diamond'
  | 'critpt-v2-hard'
  | 'automationbench-aa'
  | 'mmmu-pro'
  | 'frontierphysics'
  | 'gdp-pdf'

export const SCORE_METRICS: { id: ScoreMetric; label: string; shortLabel: string; scale100?: boolean }[] = [
  { id: 'intelligenceIndex', label: 'Intelligence Index v5.1', shortLabel: 'Intelligence' },
  { id: 'omniscience', label: 'Omniscience', shortLabel: 'Omniscience' },
  { id: 'frontiercode-2-0', label: 'FrontierCode 2.0', shortLabel: 'Coding', scale100: true },
  { id: 'terminalbench-4-1', label: 'TerminalBench 4.1', shortLabel: 'Terminal', scale100: true },
  { id: 'automationbench-aa', label: 'AutomationBench AA', shortLabel: 'Agentic', scale100: true },
  { id: 'hle-diamond', label: "HLE Diamond", shortLabel: 'HLE', scale100: true },
  { id: 'critpt-v2-hard', label: 'CritPt v2 Hard', shortLabel: 'CritPt', scale100: true },
  { id: 'frontierphysics', label: 'FrontierPhysics', shortLabel: 'Physics', scale100: true },
  { id: 'gdp-pdf', label: 'GDP-PDF', shortLabel: 'GDP-PDF', scale100: true },
  { id: 'mmmu-pro', label: 'MMMU-Pro', shortLabel: 'MMMU-Pro', scale100: true },
]

export interface ModelRecord {
  id: string
  name: string
  shortName: string
  releaseSlug: string
  releaseName: string
  suffix: string | null
  creator: string
  creatorColor: string
  creatorLogo: string
  remoteLogo: string
  family: string
  subFamily: string
  generation: string
  versionTuple: number[]
  isLatestInSubFamily: boolean
  reasoningEffort: ReasoningEffort
  effortRank: number
  isReasoning: boolean
  isOpenWeights: boolean
  deprecated: boolean
  parameters: number | null
  priceClass: string | null
  contextWindowTokens: number | null
  intelligenceIndex: number | null
  omniscience: number | null
  costPerTask: number | null
  timePerTask: number | null
  estimatedOutputTokensPerTask: number | null
  price1mInputTokens: number | null
  price1mOutputTokens: number | null
  cacheHitPrice: number | null
  cacheWritePrice: number | null
  outputSpeed: number | null
  timeToFirstToken: number | null
  timeToFirstAnswerToken: number | null
  scores: Record<string, number>
  isGlobalParetoCost: boolean
  isGlobalParetoTime: boolean
}

export interface SnapshotPayload {
  fetchedAt: string
  source: string
  attribution: string
  totalModels: number
  scoredModels: number
  models: ModelRecord[]
}

export interface SnapshotIndexEntry {
  filename: string
  fetchedAt: string
  totalModels: number
  scoredModels: number
}

export interface FilterConfig {
  /** Level 1: selected creators (empty = all) */
  creators: string[]
  /** Level 2: selected "Creator::SubFamily" keys (empty = all) */
  subFamilies: string[]
  /** Level 3: keep only latest generation per (creator, family, subFamily) */
  latestGenOnly: boolean
  /** Level 4: selected reasoning efforts (empty = all) */
  efforts: ReasoningEffort[]
  /** Open weights filter */
  openWeights: OpenWeightFilter
  /** Free-text search on name/release/creator */
  searchQuery: string
  /** Score metric for Y axis */
  metric: ScoreMetric
  /** Axis mode */
  axisMode: AxisMode
  /** Log or linear scale for X axis (and Y in cost-time mode) */
  xScale: ScaleMode
  /** Dual linked charts on wide 4K screens */
  dualChart: boolean
  /** Visual layers */
  showParetoLine: boolean
  showNearFrontierBand: boolean
  showEffortCurves: boolean
  showGenCurves: boolean
  showZeroCostDock: boolean
  dimNonFrontier: boolean
  encodeThirdDim: boolean
  /** Hard constraints (also draws feasible box on chart) */
  maxCost: number | null
  maxTime: number | null
  minScore: number | null
  /** Explicitly pinned / highlighted release slugs */
  pinnedReleases: string[]
}

export const DEFAULT_FILTER_CONFIG: FilterConfig = {
  creators: [],
  subFamilies: [],
  latestGenOnly: false,
  efforts: [],
  openWeights: 'all',
  searchQuery: '',
  metric: 'intelligenceIndex',
  axisMode: 'score-cost',
  xScale: 'log',
  dualChart: false,
  showParetoLine: true,
  showNearFrontierBand: false,
  showEffortCurves: true,
  showGenCurves: false,
  showZeroCostDock: true,
  dimNonFrontier: false,
  encodeThirdDim: false,
  maxCost: null,
  maxTime: null,
  minScore: null,
  pinnedReleases: [],
}

export interface EffortStepAnalysis {
  model: ModelRecord
  score: number
  cost: number | null
  time: number | null
  deltaScore: number | null
  deltaCost: number | null
  deltaTime: number | null
  scorePerDollar: number | null
  tag: 'baseline' | 'sweet-spot' | 'efficient' | 'diminishing' | 'dominated'
}

export interface RoutingRecommendation {
  feasibleCount: number
  primary: ModelRecord | null
  valueFallback: ModelRecord | null
  fastest: ModelRecord | null
}

export interface SnapshotDiffSummary {
  previousFetchedAt: string
  addedModels: ModelRecord[]
  removedNames: string[]
  changedModels: {
    model: ModelRecord
    prevScore: number | null
    prevCost: number | null
    deltaScore: number | null
    deltaCost: number | null
  }[]
  newFrontierBreakthroughs: ModelRecord[]
}
