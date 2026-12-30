"""Read public server-rendered AA data. No session, manual ID list or JS execution."""
import json
import re
import time
import tempfile
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / "public/models.json"
BASE = "https://artificialanalysis.ai"
BOARD = BASE + "/leaderboards/models"
INDEX = BASE + "/evaluations/artificial-analysis-intelligence-index"


def fetch(url):
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "AA-Lens/1.0 (personal model comparison)"})
            with urllib.request.urlopen(request, timeout=30) as res:
                return res.read().decode()
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt == 2:
                raise
        except (OSError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(3 * (attempt + 1))


def parse(html):
    # Next.js can split a model over several string chunks.
    chunks = re.findall(r'self\.__next_f\.push\(\[1,(".*?")\]\)</script>', html, re.S)
    data = "".join(json.loads(chunk) for chunk in chunks)
    raw = data.split('"initialModels":', 1)
    if len(raw) != 2:
        raise ValueError("AA initialModels missing")
    models, _ = json.JSONDecoder().raw_decode(raw[1])
    version = re.search(r'Artificial Analysis Intelligence Index v([\d.]+)', data)
    return models, version[1] if version else None


def family(name):
    for prefix in ["GPT", "Claude", "Gemini", "DeepSeek", "Muse", "Qwen", "Kimi", "GLM",
                   "Grok", "MiniMax", "Mistral", "MiMo", "Ling", "Nemotron", "Inkling", "Step",
                   "Solar", "SubQ", "ERNIE", "Tencent", "Command", "North", "Beam", "Amazon"]:
        if name.lower().startswith(prefix.lower()):
            return prefix
    return name.split()[0]


def normalize(m, extra):
    release = m["release"]
    suffix = (m.get("suffix") or "").split(",")[0].lower()
    effort = (extra["effort"].get("slug") if isinstance(extra.get("effort"), dict) else None) or suffix or ("reasoning" if m["isReasoning"] else "non-reasoning")
    return dict(id=m["id"], name=m["name"], model=release["name"], slug=release["slug"],
                family=family(release["name"]), provider=m["modelCreatorName"], effort=effort,
                score=m["intelligenceIndex"], cost=m.get("intelligenceIndexCostPerTask"),
                time=m.get("intelligenceIndexTimePerTask"), open=m["isOpenWeights"],
                tokens=extra.get("outputTokensPerTask") if isinstance(extra.get("outputTokensPerTask"), dict) else None, evalCost=extra["evalCost"].get("total") if isinstance(extra.get("evalCost"), dict) else None,
                inputPrice=m.get("price1mInputTokens"), outputPrice=m.get("price1mOutputTokens"))


def save(data, path=FILE):
    models = data["models"]
    old = json.loads(path.read_text())["models"] if path.exists() else []
    if len(models) < max(20, .75 * len(old)) or len({m["id"] for m in models}) != len(models):
        raise ValueError("Suspicious row count or duplicate IDs")
    for key in ["cost", "time"]:
        if sum(m[key] is not None and m[key] >= 0 for m in models) < .8 * len(models):
            raise ValueError("Missing column: " + key)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, suffix=".tmp") as tmp:
        json.dump(data, tmp, ensure_ascii=False, allow_nan=False, indent=2)
    Path(tmp.name).replace(path)


def enrich(models, version):
    """Each release page includes siblings and a changing set of comparison models."""
    by_id = {m["id"]: m for m in models}
    previous = json.loads(FILE.read_text()) if FILE.exists() else {}
    if previous.get("version") == version:
        for old in previous["models"]:
            m = by_id.get(old["id"])
            if m and old.get("detailSource") and all(old[k] == m[k] for k in
                   ("score", "cost", "inputPrice", "outputPrice")):
                for key in ("effort", "tokens", "inputTokens", "evalCost", "detailSource"):
                    m[key] = old.get(key)
    tried = set()
    for m in models:
        slug = m["slug"]
        if slug in tried or m.get("detailSource") or not re.fullmatch("[a-z0-9.-]+", slug):
            continue
        tried.add(slug)
        time.sleep(1.5)
        try:
            items, detail_version = parse(fetch(BASE + "/models/" + slug))
        except urllib.error.HTTPError as error:
            if error.code in (403, 429):
                raise
            print("No details for", slug, error, flush=True)
            continue
        except (OSError, ValueError) as error:
            print("No details for", slug, error, flush=True)
            continue
        if detail_version != version:
            continue
        for item in items:
            target = by_id.get(item.get("id"))
            if not target or item.get("intelligenceIndex") != target["score"]:
                continue
            tokens = item.get("intelligenceIndexOutputTokensPerTask")
            if not isinstance(tokens, dict) or not isinstance(tokens.get("output"), (int, float)):
                continue
            target.update(tokens=tokens, detailSource=slug)
            inputs = item.get("intelligenceIndexInputTokensPerTask")
            if isinstance(inputs, (int, float)):
                target["inputTokens"] = inputs
            if isinstance(item.get("effort"), dict):
                target["effort"] = item["effort"]["slug"]
            cost = item.get("intelligenceIndexCost")
            if isinstance(cost, dict) and isinstance(cost.get("total"), (int, float)):
                target["evalCost"] = cost["total"]
        print(slug, sum(bool(m.get("detailSource")) for m in models), flush=True)


def sync():
    rows, version = parse(fetch(BOARD))
    extras, v2 = parse(fetch(INDEX))
    if not version or v2 != version:
        raise ValueError("Unverified index version")
    details = {r["id"]: r for r in extras}
    models = []
    for m in rows:
        if m["intelligenceIndex"] is None:
            continue
        extra = details.get(m["id"], {})
        if extra.get("intelligenceIndex") != m["intelligenceIndex"]:
            extra = {}
        models.append(normalize(m, extra))
    models.sort(key=lambda m: -m["score"])
    enrich(models, version)
    data = dict(updated=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                source=BOARD, index=INDEX, version=version, total=len(rows), models=models)
    save(data)
    print(data["updated"], version, len(models), "/", len(rows), "scored", flush=True)


if __name__ == "__main__":
    sync()
