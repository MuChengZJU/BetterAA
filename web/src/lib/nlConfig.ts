import {
  DEFAULT_FILTER_CONFIG,
  EFFORT_ORDER,
  type FilterConfig,
  type ModelRecord,
  type ReasoningEffort,
} from '../types'
import { subFamilyKey } from './analytics'

export interface NLParseResult {
  patch: Partial<FilterConfig>
  summary: string
  appliedRules: string[]
}

const CREATOR_ALIASES: Record<string, string[]> = {
  OpenAI: ['openai', 'gpt', 'chatgpt', 'astra', 'luna', 'terra', 'sol'],
  Anthropic: ['anthropic', 'claude', 'opus', 'sonnet', 'haiku', 'fable'],
  Google: ['google', 'gemini', 'neon', 'carbon', 'helium', 'hydrogen'],
  DeepSeek: ['deepseek', '深度求索', 'ds'],
  Alibaba: ['alibaba', 'qwen', '千问', '通义', '阿里'],
  Kimi: ['kimi', 'moonshot', '月之暗面'],
  SpaceXAI: ['spacexai', 'xai', 'grok'],
  'Z.ai': ['z.ai', 'glm', '智谱', 'zhipu'],
  MiniMax: ['minimax', '稀宇'],
  Meta: ['meta', 'llama', 'muse'],
  Mistral: ['mistral'],
  NVIDIA: ['nvidia', 'nemotron'],
}

const US_TOP = ['OpenAI', 'Anthropic', 'Google', 'SpaceXAI']
const CN_TOP = ['DeepSeek', 'Alibaba', 'Kimi', 'Z.ai', 'MiniMax']

/**
 * Instant, zero-key Chinese/English Natural Language -> FilterConfig parser.
 * Also supports optional OpenAI-compatible API calls when configured in Settings.
 */
export function parseNaturalLanguageConfig(
  prompt: string,
  allModels: ModelRecord[],
  current: FilterConfig
): NLParseResult {
  const text = prompt.trim()
  const lower = text.toLowerCase()
  const patch: Partial<FilterConfig> = {}
  const rules: string[] = []

  if (/^(重置|清空|reset|clear|全部|默认)/i.test(text)) {
    return {
      patch: { ...DEFAULT_FILTER_CONFIG },
      summary: '已重置为默认全量帕累托视图',
      appliedRules: ['重置所有筛选器'],
    }
  }

  // 1. Creator detection
  const matchedCreators = new Set<string>()
  if (/中美头部|中美主流|中美一线/.test(text)) {
    ;[...US_TOP, ...CN_TOP].forEach((c) => matchedCreators.add(c))
    rules.push('厂商: 中美头部模型')
  } else if (/御三家|美国头部|海外御三家|三巨头/.test(text)) {
    ;['OpenAI', 'Anthropic', 'Google'].forEach((c) => matchedCreators.add(c))
    rules.push('厂商: OpenAI / Anthropic / Google')
  } else if (/国产|国内|中国/.test(text)) {
    CN_TOP.forEach((c) => matchedCreators.add(c))
    rules.push('厂商: 国内主流厂商')
  } else {
    for (const [creator, aliases] of Object.entries(CREATOR_ALIASES)) {
      if (aliases.some((a) => new RegExp(`(^|[^a-z])${a}([^a-z]|$)`, 'i').test(lower) || text.includes(a))) {
        matchedCreators.add(creator)
      }
    }
    if (matchedCreators.size > 0) {
      rules.push(`厂商: ${Array.from(matchedCreators).join(', ')}`)
    }
  }
  if (matchedCreators.size > 0) {
    patch.creators = Array.from(matchedCreators)
  }

  // 2. Sub-family detection
  const allSubFamilies = new Map<string, { creator: string; subFamily: string }>()
  for (const m of allModels) {
    if (m.intelligenceIndex === null) continue
    const k = subFamilyKey(m.creator, m.subFamily)
    if (!allSubFamilies.has(k)) {
      allSubFamilies.set(k, { creator: m.creator, subFamily: m.subFamily })
    }
  }
  const matchedSubs: string[] = []
  for (const [k, info] of allSubFamilies.entries()) {
    const sf = info.subFamily.toLowerCase()
    if (sf.length >= 3 && new RegExp(`(^|[^a-z])${sf}([^a-z]|$)`, 'i').test(lower)) {
      matchedSubs.push(k)
    }
  }
  if (matchedSubs.length > 0) {
    patch.subFamilies = matchedSubs
    rules.push(`子系列: ${matchedSubs.map((s) => s.split('::')[1]).join(', ')}`)
  }

  // 3. Pinned releases (e.g. "GPT-6.3 Astra", "Claude Opus 5.6")
  const releaseSlugs = new Map<string, string>()
  for (const m of allModels) {
    if (m.intelligenceIndex !== null) {
      releaseSlugs.set(m.releaseSlug, m.releaseName)
    }
  }
  const pinned: string[] = []
  for (const [slug, relName] of releaseSlugs.entries()) {
    if (lower.includes(relName.toLowerCase()) || lower.includes(slug)) {
      pinned.push(slug)
    }
  }
  if (pinned.length > 0) {
    patch.pinnedReleases = pinned
    patch.showEffortCurves = true
    rules.push(`高亮思考轨迹: ${pinned.map((s) => releaseSlugs.get(s)).join(', ')}`)
  }

  // 4. Latest generation toggle
  if (/最新一代|仅最新|最新代际|去重历史|latest/i.test(text)) {
    patch.latestGenOnly = true
    rules.push('仅看各子系列最新代际')
  } else if (/全代际|所有版本|代际演进|历史版本/.test(text)) {
    patch.latestGenOnly = false
    if (/演进|连线|对比代际/.test(text)) {
      patch.showGenCurves = true
      rules.push('开启代际演进连线')
    }
  }

  // 5. Reasoning effort
  const matchedEfforts = new Set<ReasoningEffort>()
  if (/全档位|所有思考|全部档位/.test(text)) {
    patch.efforts = []
    patch.showEffortCurves = true
    rules.push('展开全部思考档位')
  } else {
    for (const ef of EFFORT_ORDER) {
      if (new RegExp(`(^|[^a-z])${ef}([^a-z]|$)`, 'i').test(lower)) {
        matchedEfforts.add(ef)
      }
    }
    if (/仅看?最高|只要?满血|最高档/.test(text)) {
      matchedEfforts.add('max')
      matchedEfforts.add('xhigh')
    }
    if (/低思考|快速档|轻量档/.test(text)) {
      matchedEfforts.add('minimal')
      matchedEfforts.add('low')
      matchedEfforts.add('non-reasoning')
    }
    if (/中档|性价比档/.test(text)) {
      matchedEfforts.add('low')
      matchedEfforts.add('medium')
      matchedEfforts.add('high')
    }
    if (matchedEfforts.size > 0) {
      patch.efforts = Array.from(matchedEfforts)
      rules.push(`思考档位: ${Array.from(matchedEfforts).join(', ')}`)
    }
  }

  // 6. Open weights
  if (/开源|open[\s-]?weight/i.test(text)) {
    patch.openWeights = 'open'
    rules.push('仅看开源权重模型')
  } else if (/闭源|商业|proprietary/i.test(text)) {
    patch.openWeights = 'proprietary'
    rules.push('仅看闭源 API 模型')
  }

  // 7. Axis, scale & layout
  if (/双图|并排|同屏|同时看钱和时间/.test(text)) {
    patch.dualChart = true
    rules.push('开启双帕累托图联动')
  } else if (/时间.*金额|金额.*时间|成本.*耗时/.test(text)) {
    patch.axisMode = 'cost-time'
    rules.push('坐标轴: 金额 × 耗时')
  } else if (/时间|耗时|速度|快|latency|time/i.test(text) && !/预算|美元|\$|成本/.test(text)) {
    patch.axisMode = 'score-time'
    rules.push('坐标轴: 得分 × 单任务时间')
  } else if (/成本|金额|预算|便宜|性价比|cost/i.test(text)) {
    patch.axisMode = 'score-cost'
  }

  if (/线性坐标|linear/i.test(text)) {
    patch.xScale = 'linear'
    rules.push('横轴: 线性坐标')
  } else if (/对数|log/i.test(text)) {
    patch.xScale = 'log'
    rules.push('横轴: 对数坐标 (Log10)')
  }

  // 8. Metric switching
  if (/代码|编程|coding|frontiercode/i.test(text)) {
    patch.metric = 'frontiercode-2-0'
    rules.push('纵轴指标: FrontierCode 2.0')
  } else if (/终端|terminal/i.test(text)) {
    patch.metric = 'terminalbench-4-1'
    rules.push('纵轴指标: TerminalBench 4.1')
  } else if (/agent|智能体|自动化/i.test(text)) {
    patch.metric = 'automationbench-aa'
    rules.push('纵轴指标: AutomationBench AA')
  } else if (/hle|人类最后/i.test(text)) {
    patch.metric = 'hle-diamond'
    rules.push('纵轴指标: HLE Diamond')
  } else if (/物理|physics/i.test(text)) {
    patch.metric = 'frontierphysics'
    rules.push('纵轴指标: FrontierPhysics')
  }

  // 9. Numeric constraints: maxCost, maxTime, minScore
  const costMatch =
    text.match(/(?:不超过|小于|低于|以内|<=|≤|budget|under|max\s*cost)\s*\$?\s*(\d+(?:\.\d+)?)\s*(?:美元|刀|usd|块|\$)?/i) ||
    text.match(/\$(\d+(?:\.\d+)?)\s*(?:以内|以下|封顶)/) ||
    text.match(/(\d+(?:\.\d+)?)\s*(?:美元|刀|usd)\s*(?:以内|以下|封顶)/i)
  if (costMatch) {
    patch.maxCost = parseFloat(costMatch[1])
    rules.push(`预算上限: ≤ $${patch.maxCost}/task`)
  }

  const timeMinMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:分钟|min)\s*(?:以内|以下)/i)
  const timeSecMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:秒|s|sec)\s*(?:以内|以下)/i)
  if (timeMinMatch) {
    patch.maxTime = Math.round(parseFloat(timeMinMatch[1]) * 60)
    rules.push(`耗时上限: ≤ ${timeMinMatch[1]} 分钟`)
  } else if (timeSecMatch) {
    patch.maxTime = Math.round(parseFloat(timeSecMatch[1]))
    rules.push(`耗时上限: ≤ ${patch.maxTime} 秒`)
  }

  const scoreMatch = text.match(/(\d+(?:\.\d+)?)\s*分\s*(?:以上|起)/)
  if (scoreMatch) {
    patch.minScore = parseFloat(scoreMatch[1])
    rules.push(`得分下限: ≥ ${patch.minScore}`)
  }

  if (rules.length === 0) {
    // Fallback to keyword search
    patch.searchQuery = text
    rules.push(`关键词搜索: "${text}"`)
  } else {
    patch.searchQuery = ''
  }

  return {
    patch,
    summary: `已应用 ${rules.length} 项配置：${rules.join(' · ')}`,
    appliedRules: rules,
  }
}

export interface LlmEndpointConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export async function callOptionalOpenAIConfig(
  prompt: string,
  allModels: ModelRecord[],
  current: FilterConfig,
  endpoint: LlmEndpointConfig
): Promise<NLParseResult & { commentary?: string }> {
  const creators = Array.from(new Set(allModels.filter((m) => m.intelligenceIndex !== null).map((m) => m.creator)))
  const releases = Array.from(
    new Set(allModels.filter((m) => m.intelligenceIndex !== null).map((m) => `${m.releaseSlug} (${m.releaseName})`))
  ).slice(0, 60)

  const systemPrompt = `You are the configuration controller for BetterAA (Artificial Analysis Pareto Explorer).
Convert the user's Chinese or English request into a JSON object with two keys:
1. "patch": a partial FilterConfig JSON object. Allowed keys:
   - creators: string[] (from: ${creators.join(', ')})
   - latestGenOnly: boolean
   - efforts: string[] (from: ${EFFORT_ORDER.join(', ')})
   - openWeights: "all" | "open" | "proprietary"
   - axisMode: "score-cost" | "score-time" | "cost-time"
   - xScale: "log" | "linear"
   - dualChart: boolean
   - showParetoLine: boolean
   - showEffortCurves: boolean
   - showGenCurves: boolean
   - maxCost: number | null (USD per task)
   - maxTime: number | null (seconds per task)
   - minScore: number | null
   - pinnedReleases: string[] (release slugs from: ${releases.join(', ')})
2. "commentary": a crisp 1-2 sentence Chinese insight explaining the filter choice.
Return ONLY valid JSON.`

  const res = await fetch(`${endpoint.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${endpoint.apiKey}`,
    },
    body: JSON.stringify({
      model: endpoint.model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Current config: ${JSON.stringify(current)}\nUser request: ${prompt}` },
      ],
    }),
  })
  if (!res.ok) {
    throw new Error(`LLM API returned ${res.status}`)
  }
  const data = await res.json()
  const content = data.choices?.[0]?.message?.content ?? '{}'
  const parsed = JSON.parse(content)
  return {
    patch: parsed.patch ?? {},
    summary: parsed.commentary ?? '已通过 LLM 应用自定义视图配置',
    appliedRules: Object.keys(parsed.patch ?? {}),
    commentary: parsed.commentary,
  }
}
