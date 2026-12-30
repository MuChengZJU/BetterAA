import { useCallback, useEffect, useRef, useState } from "react";

export function nextRefreshDelay(sync, now = Date.now()) {
  if (sync === "stale" || sync === "refreshing") return 15 * 60 * 1000;
  const utcDay = now % 86400000;
  const target = 15 * 60 * 1000; // 00:15 UTC = 08:15 Asia/Shanghai
  return utcDay < target ? target - utcDay : 86400000 - utcDay + target;
}

export function validateSnapshotPayload(d) {
  if (
    !d ||
    typeof d !== "object" ||
    !Array.isArray(d.models) ||
    d.models.length === 0 ||
    typeof d.updated !== "string" ||
    !Number.isFinite(Date.parse(d.updated)) ||
    !d.models.every((m) => m && typeof m.id === "string" && typeof m.model === "string" && Number.isFinite(m.score))
  )
    throw Error("接口返回的数据结构无效");
  return d;
}

export function formatSnapshotTime(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "未知时间";
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(t));
  return `${parts.replaceAll("/", "-")} 北京时间`;
}

export function formatFullTime(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "未知时间";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(t)) + "（UTC+8）";
}

export function useDataLoader() {
  const seed = typeof window !== "undefined" ? window.aaSnapshot : null;
  const [data, setData] = useState(() => (seed ? validateSnapshotPayload(seed) : null));
  const [status, setStatus] = useState(seed ? "ready" : "loading");
  const [source, setSource] = useState(seed ? "offline" : "");
  const [networkStale, setNetworkStale] = useState(false);
  const [lastError, setLastError] = useState("");
  const inflight = useRef(null);
  const timerRef = useRef(null);
  const activeRef = useRef(true);

  const refresh = useCallback(() => {
    if (window.aaSnapshot) return Promise.resolve(window.aaSnapshot);
    if (inflight.current) return inflight.current;
    inflight.current = (async () => {
      try {
        const r = await fetch("/models.json", { cache: "no-cache" });
        if (!r.ok) throw Error(`HTTP ${r.status}`);
        const d = validateSnapshotPayload(await r.json());
        if (!activeRef.current) return d;
        setData(d);
        setSource(r.headers.get("X-BetterAA-Source") || (d.schedule ? "kv" : "build"));
        setNetworkStale(false);
        setLastError("");
        setStatus("ready");
        return d;
      } catch (e) {
        if (activeRef.current) {
          setNetworkStale(true);
          setLastError(e?.message || "网络异常");
          setStatus((prev) => (prev === "ready" ? "ready" : "error"));
        }
        return null;
      } finally {
        inflight.current = null;
      }
    })();
    return inflight.current;
  }, []);

  useEffect(() => {
    activeRef.current = true;
    if (window.aaSnapshot) return () => { activeRef.current = false; };
    let cancelled = false;
    const scheduleNext = async () => {
      const d = await refresh();
      if (cancelled) return;
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => scheduleNext(), nextRefreshDelay(d?.sync));
    };
    scheduleNext();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timerRef.current);
        scheduleNext();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      activeRef.current = false;
      clearTimeout(timerRef.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return { data, status, source, networkStale, lastError, retry: refresh };
}
