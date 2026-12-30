// Only /models.json passes through this handler. Other requests are static.
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/models.json")
      return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    let snapshot;
    try {
      snapshot = await env.AA_DATA.get("latest", {
        type: "json",
        cacheTtl: 60,
      });
    } catch {
      console.warn("Snapshot unavailable. Serving build fallback.");
    }
    const fallback = !snapshot?.models?.length;
    if (fallback)
      snapshot = await (
        await env.ASSETS.fetch(new Request(request.url))
      ).json();
    // The 08:00 CST run is due at midnight UTC. Allow for propagation.
    const now = Date.now();
    const due = Math.floor((now - 15 * 60000) / 86400000) * 86400000;
    const stale =
      fallback ||
      !Number.isFinite(Date.parse(snapshot.updated)) ||
      Date.parse(snapshot.updated) < due;
    const payload = {
      ...snapshot,
      sync: stale ? "stale" : "current",
      schedule: "daily-utc-0",
    };
    return new Response(
      request.method === "HEAD" ? null : JSON.stringify(payload),
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "X-BetterAA-Source": fallback ? "build" : "kv",
        },
      },
    );
  },
};
