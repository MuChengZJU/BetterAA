// The release build appends constants for static resources and the initial snapshot.
const base = "https://artificialanalysis.ai";
const source = base + "/leaderboards/models";
const index = base + "/evaluations/artificial-analysis-intelligence-index";
const snapshotKey = "aa/v1/current.json";
const retryKey = "aa/v1/attempt.json";

export function day(ts) {
  return new Date(new Date(ts).getTime() + 8 * 3600_000)
    .toISOString()
    .slice(0, 10);
}

// Read Next.js string chunks as JSON, without evaluating any code from the source.
export function readPage(html) {
  const data = html
    .split("self.__next_f.push([1,")
    .slice(1)
    .map((chunk) => {
      const end = chunk.indexOf("])</script>");
      if (end < 0 || chunk[0] !== '"') return "";
      return JSON.parse(chunk.slice(0, end));
    })
    .join("");
  const version = data.match(
    /Artificial Analysis Intelligence Index v([0-9]+(?:\.[0-9]+)+)/,
  )?.[1];
  const marker = '"initialModels":[';
  const offset = data.indexOf(marker);
  if (!version || offset < 0) throw Error("source_format");
  const start = offset + marker.length - 1;
  // Fast path for known AA layouts. Fall back to bracket matching on changes.
  for (const next of ["manifest", "defaultSlugs", "defaultModels"]) {
    const end = data.indexOf('],"' + next + '":', start);
    if (end < 0) continue;
    try {
      return { version, rows: JSON.parse(data.slice(start, end + 1)) };
    } catch {
      /* another list preceded the property */
    }
  }
  let depth = 0,
    quoted = false;
  for (let j = start; j < data.length; j++) {
    const c = data[j];
    if (quoted && c === "\\") {
      j++;
      continue;
    }
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === "[") depth++;
    if (c === "]" && --depth === 0)
      return { version, rows: JSON.parse(data.slice(start, j + 1)) };
  }
  throw Error("incomplete_stream");
}
async function page(url) {
  const ac = new AbortController();
  const timeout = setTimeout(() => ac.abort(), 10000);
  try {
    const response = await fetch(url, {
      headers: {
        "user-agent": "AA-Lens/1.0 (personal model comparison)",
        accept: "text/html",
      },
      signal: ac.signal,
      redirect: "manual",
    });
    if (!response.ok) throw Error("http_" + response.status);
    return readPage(await response.text());
  } finally {
    clearTimeout(timeout);
  }
}
const num = (v) => (Number.isFinite(v) ? v : null);
const families =
  "GPT Claude Gemini DeepSeek Muse Qwen Kimi GLM Grok MiniMax Mistral MiMo Ling Nemotron Inkling Step Solar SubQ ERNIE Tencent Command North Beam Amazon".split(
    " ",
  );
function normalize(raw, old, extra) {
  const model = raw.release.name;
  const cost = num(raw.intelligenceIndexCostPerTask);
  const score = raw.intelligenceIndex;
  const inputPrice = num(raw.price1mInputTokens),
    outputPrice = num(raw.price1mOutputTokens);
  if (extra?.intelligenceIndex !== score) extra = null;
  if (
    old &&
    (old.score !== score ||
      old.cost !== cost ||
      old.inputPrice !== inputPrice ||
      old.outputPrice !== outputPrice)
  )
    old = null;
  const family =
    families.find((f) => model.toLowerCase().startsWith(f.toLowerCase())) ||
    model.split(" ")[0];
  const tokens = extra?.outputTokensPerTask;
  return {
    id: raw.id,
    name: raw.name,
    model,
    slug: raw.release.slug,
    family,
    provider: raw.modelCreatorName,
    effort:
      extra?.effort?.slug ||
      old?.effort ||
      raw.suffix?.split(",")[0]?.toLowerCase() ||
      (raw.isReasoning ? "reasoning" : "non-reasoning"),
    score,
    cost,
    time: num(raw.intelligenceIndexTimePerTask),
    open: raw.isOpenWeights,
    inputPrice,
    outputPrice,
    tokens: Number.isFinite(tokens?.output) ? tokens : (old?.tokens ?? null),
    inputTokens: old?.inputTokens ?? null,
    evalCost: num(extra?.evalCost?.total) ?? old?.evalCost ?? null,
    detailSource: old?.detailSource ?? null,
  };
}
export async function collect(previous, load = page) {
  const board = await load(source),
    evaluation = await load(index);
  if (!board.version || board.version !== evaluation.version)
    throw Error("index_mismatch");
  const details = new Map(evaluation.rows.map((m) => [m.id, m]));
  const old = new Map(
    previous.version === board.version
      ? previous.models.map((m) => [m.id, m])
      : [],
  );
  const models = board.rows
    .filter((r) => Number.isFinite(r.intelligenceIndex))
    .map((r) => normalize(r, old.get(r.id), details.get(r.id)))
    .sort((a, b) => b.score - a.score);
  const byId = new Map(models.map((m) => [m.id, m]));
  if (
    models.length < Math.max(20, 0.75 * previous.models.length) ||
    byId.size !== models.length ||
    models.some((m) => !m.id || !m.name || !m.model || !m.slug) ||
    ["cost", "time"].some(
      (k) =>
        models.filter((m) => m[k] != null && m[k] >= 0).length <
        0.8 * models.length,
    )
  )
    throw Error("incomplete_board");
  // Bound extra requests even on an index rollover. Unfilled details can resume the next day.
  const tried = new Set();
  for (const m of models) {
    if (tried.size >= 6) break;
    if (m.detailSource || tried.has(m.slug) || !/^[a-z0-9-]+$/.test(m.slug))
      continue;
    tried.add(m.slug);
    try {
      const release = await load(base + "/models/" + m.slug);
      if (release.version !== board.version) continue;
      for (const item of release.rows) {
        const target = byId.get(item.id);
        if (
          !target ||
          target.score !== item.intelligenceIndex ||
          !Number.isFinite(item.intelligenceIndexOutputTokensPerTask?.output)
        )
          continue;
        target.tokens = item.intelligenceIndexOutputTokensPerTask;
        target.inputTokens =
          num(item.intelligenceIndexInputTokensPerTask) ?? target.inputTokens;
        target.evalCost =
          num(item.intelligenceIndexCost?.total) ?? target.evalCost;
        target.effort = item.effort?.slug || target.effort;
        target.detailSource = m.slug;
      }
    } catch {
      break;
    }
  }
  return {
    source,
    index,
    version: board.version,
    total: board.rows.length,
    models,
    updated: new Date().toISOString(),
  };
}
const read = async (bucket, key) => (await bucket.get(key))?.json();
const write = (bucket, key, obj, options = {}) =>
  bucket.put(key, JSON.stringify(obj), {
    httpMetadata: { contentType: "application/json" },
    ...options,
  });

export async function current(
  bucket,
  seed,
  refresh = collect,
  now = Date.now(),
) {
  let previous = seed;
  try {
    const saved = await read(bucket, snapshotKey);
    if (saved?.models?.length) previous = saved;
    if (saved && day(saved.updated) === day(now))
      return { ...saved, sync: "current" };
    const last = await bucket.get(retryKey),
      attempt = await last?.json();
    if (
      attempt &&
      !attempt.done &&
      now - attempt.started < (attempt.failed ? 3600000 : 120000)
    )
      return {
        ...previous,
        sync: attempt.failed ? "stale" : "refreshing",
        lastError: attempt.failed,
      };
    const lock = await write(
      bucket,
      retryKey,
      { started: now },
      { onlyIf: last ? { etagMatches: last.etag } : { etagDoesNotMatch: "*" } },
    );
    if (!lock) return { ...previous, sync: "refreshing" };
    try {
      const fresh = await refresh(previous);
      await write(bucket, snapshotKey, fresh);
      await write(bucket, retryKey, { started: now, done: true }).catch(
        () => {},
      );
      return { ...fresh, sync: "updated" };
    } catch (error) {
      const failed =
        /^(http_\d+|source_format|incomplete_stream|index_mismatch|incomplete_board)$/.test(
          error.message,
        )
          ? error.message
          : "upstream";
      await write(bucket, retryKey, { started: now, failed });
      return { ...previous, sync: "stale", lastError: failed };
    }
  } catch {
    return { ...previous, sync: "stale", lastError: "storage" };
  }
}
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!["GET", "HEAD"].includes(request.method))
      return new Response(null, { status: 405 });
    if (path === "/models.json") {
      const body = await current(env.BUCKET, seedData);
      return Response.json(body, { headers: { "Cache-Control": "no-store" } });
    }
    const file = resources[path === "/" ? "/index.html" : path];
    if (typeof file?.content !== "string")
      return new Response("Not found", { status: 404 });
    return new Response(file.content, {
      headers: {
        "Content-Type": file.type,
        "Cache-Control": path.startsWith("/assets/")
          ? "private, max-age=604800, immutable"
          : "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
};
