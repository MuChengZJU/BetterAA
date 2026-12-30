export const EFFORT_ORDER = [
  "non-reasoning",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "persistent",
  "reasoning",
];

export const EFFORT_LABELS = {
  "non-reasoning": "非推理",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Xhigh",
  max: "Max",
  persistent: "Persistent",
  reasoning: "推理 · 档位未知",
};

export const effortRank = (value) => {
  const i = EFFORT_ORDER.indexOf(value);
  return i === -1 ? EFFORT_ORDER.length : i;
};

export const effortLabel = (value) =>
  EFFORT_LABELS[value] || (value ? String(value) : "档位未知");

export function versionTuple(text) {
  const out = [];
  const re = /(\d+(?:\.\d+)?)([a-zA-Z]*)/g;
  let m;
  while ((m = re.exec(String(text)))) {
    if (/^(B|K|M|GB)$/i.test(m[2])) continue;
    const v = Number(m[1]);
    if (v < 100) out.push(v);
  }
  return out.length ? out : [0];
}

export function compareVersions(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

export function parseTaxonomy(provider, releaseName, fallbackFamily) {
  const rel = String(releaseName || "").trim();
  const make = (family, subFamily, generation) => ({
    family: family || fallbackFamily || provider,
    subFamily,
    generation,
    version: versionTuple(generation === "latest" ? "4" : generation),
  });

  let m = rel.match(/^GPT[-\s]?(\d+(?:\.\d+)?)\s+([A-Za-z]+)(.*)$/);
  if (m) return make("GPT", m[2], m[1]);

  m = rel.match(/^(gpt-oss|o\d+)[-\s]?(.*)$/i);
  if (m && provider === "OpenAI")
    return make(m[1].toUpperCase(), m[2].trim() || m[1].toUpperCase(), m[1]);

  m = rel.match(/^Claude\s+([A-Za-z]+)\s+(\d+(?:\.\d+)?)(.*)$/);
  if (m) return make("Claude", m[1], m[2]);

  m = rel.match(/^Gemini\s+(\d+(?:\.\d+)?)\s+([A-Za-z]+)(.*)$/);
  if (m) return make("Gemini", m[2], m[1]);

  m = rel.match(/^Gemini\s+([A-Za-z]+)(?:\s+(\d+(?:\.\d+)?))?$/);
  if (m) return make("Gemini", m[1], m[2] || "latest");

  m = rel.match(/^Muse\s+([A-Za-z]+)(?:\s+(Full|\d+(?:\.\d+)?))?/);
  if (m)
    return make(
      "Muse",
      m[1] + (m[2] === "Full" ? " Full" : ""),
      m[2] && m[2] !== "Full" ? m[2] : "1.0",
    );

  m = rel.match(/^DeepSeek\s+([VR]\d+(?:\.\d+)?)\s*([A-Za-z]+)?/);
  if (m)
    return make(
      "DeepSeek",
      m[2] || (m[1].startsWith("R") ? "R-Series" : "Base"),
      m[1],
    );

  m = rel.match(/^Qwen(\d+(?:\.\d+)?)\s+(.+)$/);
  if (m) return make("Qwen", m[2].trim().split(/\s+/)[0], m[1]);

  m = rel.match(/^Kimi\s+K(\d+(?:\.\d+)?)\s*(.*)$/);
  if (m) return make("Kimi", m[2].trim() || "Standard", `K${m[1]}`);

  m = rel.match(/^Grok\s+(\d+(?:\.\d+)?)\s*(.*)$/);
  if (m) return make("Grok", m[2].trim() || "Flagship", m[1]);

  m = rel.match(/^GLM[-\s]?(\d+(?:\.\d+)?)\s*(.*)$/);
  if (m) return make("GLM", m[2].trim() || "Flagship", m[1]);

  m = rel.match(/^MiniMax[-\s]?M?(\d+(?:\.\d+)?)\s*(.*)$/i);
  if (m) return make("MiniMax", m[2].trim() || "M-Series", `M${m[1]}`);

  const tokens = rel.split(/\s+/);
  const nonNum = tokens.slice(1).filter((t) => !/^\d+(?:\.\d+)?$/.test(t));
  const nums = versionTuple(rel);
  const gen = nums[0]
    ? nums.map((n) => (Number.isInteger(n) ? String(n) : String(n))).join(".")
    : "1";
  return make(tokens[0] || fallbackFamily || provider, nonNum.slice(0, 2).join(" ") || "Core", gen);
}

export function decorateModels(models = []) {
  const decorated = models.map((m) => {
    const tax = parseTaxonomy(m.provider, m.model, m.family);
    const rawEffort = m.effort || "unknown";
    return {
      ...m,
      family: m.family || tax.family,
      subFamily: tax.subFamily,
      generation: tax.generation,
      version: tax.version,
      subKey: `${m.family || tax.family}::${tax.subFamily}`,
      effortKey: rawEffort,
      effortRank: effortRank(rawEffort),
    };
  });
  const latest = new Map();
  for (const m of decorated) {
    const key = `${m.provider}::${m.subKey}`;
    const prev = latest.get(key);
    if (!prev || compareVersions(m.version, prev.version) > 0) latest.set(key, m);
  }
  return decorated.map((m) => ({
    ...m,
    isLatest: m.id === latest.get(`${m.provider}::${m.subKey}`).id,
  }));
}
