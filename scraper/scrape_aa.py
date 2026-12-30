#!/usr/bin/env python3
"""
Keyless, sustainable scraper for Artificial Analysis LLM Leaderboard.

Fetches https://artificialanalysis.ai/leaderboards/models directly (no API key required),
extracts the Next.js RSC Flight payload containing full model records (Intelligence Index,
Cost per Task, Time per Task, sub-benchmarks, pricing, speed, latency, logos), enriches
each model with a 4-level orthogonal taxonomy (Creator -> Sub-family -> Generation ->
Reasoning Effort), computes Pareto frontiers, downloads vendor SVG/PNG logos locally,
and writes timestamped snapshots for historical diffing.

Usage:
    uv run scraper/scrape_aa.py
    python3 scraper/scrape_aa.py
    python3 scraper/scrape_aa.py --no-logos
    python3 scraper/scrape_aa.py --from-html /tmp/aa_leaderboards_models.html
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

LEADERBOARD_URL = "https://artificialanalysis.ai/leaderboards/models"
BASE_URL = "https://artificialanalysis.ai"
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)

EFFORT_ORDER = [
    "non-reasoning",
    "minimal",
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
    "persistent",
]
EFFORT_RANK = {name: i for i, name in enumerate(EFFORT_ORDER)}


def fetch_url(url: str, timeout: int = 25) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def extract_rsc_models(html: str) -> list[dict[str, Any]]:
    """Extract the full model array embedded in Next.js __next_f RSC Flight chunks."""
    pushes = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)', html, re.S)
    if not pushes:
        raise RuntimeError("No Next.js __next_f payload found in HTML.")

    chunks: list[str] = []
    for p in pushes:
        try:
            chunks.append(json.loads('"' + p + '"'))
        except json.JSONDecodeError:
            chunks.append(p.encode("utf-8").decode("unicode_escape", errors="replace"))
    full_rsc = "".join(chunks)

    # Locate the largest JSON array whose objects contain 'modelCreatorName' and 'intelligenceIndex'
    decoder = json.JSONDecoder()
    best_array: list[dict[str, Any]] = []
    search_pos = 0
    while True:
        idx = full_rsc.find('[{"id":', search_pos)
        if idx == -1:
            break
        try:
            candidate, end_pos = decoder.raw_decode(full_rsc, idx)
            if (
                isinstance(candidate, list)
                and len(candidate) > len(best_array)
                and candidate
                and isinstance(candidate[0], dict)
                and "modelCreatorName" in candidate[0]
                and "release" in candidate[0]
            ):
                best_array = candidate
            search_pos = max(end_pos, idx + 7)
        except json.JSONDecodeError:
            search_pos = idx + 7

    if not best_array:
        raise RuntimeError("Could not locate model records array in RSC payload.")
    return best_array


def parse_reasoning_effort(suffix: str | None, is_reasoning: bool, name: str) -> tuple[str, int]:
    """Normalize suffix/name into a canonical reasoning effort tier."""
    raw = (suffix or "").lower().strip()
    name_l = name.lower()

    if "persistent" in raw or "(persistent)" in name_l:
        return "persistent", EFFORT_RANK["persistent"]
    if "non-reasoning" in raw or "(non-reasoning)" in name_l or not is_reasoning:
        return "non-reasoning", EFFORT_RANK["non-reasoning"]
    if "xhigh" in raw or "(xhigh)" in name_l:
        return "xhigh", EFFORT_RANK["xhigh"]
    if re.search(r"\bmax\b", raw) or "(max)" in name_l:
        return "max", EFFORT_RANK["max"]
    if re.search(r"\bhigh\b", raw) or "(high)" in name_l:
        return "high", EFFORT_RANK["high"]
    if re.search(r"\bmedium\b", raw) or "(medium)" in name_l:
        return "medium", EFFORT_RANK["medium"]
    if re.search(r"\blow\b", raw) or "(low)" in name_l:
        return "low", EFFORT_RANK["low"]
    if re.search(r"\bminimal\b", raw) or "(minimal)" in name_l:
        return "minimal", EFFORT_RANK["minimal"]
    # Reasoning model without explicit effort suffix -> treat as 'high' or 'reasoning'
    return "high", EFFORT_RANK["high"]


def parse_version_tuple(text: str) -> tuple[float, ...]:
    nums = re.findall(r"\d+(?:\.\d+)?", text)
    if not nums:
        return (0.0,)
    # Filter out parameter sizes like 35B / 397B / 120b or dates like 1214 / 0905
    clean = []
    for m in re.finditer(r"(?<![A-Za-z0-9])(\d+(?:\.\d+)?)(?![BbMmKk])", text):
        val = float(m.group(1))
        if val < 100:  # version number like 6.3, 5.6, 4.1, 3.5
            clean.append(val)
    return tuple(clean) if clean else (0.0,)


def parse_taxonomy(creator: str, release_name: str) -> dict[str, Any]:
    """
    Parse release_name into orthogonal (family, subFamily, generation, versionTuple).
    Examples:
      - OpenAI / "GPT-6.3 Astra"   -> family="GPT", subFamily="Astra", generation="6.3"
      - OpenAI / "GPT-6.2 Sol"     -> family="GPT", subFamily="Sol",   generation="6.2"
      - OpenAI / "GPT-6.1 Terra"   -> family="GPT", subFamily="Terra", generation="6.1"
      - OpenAI / "GPT-6 Luna"      -> family="GPT", subFamily="Luna",  generation="6"
      - Anthropic / "Claude Opus 5.6" -> family="Claude", subFamily="Opus", generation="5.6"
      - Google / "Gemini 4 Neon"   -> family="Gemini", subFamily="Neon", generation="4"
      - Google / "Gemini Helium"   -> family="Gemini", subFamily="Helium", generation="4"
      - DeepSeek / "DeepSeek V4.1 Flash 1214" -> family="DeepSeek", subFamily="V-Flash", generation="4.1"
      - Alibaba / "Qwen4 Max"      -> family="Qwen", subFamily="Max", generation="4"
      - Meta / "Muse Ember 1.1"    -> family="Muse", subFamily="Ember", generation="1.1"
    """
    rel = release_name.strip()

    # OpenAI GPT-X.Y <Codename>
    m = re.match(r"^GPT[-\s]?(\d+(?:\.\d+)?)\s+([A-Za-z]+)(.*)$", rel)
    if m:
        gen, sub = m.group(1), m.group(2)
        return {
            "family": "GPT",
            "subFamily": sub,
            "generation": gen,
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # OpenAI o-series / gpt-oss
    m = re.match(r"^(gpt-oss|o\d+)[-\s]?(.*)$", rel, re.I)
    if m and creator == "OpenAI":
        return {
            "family": m.group(1).upper(),
            "subFamily": m.group(2).strip() or m.group(1),
            "generation": m.group(1),
            "versionTuple": list(parse_version_tuple(rel)),
        }

    # Anthropic Claude <Tier> <Version>
    m = re.match(r"^Claude\s+([A-Za-z]+)\s+(\d+(?:\.\d+)?)(.*)$", rel)
    if m:
        sub, gen = m.group(1), m.group(2)
        return {
            "family": "Claude",
            "subFamily": sub,
            "generation": gen,
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # Google Gemini [Version] <Element/Tier>
    m = re.match(r"^Gemini\s+(\d+(?:\.\d+)?)\s+([A-Za-z]+)(.*)$", rel)
    if m:
        gen, sub = m.group(1), m.group(2)
        return {
            "family": "Gemini",
            "subFamily": sub,
            "generation": gen,
            "versionTuple": list(parse_version_tuple(gen)),
        }
    m = re.match(r"^Gemini\s+([A-Za-z]+)(?:\s+(\d+(?:\.\d+)?))?$", rel)
    if m:
        sub, gen = m.group(1), m.group(2) or "latest"
        return {
            "family": "Gemini",
            "subFamily": sub,
            "generation": gen,
            "versionTuple": [4.0] if gen == "latest" else list(parse_version_tuple(gen)),
        }

    # Meta Muse <Tier> [Version]
    m = re.match(r"^Muse\s+([A-Za-z]+)(?:\s+(Full|\d+(?:\.\d+)?))?", rel)
    if m:
        sub = m.group(1) + (" Full" if m.group(2) == "Full" else "")
        gen = m.group(2) if (m.group(2) and m.group(2) != "Full") else "1.0"
        return {
            "family": "Muse",
            "subFamily": sub,
            "generation": gen,
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # DeepSeek V<ver> [Variant]
    m = re.match(r"^DeepSeek\s+([VR]\d+(?:\.\d+)?)\s*([A-Za-z]+)?", rel)
    if m:
        gen = m.group(1)
        sub = m.group(2) or ("R-Series" if gen.startswith("R") else "Base")
        return {
            "family": "DeepSeek",
            "subFamily": sub,
            "generation": gen,
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # Alibaba Qwen<ver> <Tier>
    m = re.match(r"^Qwen(\d+(?:\.\d+)?)\s+(.+)$", rel)
    if m:
        gen, rest = m.group(1), m.group(2).strip()
        sub = rest.split()[0]
        return {
            "family": "Qwen",
            "subFamily": sub,
            "generation": gen,
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # Kimi K<ver> [Tier]
    m = re.match(r"^Kimi\s+K(\d+(?:\.\d+)?)\s*(.*)$", rel)
    if m:
        gen, rest = m.group(1), m.group(2).strip() or "Standard"
        return {
            "family": "Kimi",
            "subFamily": rest,
            "generation": f"K{gen}",
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # Grok <ver> [Tier]
    m = re.match(r"^Grok\s+(\d+(?:\.\d+)?)\s*(.*)$", rel)
    if m:
        gen, rest = m.group(1), m.group(2).strip() or "Flagship"
        return {
            "family": "Grok",
            "subFamily": rest,
            "generation": gen,
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # GLM-<ver> [Tier]
    m = re.match(r"^GLM[-\s]?(\d+(?:\.\d+)?)\s*(.*)$", rel)
    if m:
        gen, rest = m.group(1), m.group(2).strip() or "Flagship"
        return {
            "family": "GLM",
            "subFamily": rest,
            "generation": gen,
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # MiniMax-M<ver>
    m = re.match(r"^MiniMax[-\s]?M?(\d+(?:\.\d+)?)\s*(.*)$", rel, re.I)
    if m:
        gen, rest = m.group(1), m.group(2).strip() or "M-Series"
        return {
            "family": "MiniMax",
            "subFamily": rest,
            "generation": f"M{gen}",
            "versionTuple": list(parse_version_tuple(gen)),
        }

    # Generic fallback: first token = family, remaining alpha = subFamily, numbers = generation
    tokens = rel.split()
    family = tokens[0] if tokens else creator
    non_num = [t for t in tokens[1:] if not re.match(r"^\d+(?:\.\d+)?$", t)]
    sub = " ".join(non_num[:2]) if non_num else "Core"
    vt = list(parse_version_tuple(rel))
    gen = ".".join(str(int(x) if x.is_integer() else x) for x in vt) if any(vt) else "1"
    return {
        "family": family,
        "subFamily": sub,
        "generation": gen,
        "versionTuple": vt,
    }


def compute_pareto_ids(
    models: list[dict[str, Any]],
    x_key: str,
    y_key: str = "intelligenceIndex",
    exclude_zero_x: bool = True,
) -> set[str]:
    """Compute Pareto frontier IDs (minimize x_key, maximize y_key)."""
    pts = []
    for m in models:
        x = m.get(x_key)
        y = m.get(y_key)
        if x is None or y is None:
            continue
        if exclude_zero_x and x <= 0:
            continue
        pts.append((x, y, m["id"]))

    pts.sort(key=lambda t: (t[0], -t[1]))
    frontier: set[str] = set()
    best_y = -float("inf")
    for x, y, mid in pts:
        if y > best_y:
            frontier.add(mid)
            best_y = y
    return frontier


def download_logos(models: list[dict[str, Any]], logos_dir: Path, force: bool = False) -> dict[str, str]:
    """Download unique creator logos into web/public/logos/ and return remote->local path map."""
    logos_dir.mkdir(parents=True, exist_ok=True)
    logo_map: dict[str, str] = {}
    unique_paths = sorted({m.get("modelCreatorLogo") for m in models if m.get("modelCreatorLogo")})
    downloaded = 0
    for remote_rel in unique_paths:
        filename = os.path.basename(remote_rel)
        local_file = logos_dir / filename
        public_path = f"/logos/{filename}"
        logo_map[remote_rel] = public_path
        if local_file.exists() and not force:
            continue
        url = BASE_URL + remote_rel if remote_rel.startswith("/") else remote_rel
        try:
            data = fetch_url(url, timeout=15)
            local_file.write_bytes(data)
            downloaded += 1
        except Exception as exc:
            print(f"  [warn] Failed to download logo {url}: {exc}", file=sys.stderr)
    print(f"Logos synced: {len(unique_paths)} total, {downloaded} newly downloaded -> {logos_dir}")
    return logo_map


def enrich_models(raw_models: list[dict[str, Any]], logo_map: dict[str, str]) -> list[dict[str, Any]]:
    enriched: list[dict[str, Any]] = []
    for raw in raw_models:
        creator = raw.get("modelCreatorName") or "Unknown"
        release_obj = raw.get("release") or {}
        release_name = release_obj.get("name") or raw.get("name") or "Unknown"
        release_slug = release_obj.get("slug") or re.sub(r"[^a-z0-9]+", "-", release_name.lower()).strip("-")
        name = raw.get("name") or release_name
        short_name = raw.get("shortName") or name
        is_reasoning = bool(raw.get("isReasoning", False))
        effort, effort_rank = parse_reasoning_effort(raw.get("suffix"), is_reasoning, name)
        tax = parse_taxonomy(creator, release_name)

        cost = raw.get("intelligenceIndexCostPerTask")
        time_sec = raw.get("intelligenceIndexTimePerTask")
        speed = raw.get("outputSpeed")
        est_tokens = (
            round(time_sec * speed)
            if (time_sec is not None and speed is not None and time_sec > 0 and speed > 0)
            else None
        )

        remote_logo = raw.get("modelCreatorLogo") or ""
        local_logo = logo_map.get(remote_logo, remote_logo)

        enriched.append(
            {
                "id": raw["id"],
                "name": name,
                "shortName": short_name,
                "releaseSlug": release_slug,
                "releaseName": release_name,
                "suffix": raw.get("suffix"),
                "creator": creator,
                "creatorColor": raw.get("modelCreatorColor") or "#8842FD",
                "creatorLogo": local_logo,
                "remoteLogo": remote_logo,
                "family": tax["family"],
                "subFamily": tax["subFamily"],
                "generation": tax["generation"],
                "versionTuple": tax["versionTuple"],
                "reasoningEffort": effort,
                "effortRank": effort_rank,
                "isReasoning": is_reasoning,
                "isOpenWeights": bool(raw.get("isOpenWeights", False)),
                "deprecated": bool(raw.get("deprecated", False)),
                "parameters": raw.get("parameters"),
                "priceClass": raw.get("priceClass"),
                "contextWindowTokens": raw.get("contextWindowTokens"),
                "intelligenceIndex": raw.get("intelligenceIndex"),
                "omniscience": raw.get("omniscience"),
                "costPerTask": cost,
                "timePerTask": time_sec,
                "estimatedOutputTokensPerTask": est_tokens,
                "price1mInputTokens": raw.get("price1mInputTokens"),
                "price1mOutputTokens": raw.get("price1mOutputTokens"),
                "cacheHitPrice": raw.get("cacheHitPrice"),
                "cacheWritePrice": raw.get("cacheWritePrice"),
                "outputSpeed": speed,
                "timeToFirstToken": raw.get("timeToFirstToken"),
                "timeToFirstAnswerToken": raw.get("timeToFirstAnswerToken"),
                "scores": raw.get("scores") or {},
            }
        )

    # Mark latest generation per (creator, family, subFamily)
    max_version_by_sub: dict[tuple[str, str, str], tuple[float, ...]] = {}
    for m in enriched:
        if m["intelligenceIndex"] is None:
            continue
        key = (m["creator"], m["family"], m["subFamily"])
        vt = tuple(m["versionTuple"])
        if key not in max_version_by_sub or vt > max_version_by_sub[key]:
            max_version_by_sub[key] = vt

    for m in enriched:
        key = (m["creator"], m["family"], m["subFamily"])
        m["isLatestInSubFamily"] = (
            tuple(m["versionTuple"]) == max_version_by_sub.get(key, tuple(m["versionTuple"]))
        )

    # Global Pareto flags (over scored models)
    pareto_cost = compute_pareto_ids(enriched, "costPerTask", "intelligenceIndex")
    pareto_time = compute_pareto_ids(enriched, "timePerTask", "intelligenceIndex")
    for m in enriched:
        m["isGlobalParetoCost"] = m["id"] in pareto_cost
        m["isGlobalParetoTime"] = m["id"] in pareto_time

    # Sort descending by intelligenceIndex (nulls last)
    enriched.sort(key=lambda m: (m["intelligenceIndex"] is None, -(m["intelligenceIndex"] or 0.0)))
    return enriched


def main() -> int:
    parser = argparse.ArgumentParser(description="Keyless Artificial Analysis Leaderboard Scraper")
    parser.add_argument("--from-html", type=str, default=None, help="Parse a local HTML file instead of fetching live")
    parser.add_argument("--no-logos", action="store_true", help="Skip downloading vendor SVG/PNG logos")
    parser.add_argument("--force-logos", action="store_true", help="Re-download all vendor logos")
    parser.add_argument("--dry-run", action="store_true", help="Parse and print stats without writing files")
    args = parser.parse_args()

    project_root = Path(__file__).resolve().parent.parent
    data_dir = project_root / "data"
    snapshots_dir = data_dir / "snapshots"
    web_data_dir = project_root / "web" / "public" / "data"
    logos_dir = project_root / "web" / "public" / "logos"

    if args.from_html:
        print(f"Reading local HTML: {args.from_html}")
        html = Path(args.from_html).read_text(encoding="utf-8")
        source_url = f"file://{args.from_html}"
    else:
        print(f"Fetching live leaderboard from {LEADERBOARD_URL} ...")
        html = fetch_url(LEADERBOARD_URL).decode("utf-8", errors="replace")
        source_url = LEADERBOARD_URL

    raw_models = extract_rsc_models(html)
    print(f"Extracted {len(raw_models)} raw model records from Next.js RSC payload.")

    logo_map: dict[str, str] = {}
    if not args.no_logos and not args.dry_run:
        logo_map = download_logos(raw_models, logos_dir, force=args.force_logos)
    else:
        for m in raw_models:
            r = m.get("modelCreatorLogo") or ""
            if r:
                logo_map[r] = f"/logos/{os.path.basename(r)}"

    models = enrich_models(raw_models, logo_map)
    scored_count = sum(1 for m in models if m["intelligenceIndex"] is not None)
    pareto_cost_count = sum(1 for m in models if m["isGlobalParetoCost"])
    pareto_time_count = sum(1 for m in models if m["isGlobalParetoTime"])
    print(
        f"Enriched {len(models)} models | {scored_count} scored | "
        f"{pareto_cost_count} global Cost-Pareto | {pareto_time_count} global Time-Pareto"
    )

    if args.dry_run:
        return 0

    now = datetime.now(timezone.utc)
    ts_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    ts_file = now.strftime("%Y%m%d_%H%M%S")

    payload = {
        "fetchedAt": ts_iso,
        "source": source_url,
        "attribution": "Data sourced from Artificial Analysis (https://artificialanalysis.ai)",
        "totalModels": len(models),
        "scoredModels": scored_count,
        "models": models,
    }

    snapshots_dir.mkdir(parents=True, exist_ok=True)
    web_data_dir.mkdir(parents=True, exist_ok=True)

    snapshot_name = f"aa_{ts_file}.json"
    snapshot_path = snapshots_dir / snapshot_name
    latest_path = data_dir / "latest.json"
    web_latest_path = web_data_dir / "latest.json"
    web_snapshots_dir = web_data_dir / "snapshots"
    web_snapshots_dir.mkdir(parents=True, exist_ok=True)

    serialized = json.dumps(payload, ensure_ascii=False, indent=2)
    snapshot_path.write_text(serialized, encoding="utf-8")
    latest_path.write_text(serialized, encoding="utf-8")
    web_latest_path.write_text(serialized, encoding="utf-8")
    shutil.copy2(snapshot_path, web_snapshots_dir / snapshot_name)

    # Maintain snapshots index for frontend Snapshot Diff
    snapshot_files = sorted(snapshots_dir.glob("aa_*.json"), reverse=True)[:30]
    index_entries = []
    for sf in snapshot_files:
        try:
            meta = json.loads(sf.read_text(encoding="utf-8"))
            index_entries.append(
                {
                    "filename": sf.name,
                    "fetchedAt": meta.get("fetchedAt"),
                    "totalModels": meta.get("totalModels"),
                    "scoredModels": meta.get("scoredModels"),
                }
            )
        except Exception:
            continue
    (web_data_dir / "snapshots.json").write_text(
        json.dumps(index_entries, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"Wrote {latest_path} and {web_latest_path} (snapshot: {snapshot_name})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
