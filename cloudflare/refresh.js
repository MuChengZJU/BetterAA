// No HTTP handler. Only Cloudflare Cron Triggers can run the importer.
import { collect, day } from "../worker/index.js";
import seed from "../public/models.json" with { type: "json" };

export async function refresh(store, now = Date.now(), load = collect) {
  const previous = await store.get("latest", "json");
  if (previous && day(previous.updated) === day(now)) return "current";
  const fresh = await load(previous ?? seed);
  const body = JSON.stringify(fresh);
  // Keep a rolling month of snapshots. A failed fetch never replaces latest.
  await store.put("history/" + day(fresh.updated), body, {
    expirationTtl: 31 * 86400,
  });
  await store.put("latest", body);
  return "updated";
}

export default {
  async scheduled(event, env) {
    const result = await refresh(env.AA_DATA, event.scheduledTime);
    console.log("BetterAA", result, day(event.scheduledTime));
  },
};
