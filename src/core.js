export const axes = {
  cost: "单任务费用",
  time: "单任务耗时",
  score: "智能指数",
};
export const efforts = {
  "non-reasoning": "非推理",
  reasoning: "推理",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Xhigh",
  max: "Max",
  persistent: "Persistent",
};
export const colors = {
  GPT: "#10ad86",
  Claude: "#e57946",
  Gemini: "#4285f4",
  Muse: "#975bed",
  Kimi: "#293958",
  DeepSeek: "#09acdb",
  Qwen: "#ed5fa1",
  其他: "#9ba8bd",
};
export const group = (m) =>
  Object.hasOwn(colors, m.family) ? m.family : "其他";
export const effort = (m) => efforts[m.effort] || m.effort;
export const money = (n) =>
  n == null
    ? "—"
    : "$" +
      (n > 0 && n < 0.01
        ? n.toPrecision(2)
        : n.toFixed(n < 0.1 && n > 0 ? 3 : 2));
export const fmt = (k, n) =>
  n == null
    ? "—"
    : k === "score"
      ? n.toFixed(1)
      : k === "cost"
        ? money(n)
        : n < 60
          ? Math.round(n) + " 秒"
          : (n / 60).toFixed(1) + " 分钟";
export const initial = {
  x: "cost",
  y: "score",
  log: true,
  families: [],
  models: [],
  efforts: [],
  hidden: [],
  query: "",
  minScore: "",
  maxCost: "",
  maxTime: "",
  only: false,
  open: false,
  line: "虚线",
  opacity: 85,
  connections: false,
  labels: "智能",
  sort: "score",
};
export const uniq = (a) => [...new Set(a)];
export const toggle = (list, v) =>
  list.includes(v) ? list.filter((s) => s !== v) : [...list, v];
export const better = (key, n) => (key === "score" ? -n : n);
export function select(models, s) {
  return models.filter(
    (m) =>
      (!s.families.length || s.families.includes(m.family)) &&
      (!s.models.length || s.models.includes(m.model)) &&
      (!s.efforts.length || s.efforts.includes(m.effort)) &&
      !s.hidden.includes(group(m)) &&
      (!s.open || m.open) &&
      [m.name, m.provider, m.family, effort(m)]
        .join(" ")
        .toLowerCase()
        .includes(s.query.toLowerCase().trim()) &&
      (s.minScore === "" || m.score >= Number(s.minScore)) &&
      (s.maxTime === "" ||
        (m.time != null && m.time <= Number(s.maxTime) * 60)) &&
      (s.maxCost === "" || (m.cost != null && m.cost <= Number(s.maxCost))),
  );
}
export function frontier(items, x, y) {
  return items
    .filter(
      (a) =>
        !items.some((b) => {
          const dx = better(x, b[x]) - better(x, a[x]),
            dy = better(y, b[y]) - better(y, a[y]);
          return dx <= 0 && dy <= 0 && (dx < 0 || dy < 0);
        }),
    )
    .sort((a, b) => a[x] - b[x]);
}
export function analyze(models, s) {
  const matched = select(models, s);
  const points = matched.filter((m) =>
    [s.x, s.y].every(
      (k) => Number.isFinite(m[k]) && (k !== "cost" || !s.log || m[k] > 0),
    ),
  );
  const edge = frontier(points, s.x, s.y);
  const ranked = (s.only ? [...edge] : matched).sort((a, b) =>
    a[s.sort] == null
      ? 1
      : b[s.sort] == null
        ? -1
        : better(s.sort, a[s.sort]) - better(s.sort, b[s.sort]),
  );
  return {
    matched,
    points: s.only ? edge : points,
    edge,
    ranked,
    excluded: matched.length - points.length,
  };
}
export function configure(input, models) {
  const s = { ...initial };
  if (input.trim().startsWith("{")) {
    const obj = JSON.parse(input);
    if (!obj || !Object.keys(obj).length) throw Error("配置为空");
    for (const [k, v] of Object.entries(obj)) {
      const allowed = {
        families: models.map((m) => m.family),
        models: models.map((m) => m.model),
        efforts: models.map((m) => m.effort),
        hidden: Object.keys(colors),
      };
      const options = {
        x: Object.keys(axes),
        y: Object.keys(axes),
        sort: Object.keys(axes),
        labels: ["智能", "密集", "关闭"],
        line: ["虚线", "实线", "点线", "隐藏"],
      };
      if (
        !Object.hasOwn(s, k) ||
        (allowed[k]
          ? !Array.isArray(v) || v.some((t) => !allowed[k].includes(t))
          : options[k]
            ? !options[k].includes(v)
            : ["minScore", "maxCost", "maxTime", "opacity"].includes(k)
              ? !(v === "" && k !== "opacity") &&
                ((typeof v !== "number" && typeof v !== "string") ||
                  !Number.isFinite(+v) ||
                  +v < 0 ||
                  (k === "opacity" && +v > 100))
              : typeof s[k] !== typeof v)
      )
        throw Error("无效配置项 " + k);
      s[k] = v;
    }
    if (s.x === s.y) throw Error("请选择不同的横纵轴");
    return s;
  }
  const q = input.toLowerCase();
  s.families = uniq(models.map((m) => m.family)).filter((v) =>
    q.includes(v.toLowerCase()),
  );
  s.models = uniq(models.map((m) => m.model)).filter((v) =>
    q.includes(v.toLowerCase()),
  );
  s.efforts = Object.keys(efforts).filter(
    (v) =>
      new RegExp("\\b" + v + "\\b").test(
        q.replace("non-reasoning", "非推理"),
      ) ||
      (v === "non-reasoning" && q.includes("非推理")),
  );
  s.maxCost =
    q.match(/(?:\$\s*|(?:费用|成本|预算)\D{0,6})(\d+(?:\.\d+)?)/)?.[1] ??
    q.match(/([\d.]+)\s*美元/)?.[1] ??
    "";
  s.minScore =
    q.match(/(?:指数|得分|评分)\D{0,5}(\d+(?:\.\d+)?)/)?.[1] ??
    q.match(/([\d.]+)\s*分(?!钟)/)?.[1] ??
    "";
  s.maxTime = q.match(/([\d.]+)\s*分钟/)?.[1] ?? "";
  if (/耗时|时间/.test(q)) s.x = "time";
  if (/只.*前沿|帕累托/.test(q)) s.only = true;
  s.open = /开放权重|开源/.test(q);
  if (JSON.stringify(s) === JSON.stringify(initial))
    throw Error("未识别条件，请参考示例或粘贴 JSON");
  return s;
}
