export const familyColors = {
  GPT: "#0d9488",
  Claude: "#d97757",
  Gemini: "#3b82f6",
  Muse: "#6366f1",
  Kimi: "#334155",
  DeepSeek: "#4f6bf5",
  Qwen: "#9333ea",
  GLM: "#2563eb",
  Grok: "#475569",
  Mistral: "#f97316",
  MiniMax: "#e11d48",
  Step: "#0ea5e9",
  Ling: "#16a34a",
  SubQ: "#7c3aed",
  Amazon: "#d97706",
  ERNIE: "#2563eb",
  Inkling: "#0891b2",
  "MiMo": "#ea580c",
  Solar: "#ca8a04",
  Beam: "#4f46e5",
  Nemotron: "#65a30d",
  Command: "#0d9488",
  North: "#0284c7",
  Tencent: "#16a34a",
};

export const providerColors = {
  OpenAI: "#0d9488",
  Anthropic: "#d97757",
  Google: "#3b82f6",
  Meta: "#6366f1",
  Kimi: "#334155",
  MiniMax: "#e11d48",
  InclusionAI: "#16a34a",
  DeepSeek: "#4f6bf5",
  Alibaba: "#7c3aed",
  Subquadratic: "#7c3aed",
  "Z.ai": "#2563eb",
  Mistral: "#f97316",
  StepFun: "#0ea5e9",
  Amazon: "#d97706",
  SpaceXAI: "#475569",
  Tencent: "#16a34a",
  Baidu: "#2563eb",
  "Thinking Machines": "#0891b2",
  Xiaomi: "#ea580c",
  Upstage: "#ca8a04",
  Reflection: "#4f46e5",
  NVIDIA: "#65a30d",
  Cohere: "#0d9488",
};

const providerLogoFiles = {
  OpenAI: "openai.svg",
  Anthropic: "anthropic.svg",
  Google: "google.svg",
  Meta: "meta.svg",
  Kimi: "kimi.jpg",
  MiniMax: "minimax.svg",
  InclusionAI: "inclusionai.jpg",
  DeepSeek: "deepseek.svg",
  Alibaba: "alibaba.svg",
  Subquadratic: "subquadratic.svg",
  "Z.ai": "zai.svg",
  Mistral: "mistral.svg",
  StepFun: "stepfun.svg",
  Amazon: "amazon.svg",
  SpaceXAI: "spacexai.svg",
  Tencent: "tencent-hy.svg",
  Baidu: "baidu.svg",
  "Thinking Machines": "thinking-machines.svg",
  Xiaomi: "xiaomi.svg",
  Upstage: "upstage.svg",
  Reflection: "reflection.svg",
  NVIDIA: "nvidia.svg",
  Cohere: "cohere.svg",
};

const familyProvider = {
  GPT: "OpenAI",
  Claude: "Anthropic",
  Gemini: "Google",
  Muse: "Meta",
  Kimi: "Kimi",
  DeepSeek: "DeepSeek",
  Qwen: "Alibaba",
  GLM: "Z.ai",
  Grok: "SpaceXAI",
  Mistral: "Mistral",
  MiniMax: "MiniMax",
  Step: "StepFun",
  Ling: "InclusionAI",
  SubQ: "Subquadratic",
  Amazon: "Amazon",
  ERNIE: "Baidu",
  Inkling: "Thinking Machines",
  MiMo: "Xiaomi",
  Solar: "Upstage",
  Beam: "Reflection",
  Nemotron: "NVIDIA",
  Command: "Cohere",
  North: "Cohere",
  Tencent: "Tencent",
};

export const colorFor = (m) =>
  familyColors[m?.family] ||
  providerColors[m?.provider] ||
  `hsl(${(hashText(m?.family || m?.provider || "other") % 270) + 35} 62% 46%)`;

export function hashText(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function logoUrlFor(modelOrFamily) {
  if (!modelOrFamily) return null;
  const provider =
    typeof modelOrFamily === "string"
      ? familyProvider[modelOrFamily] || modelOrFamily
      : modelOrFamily.provider || familyProvider[modelOrFamily.family];
  const file = providerLogoFiles[provider];
  return file ? `/logos/${file}` : null;
}

export const providerLogoMap = Object.fromEntries(
  Object.entries(providerLogoFiles).map(([k, v]) => [k, `/logos/${v}`]),
);
