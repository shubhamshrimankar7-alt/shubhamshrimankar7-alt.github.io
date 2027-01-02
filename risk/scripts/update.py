#!/usr/bin/env python3
"""Refresh the static India Geopolitical Risk Monitor.

Fetches free, keyless sources, scores seven theatres, and writes JSON files
that the GitHub Pages desk reads. A failed source keeps the previous file
instead of blanking the page. The process exits 0 unless no usable snapshot
exists at all.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from html import unescape
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SEED = DATA / "history-seed.json"
HISTORY = DATA / "history.json"
SNAPSHOT = DATA / "snapshot.json"
STATUS = DATA / "status.json"
BRIEFS = DATA / "briefs.json"

UA = (
    "Mozilla/5.0 (compatible; IndiaGeopoliticalRiskMonitor/1.0; "
    "+https://shubhamshrimankar7-alt.github.io/risk/)"
)
BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
)
CTX = ssl.create_default_context()
IST = timezone(timedelta(hours=5, minutes=30))

INPUT_WEIGHTS = {"volume": 0.30, "tone": 0.25, "conflict": 0.30, "momentum": 0.15}
THEME_WEIGHTS = {
    "china": 0.22,
    "pakistan": 0.20,
    "mideast": 0.16,
    "us": 0.12,
    "indopacific": 0.12,
    "neighbourhood": 0.10,
    "russia": 0.08,
    "usiranisrael": 0.0,
}
MIN_COUNTRY_EVENTS = 20

THEMES: list[dict[str, Any]] = [
    {
        "id": "china",
        "name": "China (LAC border)",
        "short": "China (LAC border)",
        "blurb": "Line of Actual Control, Ladakh, Arunachal and India–China military or diplomatic friction.",
        "actors": ["CHN"],
        "keywords": ["china", "chinese", "beijing", "lac", "ladakh", "arunachal", "galwan", "doklam", "pla", "tibet"],
        "newsQuery": "India China (border OR LAC OR Ladakh OR Arunachal OR Galwan)",
        "markets": ["NIFTY50", "INDIAVIX", "USDINR", "NIFTYMETAL", "NIFTYDEFENCE", "HAL", "BEL"],
        "chartMarket": "NIFTY50",
        "chartLabel": "Nifty 50",
    },
    {
        "id": "pakistan",
        "name": "Pakistan (Kashmir & terrorism)",
        "short": "Pakistan (Kashmir & terrorism)",
        "blurb": "Cross-border terrorism, Kashmir, the Line of Control and India–Pakistan crises.",
        "actors": ["PAK"],
        "keywords": ["pakistan", "pakistani", "kashmir", "terror", "militant", "lashkar", "jaish", "line of control"],
        "headlineKeywords": ["pakistan", "pakistani", "kashmir", "lashkar", "jaish", "line of control", "loc"],
        "newsQuery": "India (Pakistan OR Kashmir OR terrorism OR militant)",
        "markets": ["NIFTY50", "INDIAVIX", "USDINR", "NIFTYDEFENCE", "HAL", "BEL", "BDL"],
        "chartMarket": "NIFTYDEFENCE",
        "chartLabel": "Nifty India Defence",
    },
    {
        "id": "mideast",
        "name": "Middle East: Iran / Israel / Gulf oil",
        "short": "Middle East: Iran / Israel / Gulf oil",
        "blurb": "Hormuz, the Red Sea, Gulf energy supply and shipping-route disruption that hits India.",
        "actors": ["IRN", "IRQ", "ISR", "SAU", "ARE", "QAT", "KWT", "OMN", "YEM", "JOR", "LBN", "SYR", "BHR", "EGY"],
        "keywords": ["hormuz", "red sea", "houthi", "iran", "israel", "gaza", "saudi", "opec", "oil tanker", "crude tanker", "suez", "yemen"],
        "newsQuery": 'India (Hormuz OR "Red Sea" OR Houthi OR crude OR OPEC OR tanker)',
        "markets": ["BRENT", "BRENTICE", "USDINR", "NIFTYOILGAS", "GOLD", "ONGC", "IOC"],
        "chartMarket": "BRENT",
        "chartLabel": "NYMEX Brent",
    },
    {
        "id": "us",
        "name": "USA (trade & tariffs)",
        "short": "USA (trade & tariffs)",
        "blurb": "Tariffs, sanctions, export controls and India–US commercial or strategic bargaining.",
        "actors": ["USA"],
        "keywords": ["tariff", "sanction", "trade deal", "ustr", "washington", "export control", "white house"],
        "headlineKeywords": ["tariff", "sanction", "trade deal", "trade pact", "trade understanding", "ustr", "export control"],
        "newsQuery": 'India (tariff OR sanctions OR "trade deal" OR "trade pact" OR USTR) (US OR America OR Washington)',
        "markets": ["NIFTY50", "USDINR", "NIFTYIT", "NIFTYPHARMA"],
        "chartMarket": "NIFTYIT",
        "chartLabel": "Nifty IT",
    },
    {
        "id": "russia",
        "name": "Russia (oil & defence)",
        "short": "Russia (oil & defence)",
        "blurb": "Russian crude, defence supplies and the diplomatic cost of the India–Russia relationship.",
        "actors": ["RUS"],
        "keywords": ["russia", "russian", "moscow", "kremlin", "s-400", "rosneft", "urals"],
        "newsQuery": "India Russia (oil OR crude OR defence OR S-400 OR sanctions)",
        "markets": ["BRENT", "USDINR", "NIFTYENERGY", "NIFTYDEFENCE", "HAL"],
        "chartMarket": "BRENT",
        "chartLabel": "NYMEX Brent",
    },
    {
        "id": "indopacific",
        "name": "Indo-Pacific (sea lanes)",
        "short": "Indo-Pacific (sea lanes)",
        "blurb": "South China Sea, Indian Ocean sea lanes, Quad coordination and maritime security.",
        "actors": ["AUS", "JPN", "PHL", "VNM", "IDN", "MYS", "SGP", "TWN", "KOR", "NZL", "THA"],
        "keywords": ["quad", "south china sea", "indo-pacific", "malacca", "indian ocean", "asean", "aukus"],
        "headlineKeywords": ["quad", "south china sea", "indo-pacific", "indopacific", "malacca", "indian ocean", "asean", "aukus", "maritime", "mahasagar", "sagar", "sea lane", "sea lanes"],
        "newsQuery": 'India (Quad OR "South China Sea" OR "Indian Ocean" OR "Indo-Pacific" OR maritime OR MAHASAGAR)',
        "markets": ["NIFTY50", "NIFTYDEFENCE", "MAZDOCK", "BEL"],
        "chartMarket": "NIFTYDEFENCE",
        "chartLabel": "Nifty India Defence",
    },
    {
        "id": "neighbourhood",
        "name": "Neighbourhood watch",
        "short": "Neighbourhood",
        "blurb": "Bangladesh, Nepal, Sri Lanka, Maldives, Myanmar, Bhutan and Afghanistan. Country rows explain this score.",
        "actors": ["BGD", "NPL", "LKA", "MDV", "MMR", "BTN", "AFG"],
        "keywords": ["bangladesh", "nepal", "sri lanka", "maldives", "myanmar", "bhutan", "afghanistan", "dhaka"],
        "newsQuery": 'India (Bangladesh OR Nepal OR "Sri Lanka" OR Maldives OR Myanmar OR Bhutan OR Afghanistan)',
        "markets": ["NIFTY50", "USDINR", "NIFTYPSUBANK"],
        "chartMarket": "NIFTY50",
        "chartLabel": "Nifty 50",
    },
]

SUBTHEME = {
    "id": "usiranisrael",
    "name": "US–Iran–Israel conflict",
    "short": "US–Iran–Israel",
    "blurb": "Named Middle East sub-theme: Iran, Israel, IRGC, Hezbollah, Houthi attacks, Hormuz, US strikes and ceasefire diplomacy, and the India oil-price channel.",
    "actors": ["IRN", "ISR"],
    "keywords": ["iran", "israel", "irgc", "hezbollah", "houthi", "hormuz", "us strike", "us strikes", "u.s. strike", "u.s. strikes", "ceasefire"],
    "newsQuery": '(Iran OR Israel OR IRGC OR Hezbollah OR Houthi OR Hormuz OR "US strikes" OR ceasefire)',
    "markets": ["BRENT", "BRENTICE", "USDINR", "GOLD", "NIFTYOILGAS", "ONGC", "OIL", "IOC", "BPCL", "HINDPETRO"],
    "chartMarket": "BRENT",
    "chartLabel": "NYMEX Brent",
}

COUNTRIES = [
    {"id": "bangladesh", "name": "Bangladesh", "actors": ["BGD"], "keywords": ["bangladesh", "bangladeshi", "dhaka"], "newsQuery": "India Bangladesh (Hasina OR envoy OR border OR Dhaka OR protest)"},
    {"id": "nepal", "name": "Nepal", "actors": ["NPL"], "keywords": ["nepal", "nepali", "kathmandu"], "newsQuery": "India Nepal (border OR Kathmandu OR envoy)"},
    {"id": "srilanka", "name": "Sri Lanka", "actors": ["LKA"], "keywords": ["sri lanka", "sri lankan"], "newsQuery": 'India "Sri Lanka" (Colombo OR trade OR navy OR fishermen OR envoy)'},
    {"id": "maldives", "name": "Maldives", "actors": ["MDV"], "keywords": ["maldives", "maldivian"], "newsQuery": 'India Maldives (Male OR envoy OR "India Out" OR security)'},
    {"id": "myanmar", "name": "Myanmar", "actors": ["MMR"], "keywords": ["myanmar", "burma", "burmese"], "newsQuery": "India Myanmar (border OR junta OR army OR Manipur)"},
    {"id": "bhutan", "name": "Bhutan", "actors": ["BTN"], "keywords": ["bhutan", "bhutanese", "thimphu"], "newsQuery": "India Bhutan (border OR Thimphu OR envoy OR Doklam)"},
    {"id": "afghanistan", "name": "Afghanistan", "actors": ["AFG"], "keywords": ["afghanistan", "afghan", "kabul", "taliban"], "newsQuery": "India (Afghanistan OR Afghan OR Kabul OR Taliban) -cricket -squad -ODI"},
]

SCORED = THEMES + [SUBTHEME]
THEME_BY_ID = {t["id"]: t for t in SCORED}
COUNTRY_BY_ID = {c["id"]: c for c in COUNTRIES}

MARKETS = [
    {"id": "NIFTY50", "label": "Nifty 50", "nseIndex": "NIFTY 50", "moneycontrolIndex": "in;NSX", "yahoo": "^NSEI", "kind": "nse-index"},
    {"id": "INDIAVIX", "label": "India VIX", "nseIndex": "INDIA VIX", "yahoo": "^INDIAVIX", "kind": "nse-index"},
    {"id": "USDINR", "label": "USD/INR FBIL reference", "yahoo": "INR=X", "kind": "fx-reference"},
    {"id": "BRENT", "label": "NYMEX Brent front month", "cnbc": "@BZ.1", "yahoo": "BZ=F", "historyYahoo": "BZG27.NYM", "kind": "commodity"},
    {"id": "BRENTICE", "label": "ICE Brent front month", "cnbc": "@LCO.1", "yahoo": "BZ=F", "kind": "commodity"},
    {"id": "GOLD", "label": "COMEX gold front month", "cnbc": "@GC.1", "yahoo": "GC=F", "historyYahoo": "GCG27.CMX", "kind": "commodity"},
    {"id": "NIFTYOILGAS", "label": "Nifty Oil & Gas", "nseIndex": "NIFTY OIL & GAS", "yahoo": "NIFTY_OIL_AND_GAS.NS", "kind": "nse-index"},
    {"id": "NIFTYENERGY", "label": "Nifty Energy", "nseIndex": "NIFTY ENERGY", "yahoo": "^CNXENERGY", "kind": "nse-index"},
    {"id": "NIFTYMETAL", "label": "Nifty Metal", "nseIndex": "NIFTY METAL", "yahoo": "^CNXMETAL", "kind": "nse-index"},
    {"id": "NIFTYIT", "label": "Nifty IT", "nseIndex": "NIFTY IT", "moneycontrolIndex": "in;cnit", "yahoo": "^CNXIT", "kind": "nse-index"},
    {"id": "NIFTYPSUBANK", "label": "Nifty PSU Bank", "nseIndex": "NIFTY PSU BANK", "yahoo": "^CNXPSUBANK", "kind": "nse-index"},
    {"id": "NIFTYPHARMA", "label": "Nifty Pharma", "nseIndex": "NIFTY PHARMA", "yahoo": "^CNXPHARMA", "kind": "nse-index"},
    {"id": "NIFTYDEFENCE", "label": "Nifty India Defence", "nseIndex": "NIFTY INDIA DEFENCE", "yahoo": "NIFTY_IND_DEFENCE.NS", "kind": "nse-index"},
    {"id": "HAL", "label": "HAL", "nseSymbol": "HAL", "moneycontrolStock": "HAL", "yahoo": "HAL.NS", "kind": "nse-stock"},
    {"id": "BEL", "label": "BEL", "nseSymbol": "BEL", "moneycontrolStock": "BE03", "yahoo": "BEL.NS", "kind": "nse-stock"},
    {"id": "MAZDOCK", "label": "Mazagon Dock", "nseSymbol": "MAZDOCK", "moneycontrolStock": "MDS01", "yahoo": "MAZDOCK.NS", "kind": "nse-stock"},
    {"id": "BDL", "label": "Bharat Dynamics", "nseSymbol": "BDL", "moneycontrolStock": "BDL01", "yahoo": "BDL.NS", "kind": "nse-stock"},
    {"id": "ONGC", "label": "ONGC", "nseSymbol": "ONGC", "moneycontrolStock": "ONG", "yahoo": "ONGC.NS", "kind": "nse-stock"},
    {"id": "OIL", "label": "Oil India", "nseSymbol": "OIL", "moneycontrolStock": "OI13", "yahoo": "OIL.NS", "kind": "nse-stock"},
    {"id": "IOC", "label": "Indian Oil", "nseSymbol": "IOC", "moneycontrolStock": "IOC", "yahoo": "IOC.NS", "kind": "nse-stock"},
    {"id": "BPCL", "label": "BPCL", "nseSymbol": "BPCL", "moneycontrolStock": "BPC", "yahoo": "BPCL.NS", "kind": "nse-stock"},
    {"id": "HINDPETRO", "label": "HPCL", "nseSymbol": "HINDPETRO", "moneycontrolStock": "HPC", "yahoo": "HINDPETRO.NS", "kind": "nse-stock"},
]
MARKET_BY_ID = {m["id"]: m for m in MARKETS}

FACTS = [
    {
        "kicker": "Did you know?",
        "value": 45,
        "digits": 0,
        "suffix": "%",
        "title": "Before the March 2026 crisis, about 45% of India’s crude imports crossed Hormuz.",
        "cite": "Petroleum Minister, Lok Sabha · PIB · 12 Mar 2026",
        "href": "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2239021",
    },
    {
        "kicker": "Did you know?",
        "value": 88.1,
        "digits": 1,
        "suffix": "%",
        "title": "India imported 88.1% of the crude it used in April–November 2026.",
        "cite": "PPAC, reported by Financial Express · 27 Dec 2026",
        "href": "https://www.financialexpress.com/policy/economy/india-paid-54-more-for-crude-despite-marginal-1-6-rise-in-imports-what-drove-up-costs/4420303/",
    },
    {
        "kicker": "Did you know?",
        "value": 38424,
        "digits": 0,
        "prefix": "₹",
        "suffix": " cr",
        "title": "Defence exports hit a record ₹38,424 crore in FY 2025-26, up 62.66%.",
        "cite": "Ministry of Defence · PIB · 2 Apr 2026",
        "href": "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2248124",
    },
    {
        "kicker": "Did you know?",
        "value": 112.16,
        "digits": 2,
        "prefix": "$",
        "suffix": " bn",
        "title": "India’s goods trade deficit with China was $112.16 billion in FY 2025-26.",
        "cite": "Department of Commerce · Embassy of India, Beijing",
        "href": "https://www.eoibeijing.gov.in/page/trade-and-economic-relation/",
    },
]

INDIA_WORDS = ["india", "indian", "indians", "new delhi", "modi"]
GEO_WORDS = ["border", "lac", "kashmir", "terror", "militant", "army", "military", "envoy", "loc", "line of control", "strike", "ceasefire", "sanction", "sanctions", "tariff", "trade", "oil", "crude", "defence", "defense", "navy", "maritime", "diplomat", "diplomatic", "security", "clash", "troops", "pla", "satellite", "tension", "tensions"]
THEATRE_SUBJECTS = [
    ("china", ["china", "chinese", "beijing"]),
    ("pakistan", ["pakistan", "pakistani"]),
    ("russia", ["russia", "russian", "moscow", "kremlin"]),
    ("us", ["washington", "united states"]),
    ("mideast", ["iran", "israel", "houthi", "houthis"]),
    ("bangladesh", ["bangladesh", "bangladeshi", "hasina"]),
    ("nepal", ["nepal", "nepali"]),
    ("srilanka", ["sri lanka", "sri lankan"]),
    ("maldives", ["maldives", "maldivian"]),
    ("myanmar", ["myanmar", "burma", "burmese"]),
    ("bhutan", ["bhutan", "bhutanese"]),
    ("afghanistan", ["afghanistan", "afghan", "taliban"]),
]
MONTH_CODE = {"Jan": "F", "Feb": "G", "Mar": "H", "Apr": "J", "May": "K", "Jun": "M", "Jul": "N", "Aug": "Q", "Sep": "U", "Oct": "V", "Nov": "X", "Dec": "Z"}
SHOCK_CSV = "https://shubhamshrimankar7-alt.github.io/shock-study/data/event-results.csv"
SHOCK_LOCAL = ROOT.parent / "shock-study" / "data" / "event-results.csv"
SHOCK_MAP = {
    "china": "China",
    "pakistan": "Pakistan/terror",
    "mideast": "Middle East/oil",
    "usiranisrael": "Middle East/oil",
    "russia": "Russia",
    "us": "US trade",
}


def now_utc() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def ist_now() -> datetime:
    return datetime.now(IST)


def ist_date_string(d: datetime | None = None) -> str:
    return (d or ist_now()).astimezone(IST).strftime("%Y-%m-%d")


def format_ist(value: str | datetime | None, with_time: bool = True) -> str:
    if not value:
        return "N/A"
    if isinstance(value, str):
        try:
            d = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return "N/A"
    else:
        d = value
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    local = d.astimezone(IST)
    if with_time:
        return local.strftime("%d %b %Y, %H:%M IST")
    return local.strftime("%d %b %Y")


def read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text())
    except Exception:
        return default


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    tmp.replace(path)


def fetch_bytes(url: str, timeout: int = 30, headers: dict[str, str] | None = None, retries: int = 3) -> bytes:
    last: Exception | None = None
    hdrs = {"User-Agent": UA, "Accept": "*/*"}
    if headers:
        hdrs.update(headers)
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=hdrs)
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as resp:
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(min(8, 2 ** i))
    raise RuntimeError(f"fetch failed for {url}: {last}")


def fetch_text(url: str, timeout: int = 30, headers: dict[str, str] | None = None, retries: int = 3) -> str:
    return fetch_bytes(url, timeout=timeout, headers=headers, retries=retries).decode("utf-8", errors="replace")


def fetch_json(url: str, timeout: int = 30, headers: dict[str, str] | None = None) -> Any:
    return json.loads(fetch_text(url, timeout=timeout, headers=headers))


def clamp(n: float, lo: float = 0, hi: float = 100) -> float:
    return min(hi, max(lo, n))


def mean(values: list[float]) -> float | None:
    if not values:
        return None
    return sum(values) / len(values)


def band_for(score: float | None) -> str | None:
    if score is None or (isinstance(score, float) and math.isnan(score)):
        return None
    if score < 30:
        return "Calm"
    if score < 60:
        return "Elevated / Watch"
    return "High Alert"


def volume_score(ratio: float | None) -> float | None:
    return None if ratio is None else clamp(50 * ratio)


def tone_score(tone: float | None) -> float | None:
    return None if tone is None else clamp(((2 - tone) / 10) * 100)


def conflict_score(share: float | None, goldstein: float | None) -> float | None:
    if share is None and goldstein is None:
        return None
    share_part = None if share is None else clamp(share * 100)
    gold_part = None if goldstein is None else clamp((-goldstein / 10) * 100)
    if share_part is not None and gold_part is not None:
        return 0.7 * share_part + 0.3 * gold_part
    return share_part if share_part is not None else gold_part


def momentum_score(ratio: float | None) -> float | None:
    return None if ratio is None else clamp(50 * ratio)


def volume_band(ratio: float | None) -> str | None:
    if ratio is None:
        return None
    if ratio < 0.9:
        return "Calm"
    if ratio <= 1.4:
        return "Elevated / Watch"
    return "High Alert"


def tone_band(tone: float | None) -> str | None:
    if tone is None:
        return None
    if tone > -1:
        return "Calm"
    if tone >= -4:
        return "Elevated / Watch"
    return "High Alert"


def conflict_band(share: float | None) -> str | None:
    if share is None:
        return None
    if share < 0.15:
        return "Calm"
    if share <= 0.35:
        return "Elevated / Watch"
    return "High Alert"


def momentum_band(ratio: float | None) -> str | None:
    if ratio is None:
        return None
    if ratio < 1.05:
        return "Calm"
    if ratio <= 1.35:
        return "Elevated / Watch"
    return "High Alert"


def component_scores(inputs: dict[str, Any]) -> list[dict[str, Any]]:
    v = volume_score(inputs.get("volumeRatio"))
    t = tone_score(inputs.get("avgTone"))
    c = conflict_score(inputs.get("conflictShare"), inputs.get("avgGoldstein"))
    m = momentum_score(inputs.get("momentumRatio"))
    events = inputs.get("events")
    tone = inputs.get("avgTone")
    gold = inputs.get("avgGoldstein")
    return [
        {
            "key": "volume",
            "label": "Event volume vs 30-day baseline",
            "raw": inputs.get("volumeRatio"),
            "rawLabel": "N/A" if inputs.get("volumeRatio") is None else f"{inputs['volumeRatio']:.2f}× baseline",
            "score": None if v is None else round(v, 1),
            "band": volume_band(inputs.get("volumeRatio")),
            "benchmark": "Calm < 0.90× · Watch 0.90–1.40× · High Alert > 1.40×",
            "status": "Source unavailable" if events is None else f"{events} events today",
        },
        {
            "key": "tone",
            "label": "Average GDELT tone",
            "raw": tone,
            "rawLabel": "N/A" if tone is None else f"{tone:.2f}",
            "score": None if t is None else round(t, 1),
            "band": tone_band(tone),
            "benchmark": "Calm > −1.0 · Watch −1.0 to −4.0 · High Alert < −4.0",
            "status": "Tone unavailable" if tone is None else ("Negative coverage" if tone < 0 else "Neutral to positive"),
        },
        {
            "key": "conflict",
            "label": "Conflict-type intensity",
            "raw": inputs.get("conflictShare"),
            "rawLabel": "N/A" if inputs.get("conflictShare") is None else f"{inputs['conflictShare'] * 100:.1f}% conflict events",
            "score": None if c is None else round(c, 1),
            "band": conflict_band(inputs.get("conflictShare")),
            "benchmark": "Calm < 15% · Watch 15–35% · High Alert > 35%",
            "status": "Goldstein average unavailable" if gold is None else f"Avg Goldstein {gold:.2f} (conflict scale −10 to +10)",
        },
        {
            "key": "momentum",
            "label": "7-day momentum",
            "raw": inputs.get("momentumRatio"),
            "rawLabel": "N/A" if inputs.get("momentumRatio") is None else f"{inputs['momentumRatio']:.2f}× prior week",
            "score": None if m is None else round(m, 1),
            "band": momentum_band(inputs.get("momentumRatio")),
            "benchmark": "Calm < 1.05× · Watch 1.05–1.35× · High Alert > 1.35×",
            "status": "Need 14 days of history" if inputs.get("momentumRatio") is None else "Last 7 days vs prior 7 days",
        },
    ]


def theme_score(inputs: dict[str, Any]) -> dict[str, Any]:
    components = component_scores(inputs)
    usable = [c for c in components if c["score"] is not None]
    if not usable:
        return {"score": None, "band": None, "components": components}
    weight_sum = sum(INPUT_WEIGHTS[c["key"]] for c in usable)
    score = sum(c["score"] * INPUT_WEIGHTS[c["key"]] for c in usable) / weight_sum
    rounded = round(score * 10) / 10
    return {"score": rounded, "band": band_for(score), "components": components}


def overall_score(theme_scores: dict[str, float | None]) -> float | None:
    num = 0.0
    den = 0.0
    for theme_id, weight in THEME_WEIGHTS.items():
        if theme_id == "usiranisrael":
            continue
        score = theme_scores.get(theme_id)
        if score is None:
            continue
        num += score * weight
        den += weight
    if den == 0:
        return None
    return round((num / den) * 10) / 10


def decode_headline(title: str) -> str:
    text = unescape(title or "")
    text = text.replace("\xa0", " ")
    return re.sub(r"\s+", " ", text).strip()


def story_title(title: str) -> str:
    return re.sub(r"\s+[-|–—]\s+[^-|–—]{2,48}$", "", decode_headline(title)).strip()


def has_any(title: str, words: list[str]) -> bool:
    decoded = decode_headline(title)
    hay = decoded.lower()
    for word in words:
        if " " not in word and len(word) <= 5:
            if re.search(rf"\b{re.escape(word)}\b", decoded, re.I):
                return True
        elif word in hay:
            return True
    return False


def headline_noise(title: str) -> bool:
    return bool(re.search(r"\b(cricket|cricketer|bcci|t20i?|odi|test match|one-off test|squads?|venues and grounds|innings|wicket|asia cup|world cup)\b", decode_headline(title), re.I))


def title_matches_theme(theme: dict[str, Any], title: str) -> bool:
    keys = theme.get("headlineKeywords") or theme["keywords"]
    return has_any(title, keys)


def first_theatre_subject(title: str) -> str | None:
    hay = decode_headline(title).lower()
    best: tuple[str, int] | None = None
    for sid, words in THEATRE_SUBJECTS:
        for word in words:
            match = re.search(rf"\b{re.escape(word)}\b", hay)
            if match and (best is None or match.start() < best[1]):
                best = (sid, match.start())
    return None if best is None else best[0]


def other_theatre_is_subject(slice_id: str, title: str) -> bool:
    subject = first_theatre_subject(title)
    if not subject or subject == slice_id:
        return False
    if slice_id == "usiranisrael" and subject == "mideast":
        return False
    if slice_id == "mideast" and subject == "mideast":
        return False
    if slice_id == "neighbourhood" and subject in {"bangladesh", "nepal", "srilanka", "maldives", "myanmar", "bhutan", "afghanistan"}:
        return False
    if slice_id == "indopacific" and subject == "china" and re.search(r"south china sea|quad|indian ocean|maritime|malacca|sea lane", title, re.I):
        return False
    return True


def domestic_political_quote(title: str) -> bool:
    return bool(re.search(r"\b(yogi adityanath|adityanath|rahul gandhi|arvind kejriwal|mamata banerjee)\b", title, re.I))


def headline_rank(title: str) -> int:
    story = story_title(title)
    rank = 0
    if has_any(story, INDIA_WORDS):
        rank += 3
    if has_any(story, GEO_WORDS):
        rank += 2
    if domestic_political_quote(story):
        rank -= 5
    return rank


def headline_fits_theme(theme: dict[str, Any], title: str) -> bool:
    story = story_title(title)
    if headline_noise(story) or domestic_political_quote(story) or not title_matches_theme(theme, story):
        return False
    if other_theatre_is_subject(theme["id"], story):
        return False
    india = has_any(story, INDIA_WORDS)
    tid = theme["id"]
    if tid == "china":
        china = has_any(story, ["china", "chinese", "beijing", "lac", "pla", "ladakh", "arunachal", "galwan", "doklam"])
        india_link = india or has_any(story, ["lac", "ladakh", "arunachal", "galwan", "doklam", "line of actual control"])
        risk = has_any(story, ["border", "lac", "ladakh", "arunachal", "galwan", "doklam", "military", "pla", "trade", "export", "exports", "import", "imports", "diplomat", "diplomatic", "influence", "satellite", "strategic", "tariff", "tension", "tensions", "clash", "security", "machinery", "curbs"])
        return china and india_link and risk
    if tid == "pakistan":
        if re.search(r"avalanche|weather|rainstorm|flood|snowfall|smuggl", story, re.I):
            return False
        primary = has_any(story, ["pakistan", "pakistani", "kashmir", "lashkar", "jaish", "line of control", "loc"])
        geo = has_any(story, ["border", "terror", "militant", "army", "military", "defence", "defense", "line of control", "loc", "envoy", "lashkar", "jaish", "ceasefire", "strike", "attack", "security", "troops", "impasse"])
        return primary and geo and (india or has_any(story, ["kashmir", "lashkar", "jaish"]))
    if tid == "mideast":
        houthi = has_any(story, ["houthi", "houthis"])
        if houthi and not has_any(story, ["yemen", "red sea", "hormuz", "israel", "iran", "tanker", "shipping", "india", "indian"]):
            return False
        return india or has_any(story, ["hormuz", "red sea", "houthi", "houthis", "opec", "tanker", "crude", "oil", "suez", "yemen", "gaza"])
    if tid == "usiranisrael":
        core = has_any(story, ["iran", "israel", "irgc", "hezbollah", "hormuz"])
        houthi = has_any(story, ["houthi", "houthis"]) and has_any(story, ["yemen", "red sea", "hormuz", "israel", "iran"])
        conflict = has_any(story, ["war", "strike", "strikes", "attack", "missile", "drone", "ceasefire", "nuclear", "military", "killed", "troops", "tanker", "crude", "oil", "sanction", "sanctions"])
        return (core or houthi) and conflict
    if tid == "us":
        return india
    if tid == "russia":
        return has_any(story, ["russia", "russian", "moscow", "kremlin", "s-400", "rosneft", "urals"]) and (
            india or has_any(story, ["oil", "crude", "defence", "defense", "s-400", "sanction", "sanctions", "energy", "rosneft", "urals"])
        )
    if tid == "indopacific":
        return india or has_any(story, ["navy", "naval", "maritime", "warship", "strait", "sea lane", "patrol", "military", "security", "quad", "aukus"])
    if tid == "neighbourhood":
        if re.search(r"smuggl", story, re.I):
            return False
        return india or has_any(story, ["border", "refugee", "refugees", "envoy", "diplomat", "diplomatic", "influence", "china", "chinese", "military", "army", "protest", "election", "coup", "security", "deport", "hasina", "junta", "visa"])
    return india


def headline_fits_country(country: dict[str, Any], title: str) -> bool:
    story = story_title(title)
    if headline_noise(story) or domestic_political_quote(story) or not has_any(story, country["keywords"]):
        return False
    if other_theatre_is_subject(country["id"], story):
        return False
    return (
        has_any(story, INDIA_WORDS)
        or has_any(story, ["jaishankar", "amit shah", "mea"])
        or has_any(story, ["border", "refugee", "refugees", "envoy", "diplomat", "diplomatic", "influence", "china", "chinese", "military", "army", "protest", "election", "coup", "security", "deport", "hasina", "junta", "visa"])
    )


def headline_recent_enough(published_at: str | None) -> bool:
    if not published_at:
        return True
    try:
        parsed = datetime.fromisoformat(published_at.replace("Z", "+00:00"))
    except ValueError:
        return True
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - parsed <= timedelta(days=4)


def empty_bucket() -> dict[str, Any]:
    return {"events": 0, "mentions": 0, "toneSum": 0.0, "toneN": 0, "goldSum": 0.0, "goldN": 0, "conflict": 0}


def finish_bucket(bucket: dict[str, Any]) -> dict[str, Any]:
    events = bucket["events"]
    return {
        "events": events,
        "mentions": bucket["mentions"],
        "avgTone": None if not bucket["toneN"] else bucket["toneSum"] / bucket["toneN"],
        "avgGoldstein": None if not bucket["goldN"] else bucket["goldSum"] / bucket["goldN"],
        "conflictShare": None if not events else bucket["conflict"] / events,
        "conflictEvents": bucket["conflict"],
    }


def india_related(cols: list[str], url_idx: int, geo_idx: int) -> bool:
    a1 = cols[7] if len(cols) > 7 else ""
    a2 = cols[17] if len(cols) > 17 else ""
    geo = cols[geo_idx] if len(cols) > geo_idx else ""
    url = (cols[url_idx] if len(cols) > url_idx else "").lower()
    names = f"{cols[6] if len(cols) > 6 else ''} {cols[16] if len(cols) > 16 else ''}".lower()
    actor_geo1 = cols[37] if len(cols) > 37 else ""
    actor_geo2 = cols[45] if len(cols) > 45 else ""
    return a1 == "IND" or a2 == "IND" or geo == "IN" or actor_geo1 == "IN" or actor_geo2 == "IN" or "india" in url or "india" in names


def theme_match(theme: dict[str, Any], cols: list[str], url_idx: int, geo_name_idx: int) -> bool:
    a1 = cols[7] if len(cols) > 7 else ""
    a2 = cols[17] if len(cols) > 17 else ""
    if a1 in theme["actors"] or a2 in theme["actors"]:
        return True
    blob = " ".join(
        [
            cols[6] if len(cols) > 6 else "",
            cols[16] if len(cols) > 16 else "",
            cols[geo_name_idx] if len(cols) > geo_name_idx else "",
            cols[url_idx] if len(cols) > url_idx else "",
        ]
    ).lower()
    return any(k in blob for k in theme["keywords"])


def event_headline_text(cols: list[str], url_idx: int, geo_name_idx: int) -> str:
    url = cols[url_idx] if len(cols) > url_idx else ""
    slug = re.sub(r"^https?://", "", url, flags=re.I)
    slug = re.sub(r"[-_/+.?=&%]+", " ", slug)
    return f"{cols[6] if len(cols) > 6 else ''} {cols[16] if len(cols) > 16 else ''} {cols[36] if len(cols) > 36 else ''} {cols[44] if len(cols) > 44 else ''} {cols[geo_name_idx] if len(cols) > geo_name_idx else ''} {slug}"


def add_stats(bucket: dict[str, Any], tone: float | None, gold: float | None, mentions: int, conflict: bool) -> None:
    bucket["events"] += 1
    bucket["mentions"] += mentions
    if tone is not None:
        bucket["toneSum"] += tone
        bucket["toneN"] += 1
    if gold is not None:
        bucket["goldSum"] += gold
        bucket["goldN"] += 1
    if conflict:
        bucket["conflict"] += 1


def driver_rank(candidate: dict[str, Any]) -> float:
    tone = candidate.get("tone") or 0
    mentions = candidate.get("mentions") or 0
    return (50 if candidate.get("conflict") else 0) + max(0, -tone) * 5 + math.log1p(max(0, mentions)) * 6


def driver_tag(candidate: dict[str, Any]) -> str:
    if candidate.get("conflict"):
        return "conflict event"
    tone = candidate.get("tone")
    if tone is not None and tone <= -2:
        return "negative tone"
    if (candidate.get("mentions") or 0) >= 8:
        return "volume spike"
    if tone is not None and tone < 0:
        return "negative tone"
    return "volume spike"


def parse_events_csv(raw: str, collect_drivers: bool = True) -> dict[str, Any]:
    buckets = {t["id"]: empty_bucket() for t in SCORED}
    country_buckets = {c["id"]: empty_bucket() for c in COUNTRIES}
    sample_urls: list[dict[str, str]] = []
    drivers: list[dict[str, Any]] = []
    sampled: set[str] = set()
    india_events = 0
    india_conflict = 0
    tone_sum = 0.0
    tone_n = 0
    for line in raw.splitlines():
        if not line:
            continue
        cols = line.split("\t")
        if len(cols) < 35:
            continue
        v2 = len(cols) >= 61
        geo_idx = 53 if v2 else 51
        geo_name_idx = 52 if v2 else 50
        url_idx = 60 if v2 else min(57, len(cols) - 1)
        try:
            tone = float(cols[34])
        except (ValueError, IndexError):
            tone = None
        try:
            gold = float(cols[30])
        except (ValueError, IndexError):
            gold = None
        try:
            quad = int(float(cols[29]))
        except (ValueError, IndexError):
            quad = 0
        try:
            root = int(float(cols[28]))
        except (ValueError, IndexError):
            root = 0
        try:
            mentions = int(float(cols[31]))
        except (ValueError, IndexError):
            mentions = 1
        conflict = quad in (3, 4) or root >= 14
        url = cols[url_idx] if len(cols) > url_idx else ""
        original = bool(url and re.match(r"^https?://", url, re.I) and "news.google.com" not in url)
        text = event_headline_text(cols, url_idx, geo_name_idx)
        for country in COUNTRIES:
            if not headline_fits_country(country, text):
                continue
            add_stats(country_buckets[country["id"]], tone, gold, mentions, conflict)
            if collect_drivers and original:
                drivers.append({"sliceId": country["id"], "url": url, "tone": tone, "goldstein": gold, "conflict": conflict, "mentions": mentions})
        if not india_related(cols, url_idx, geo_idx):
            continue
        india_events += 1
        if conflict:
            india_conflict += 1
        if tone is not None:
            tone_sum += tone
            tone_n += 1
        for theme in SCORED:
            if not theme_match(theme, cols, url_idx, geo_name_idx):
                continue
            add_stats(buckets[theme["id"]], tone, gold, mentions, conflict)
            key = f"{theme['id']} {url}"
            if collect_drivers and original and key not in sampled:
                sampled.add(key)
                sample_urls.append({"themeId": theme["id"], "url": url})
            if collect_drivers and original:
                drivers.append({"sliceId": theme["id"], "url": url, "tone": tone, "goldstein": gold, "conflict": conflict, "mentions": mentions})
    return {
        "indiaEvents": india_events,
        "indiaAvgTone": None if not tone_n else tone_sum / tone_n,
        "indiaConflictShare": None if not india_events else india_conflict / india_events,
        "themes": {tid: finish_bucket(bucket) for tid, bucket in buckets.items()},
        "countries": {cid: finish_bucket(bucket) for cid, bucket in country_buckets.items()},
        "sampleUrls": sample_urls,
        "drivers": keep_drivers(drivers) if collect_drivers else [],
    }


def keep_drivers(candidates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    best: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        key = f"{candidate['sliceId']} {candidate['url']}"
        prev = best.get(key)
        if prev is None or driver_rank(candidate) > driver_rank(prev):
            best[key] = candidate
    by_slice: dict[str, list[dict[str, Any]]] = {}
    for candidate in best.values():
        by_slice.setdefault(candidate["sliceId"], []).append(candidate)
    kept: list[dict[str, Any]] = []
    for slice_id, items in by_slice.items():
        theme = THEME_BY_ID.get(slice_id)
        country = COUNTRY_BY_ID.get(slice_id)

        def boost(item: dict[str, Any]) -> int:
            slug = re.sub(r"[-_/+.]+", " ", item["url"].lower())
            if theme:
                return (2 if headline_fits_theme(theme, slug) else 0) + (1 if title_matches_theme(theme, slug) else 0)
            if country:
                return 2 if any(word in slug for word in country["keywords"]) else 0
            return 0

        items.sort(key=lambda item: (boost(item), driver_rank(item)), reverse=True)
        kept.extend(items[:24])
    return kept


def merge_parses(parts: list[dict[str, Any]]) -> dict[str, Any]:
    buckets = {t["id"]: empty_bucket() for t in SCORED}
    country_buckets = {c["id"]: empty_bucket() for c in COUNTRIES}
    drivers: list[dict[str, Any]] = []
    sample_urls: list[dict[str, str]] = []
    india_events = 0
    tone_weighted = 0.0
    tone_weight = 0
    conflict_weighted = 0.0
    for part in parts:
        india_events += part["indiaEvents"]
        if part.get("indiaAvgTone") is not None and part["indiaEvents"]:
            tone_weighted += part["indiaAvgTone"] * part["indiaEvents"]
            tone_weight += part["indiaEvents"]
        if part.get("indiaConflictShare") is not None:
            conflict_weighted += part["indiaConflictShare"] * part["indiaEvents"]
        for theme in SCORED:
            src = part["themes"][theme["id"]]
            bucket = buckets[theme["id"]]
            bucket["events"] += src["events"]
            bucket["mentions"] += src["mentions"]
            if src.get("avgTone") is not None and src["events"]:
                bucket["toneSum"] += src["avgTone"] * src["events"]
                bucket["toneN"] += src["events"]
            if src.get("avgGoldstein") is not None and src["events"]:
                bucket["goldSum"] += src["avgGoldstein"] * src["events"]
                bucket["goldN"] += src["events"]
            bucket["conflict"] += src["conflictEvents"]
        for country in COUNTRIES:
            src = part["countries"][country["id"]]
            bucket = country_buckets[country["id"]]
            bucket["events"] += src["events"]
            bucket["mentions"] += src["mentions"]
            if src.get("avgTone") is not None and src["events"]:
                bucket["toneSum"] += src["avgTone"] * src["events"]
                bucket["toneN"] += src["events"]
            if src.get("avgGoldstein") is not None and src["events"]:
                bucket["goldSum"] += src["avgGoldstein"] * src["events"]
                bucket["goldN"] += src["events"]
            bucket["conflict"] += src["conflictEvents"]
        drivers.extend(part.get("drivers") or [])
        sample_urls.extend(part.get("sampleUrls") or [])
    return {
        "indiaEvents": india_events,
        "indiaAvgTone": None if not tone_weight else tone_weighted / tone_weight,
        "indiaConflictShare": None if not india_events else conflict_weighted / india_events,
        "themes": {tid: finish_bucket(bucket) for tid, bucket in buckets.items()},
        "countries": {cid: finish_bucket(bucket) for cid, bucket in country_buckets.items()},
        "sampleUrls": sample_urls,
        "drivers": keep_drivers(drivers),
    }


def unzip_csv(blob: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(blob)) as zf:
        name = zf.namelist()[0]
        return zf.read(name).decode("utf-8", errors="replace")


def stamp_utc(d: datetime) -> str:
    d = d.astimezone(timezone.utc)
    minute = (d.minute // 15) * 15
    return d.strftime("%Y%m%d%H") + f"{minute:02d}00"


def fetch_today_events() -> dict[str, Any]:
    last = fetch_text("https://data.gdeltproject.org/gdeltv2/lastupdate.txt", timeout=20)
    export_line = next((line for line in last.splitlines() if ".export.CSV.zip" in line), "")
    latest_url = export_line.strip().split()[-1] if export_line else ""
    match = re.search(r"(\d{14})\.export", latest_url)
    latest_stamp = match.group(1) if match else None
    if not latest_stamp:
        raise RuntimeError("GDELT last update was empty")
    latest = datetime(
        int(latest_stamp[0:4]),
        int(latest_stamp[4:6]),
        int(latest_stamp[6:8]),
        int(latest_stamp[8:10]),
        int(latest_stamp[10:12]),
        tzinfo=timezone.utc,
    )
    stamps = [stamp_utc(latest - timedelta(minutes=15 * i)) for i in range(96)]
    parts: list[dict[str, Any]] = []

    def one(stamp: str) -> dict[str, Any] | None:
        try:
            blob = fetch_bytes(f"https://data.gdeltproject.org/gdeltv2/{stamp}.export.CSV.zip", timeout=40, retries=2)
            return parse_events_csv(unzip_csv(blob), collect_drivers=True)
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = [pool.submit(one, stamp) for stamp in stamps]
        for fut in as_completed(futs):
            parsed = fut.result()
            if parsed:
                parts.append(parsed)
    if not parts:
        raise RuntimeError("No GDELT 2.0 export files could be read")
    return {"parse": merge_parses(parts), "files": len(parts), "latest": latest_stamp}


def fetch_daily_events(iso_day: str) -> dict[str, Any]:
    stamp = iso_day.replace("-", "")
    blob = fetch_bytes(f"https://data.gdeltproject.org/events/{stamp}.export.CSV.zip", timeout=90, retries=2)
    return parse_events_csv(unzip_csv(blob), collect_drivers=False)


def host_of(url: str) -> str:
    try:
        return urllib.parse.urlparse(url).hostname.replace("www.", "") if urllib.parse.urlparse(url).hostname else "Source"
    except Exception:
        return "Source"


def is_original_url(url: str) -> bool:
    if not re.match(r"^https?://", url or "", re.I):
        return False
    host = host_of(url)
    return not host.endswith("news.google.com") and not host.endswith("google.com")


def article_from_original(url: str) -> dict[str, Any] | None:
    try:
        html = fetch_text(url, timeout=12, headers={"User-Agent": BROWSER_UA}, retries=1)
    except Exception:
        return None
    og = re.search(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)["\']', html, re.I)
    if not og:
        og = re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:title["\']', html, re.I)
    title = og.group(1) if og else None
    if not title:
        found = re.search(r"<title[^>]*>([\s\S]*?)</title>", html, re.I)
        title = found.group(1) if found else None
    if not title:
        return None
    clean = decode_headline(re.sub(r"\s+", " ", title))[:220]
    published = None
    raw = (
        re.search(r'property=["\']article:published_time["\'][^>]*content=["\']([^"\']+)["\']', html, re.I)
        or re.search(r'"datePublished"\s*:\s*"([^"]+)"', html, re.I)
        or re.search(r'<time[^>]+datetime=["\']([^"\']+)["\']', html, re.I)
    )
    if raw:
        try:
            published = datetime.fromisoformat(raw.group(1).replace("Z", "+00:00")).astimezone(timezone.utc).isoformat()
        except ValueError:
            published = None
    return {"title": clean, "publishedAt": published} if clean else None


def parse_rss_items(xml: str) -> list[dict[str, str]]:
    items = []
    for block in re.findall(r"<item>([\s\S]*?)</item>", xml)[:12]:
        title_m = re.search(r"<title>([\s\S]*?)</title>", block)
        link_m = re.search(r"<link>([\s\S]*?)</link>", block)
        pub_m = re.search(r"<pubDate>([\s\S]*?)</pubDate>", block)
        source_m = re.search(r"<source[^>]*>([\s\S]*?)</source>", block)
        title = decode_headline(re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", title_m.group(1) if title_m else ""))
        link = decode_headline(re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", link_m.group(1) if link_m else ""))
        pub = pub_m.group(1) if pub_m else ""
        source = decode_headline(re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", source_m.group(1) if source_m else ""))
        items.append({"title": title, "link": link, "pub": pub, "source": source})
    return items


def resolve_google_link(link: str) -> str | None:
    try:
        req = urllib.request.Request(link, headers={"User-Agent": BROWSER_UA})
        with urllib.request.urlopen(req, timeout=15, context=CTX) as resp:
            landed = resp.geturl()
            html = resp.read().decode("utf-8", errors="replace")
        if is_original_url(landed):
            return landed
        signature = re.search(r'data-n-a-sg="([^"]+)"', html)
        timestamp = re.search(r'data-n-a-ts="([^"]+)"', html)
        article_id = link.split("?")[0].rstrip("/").split("/")[-1]
        if not signature or not timestamp or not article_id:
            return None
        inner = json.dumps(
            [
                "garturlreq",
                [["X", "X", ["X", "X"], None, None, 1, 1, "US:en", None, 1, None, None, None, None, None, 0, 1], "X", "X", 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0],
                article_id,
                int(timestamp.group(1)),
                signature.group(1),
            ]
        )
        body = urllib.parse.urlencode({"f.req": json.dumps([[["Fbv4je", inner, None, "generic"]]])}).encode()
        req = urllib.request.Request(
            "https://news.google.com/_/DotsSplashUi/data/batchexecute",
            data=body,
            headers={
                "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
                "User-Agent": BROWSER_UA,
                "Referer": "https://news.google.com/",
            },
        )
        with urllib.request.urlopen(req, timeout=15, context=CTX) as resp:
            text = resp.read().decode("utf-8", errors="replace")
        found = re.search(r'garturlres\\",\\"(https?:[^\\"]+)', text)
        if not found:
            return None
        decoded = found.group(1).replace("\\u003d", "=").replace("\\u0026", "&")
        return decoded if is_original_url(decoded) else None
    except Exception:
        return None


def fetch_google_news() -> tuple[list[dict[str, Any]], str | None]:
    headlines: list[dict[str, Any]] = []
    errors: list[str] = []
    jobs = [(t["id"], t["newsQuery"], lambda title, theme=t: headline_fits_theme(theme, title)) for t in SCORED]
    jobs += [(c["id"], c["newsQuery"], lambda title, country=c: headline_fits_country(country, title)) for c in COUNTRIES]

    def one(job: tuple[str, str, Any]) -> list[dict[str, Any]]:
        slice_id, query, keep = job
        q = urllib.parse.quote(f"{query} when:2d")
        url = f"https://news.google.com/rss/search?q={q}&hl=en-IN&gl=IN&ceid=IN:en"
        xml = fetch_text(url, timeout=20, retries=2)
        out = []
        for item in parse_rss_items(xml):
            if len(out) >= 4:
                break
            clean = re.sub(r" - [^-]+$", "", item["title"]).strip()
            if not clean or headline_noise(clean) or not keep(clean):
                continue
            original = resolve_google_link(item["link"]) if item["link"] else None
            published = None
            if item["pub"]:
                try:
                    published = datetime.strptime(item["pub"], "%a, %d %b %Y %H:%M:%S %Z").replace(tzinfo=timezone.utc).isoformat()
                except ValueError:
                    try:
                        published = datetime.strptime(item["pub"][:25], "%a, %d %b %Y %H:%M:%S").replace(tzinfo=timezone.utc).isoformat()
                    except ValueError:
                        published = None
            href = original or (item["link"] if is_original_url(item["link"]) else None)
            if not href:
                continue
            out.append(
                {
                    "themeId": slice_id,
                    "title": clean,
                    "url": href,
                    "source": item["source"] or host_of(href),
                    "publishedAt": published,
                }
            )
        return out

    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = {pool.submit(one, job): job[0] for job in jobs}
        for fut in as_completed(futs):
            slice_id = futs[fut]
            try:
                headlines.extend(fut.result())
            except Exception as exc:  # noqa: BLE001
                errors.append(f"{slice_id}: {exc}")
    return headlines, ("; ".join(errors) if errors else None)


def fetch_doc_headlines() -> tuple[list[dict[str, Any]], str | None]:
    articles: list[dict[str, Any]] = []
    errors: list[str] = []
    slices = [(t["id"], f"{t['newsQuery']} India") for t in SCORED] + [(c["id"], c["newsQuery"]) for c in COUNTRIES]
    last_call = 0.0
    deadline = time.time() + 50
    for slice_id, query in slices:
        if time.time() > deadline:
            break
        wait = 5.5 - (time.time() - last_call)
        if wait > 0:
            time.sleep(wait)
        last_call = time.time()
        try:
            q = urllib.parse.quote(query)
            url = f"https://api.gdeltproject.org/api/v2/doc/doc?query={q}&mode=artlist&maxrecords=10&format=json&timespan=2d&sort=datedesc"
            text = fetch_text(url, timeout=25, retries=2)
            if text.startswith("Please limit requests"):
                errors.append(f"{slice_id}: rate limited")
                time.sleep(8)
                continue
            payload = json.loads(text)
            for art in payload.get("articles") or []:
                title = art.get("title")
                href = art.get("url")
                if not title or not href or not is_original_url(href):
                    continue
                published = None
                seen = art.get("seendate") or ""
                match = re.match(r"^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$", seen)
                if match:
                    published = f"{match.group(1)}-{match.group(2)}-{match.group(3)}T{match.group(4)}:{match.group(5)}:{match.group(6)}Z"
                articles.append(
                    {
                        "themeId": slice_id,
                        "title": decode_headline(title),
                        "url": href,
                        "source": art.get("domain") or host_of(href),
                        "publishedAt": published,
                    }
                )
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{slice_id}: {exc}")
    return articles, ("; ".join(errors) if errors else None)


def headlines_from_urls(sample_urls: list[dict[str, str]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    by_theme: dict[str, list[str]] = {}
    for item in sample_urls:
        by_theme.setdefault(item["themeId"], []).append(item["url"])
    pages: dict[str, dict[str, Any] | None] = {}

    def fetch_page(url: str) -> dict[str, Any] | None:
        if url not in pages:
            pages[url] = article_from_original(url)
        return pages[url]

    for theme in SCORED:
        found = 0
        for url in by_theme.get(theme["id"], [])[:18]:
            if found >= 5:
                break
            if not is_original_url(url):
                continue
            article = fetch_page(url)
            if not article or headline_noise(article["title"]) or not headline_fits_theme(theme, article["title"]):
                continue
            found += 1
            out.append(
                {
                    "themeId": theme["id"],
                    "title": article["title"],
                    "url": url,
                    "source": host_of(url),
                    "publishedAt": article.get("publishedAt"),
                }
            )
    return out


def nse_timestamp(value: str) -> str:
    match = re.match(r"^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2})$", value)
    if not match:
        return now_utc().isoformat()
    months = {"Jan": "01", "Feb": "02", "Mar": "03", "Apr": "04", "May": "05", "Jun": "06", "Jul": "07", "Aug": "08", "Sep": "09", "Oct": "10", "Nov": "11", "Dec": "12"}
    iso = f"{match.group(3)}-{months.get(match.group(2), '01')}-{match.group(1)}T{match.group(4)}:{match.group(5)}:00+05:30"
    try:
        return datetime.fromisoformat(iso).astimezone(timezone.utc).isoformat()
    except ValueError:
        return now_utc().isoformat()


def parse_ist_stamp(value: str | None) -> str | None:
    if not value:
        return None
    try:
        raw = value if "T" in value else value.replace(" ", "T") + "+05:30"
        return datetime.fromisoformat(raw).astimezone(timezone.utc).isoformat()
    except ValueError:
        return None


def fetch_nse_indices() -> tuple[dict[str, dict[str, Any]], str | None]:
    try:
        data = fetch_json(
            "https://www.nseindia.in/api/allIndices",
            timeout=20,
            headers={"User-Agent": BROWSER_UA, "Accept": "application/json,text/plain,*/*", "Referer": "https://www.nseindia.in/"},
        )
        as_of = nse_timestamp(data["timestamp"]) if data.get("timestamp") else None
        by_name = {}
        for row in data.get("data") or []:
            if row.get("last") is None:
                continue
            by_name[row["index"]] = {
                "price": float(row["last"]),
                "changePct": None if row.get("percentChange") is None else float(row["percentChange"]),
                "source": "NSE India allIndices",
                "asOf": as_of,
                "instrument": row["index"],
            }
        return by_name, None
    except Exception as exc:  # noqa: BLE001
        return {}, str(exc)


def fetch_yahoo(symbol: str) -> dict[str, Any] | None:
    try:
        data = fetch_json(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?interval=1d&range=5d", timeout=20)
        result = (data.get("chart") or {}).get("result") or [None]
        result = result[0]
        if not result:
            return None
        meta = result.get("meta") or {}
        price = meta.get("regularMarketPrice")
        if price is None:
            return None
        change = meta.get("regularMarketChangePercent")
        if change is None:
            prev = meta.get("chartPreviousClose") or meta.get("previousClose")
            if prev:
                change = ((price - prev) / prev) * 100
        as_of = datetime.fromtimestamp(meta["regularMarketTime"], tz=timezone.utc).isoformat() if meta.get("regularMarketTime") else None
        return {
            "price": float(price),
            "changePct": None if change is None else float(change),
            "source": "Yahoo Finance",
            "asOf": as_of,
            "instrument": meta.get("shortName") or meta.get("longName") or symbol,
        }
    except Exception:
        return None


def fetch_moneycontrol_index(code: str) -> dict[str, Any] | None:
    try:
        data = fetch_json(f"https://priceapi.moneycontrol.com/pricefeed/notapplicable/inidicesindia/{urllib.parse.quote(code)}", timeout=15)
        row = data.get("data") or {}
        raw = str(row.get("pricecurrent") or "").replace(",", "")
        if not raw:
            return None
        price = float(raw)
        change = float(row["PERCCHANGE"]) if row.get("PERCCHANGE") not in (None, "") else None
        prev = float(str(row.get("priceprevclose") or "").replace(",", "") or "nan")
        if (change is None or math.isnan(change)) and not math.isnan(prev) and prev:
            change = ((price - prev) / prev) * 100
        return {"price": price, "changePct": None if change is None or math.isnan(change) else change, "source": "Moneycontrol", "asOf": parse_ist_stamp(row.get("lastupd")), "instrument": row.get("company") or code}
    except Exception:
        return None


def fetch_moneycontrol_stock(symbol: str, nse_symbol: str) -> dict[str, Any] | None:
    try:
        data = fetch_json(f"https://priceapi.moneycontrol.com/pricefeed/nse/equitycash/{urllib.parse.quote(symbol)}", timeout=15)
        row = data.get("data") or {}
        nseid = str(row.get("NSEID") or "").upper()
        if not nseid or nseid != nse_symbol.upper():
            return None
        raw = str(row.get("pricecurrent") or "").replace(",", "")
        if not raw or "*" in raw or raw.upper() == "NT":
            return None
        price = float(raw)
        prev = float(str(row.get("priceprevclose") or "").replace(",", "") or "nan")
        change = float(row["PERCCHANGE"]) if row.get("PERCCHANGE") not in (None, "") else None
        if (change is None or math.isnan(change)) and not math.isnan(prev) and prev:
            change = ((price - prev) / prev) * 100
        return {"price": price, "changePct": None if change is None or math.isnan(change) else change, "source": "Moneycontrol NSE cash", "asOf": parse_ist_stamp(row.get("lastupd")), "instrument": row.get("company") or symbol}
    except Exception:
        return None


def fetch_cnbc(symbol: str) -> dict[str, Any] | None:
    try:
        html = fetch_text(f"https://www.cnbc.com/quotes/{urllib.parse.quote(symbol)}", timeout=20, headers={"User-Agent": BROWSER_UA})
        last = re.search(r'"last"\s*:\s*"([^"]+)"', html)
        name = re.search(r'"name"\s*:\s*"([^"]+)"', html)
        stamp = re.search(r'"last_time"\s*:\s*"([^"]+)"', html)
        change = re.search(r'"change_pct"\s*:\s*"([^"]+)"', html)
        if not last:
            return None
        price = float(last.group(1).replace(",", ""))
        change_pct = float(change.group(1).replace("%", "")) if change else None
        as_of = None
        if stamp:
            try:
                as_of = datetime.fromisoformat(stamp.group(1).replace("Z", "+00:00")).astimezone(timezone.utc).isoformat()
            except ValueError:
                as_of = None
        return {"price": price, "changePct": change_pct, "source": "CNBC", "asOf": as_of, "instrument": name.group(1) if name else symbol}
    except Exception:
        return None


def fetch_fbil_usd() -> dict[str, Any] | None:
    try:
        html = fetch_text("https://www.rbi.org.in/", timeout=20, headers={"User-Agent": BROWSER_UA})
        rate = re.search(r"INR\s*/\s*1\s*USD[\s\S]{0,180}?([0-9]+\.[0-9]+)", html, re.I)
        as_at = re.search(r"As at\s+([0-9.]+)\s*pm of\s+([A-Za-z]+)\s+([0-9]{1,2}),\s+([0-9]{4})", html, re.I)
        if not rate:
            return None
        as_of = None
        if as_at:
            months = {"January": "01", "February": "02", "March": "03", "April": "04", "May": "05", "June": "06", "July": "07", "August": "08", "September": "09", "October": "10", "November": "11", "December": "12"}
            hour = str(int(float(as_at.group(1))) + 12).zfill(2)
            minute = as_at.group(1).split(".")[1].ljust(2, "0") if "." in as_at.group(1) else "00"
            as_of = datetime.fromisoformat(f"{as_at.group(4)}-{months.get(as_at.group(2), '01')}-{as_at.group(3).zfill(2)}T{hour}:{minute}:00+05:30").astimezone(timezone.utc).isoformat()
        return {"price": float(rate.group(1)), "changePct": None, "source": "RBI / FBIL reference rate", "asOf": as_of, "instrument": "FBIL USD/INR reference rate, 1:00 pm IST fixing"}
    except Exception:
        return None


def yahoo_from_contract(name: str, kind: str) -> str | None:
    match = re.search(r"\((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)'(\d{2})\)", name or "", re.I)
    if not match:
        return None
    mon = MONTH_CODE.get(match.group(1)[0].upper() + match.group(1)[1:3].lower())
    if not mon:
        return None
    return f"BZ{mon}{match.group(2)}.NYM" if kind == "brent" else f"GC{mon}{match.group(2)}.CMX"


def gap_pct(a: float, b: float) -> float:
    base = max(abs(a), abs(b))
    return 0.0 if base == 0 else (abs(a - b) / base) * 100


def finish_quote(market: dict[str, Any], primary: dict[str, Any] | None, check: dict[str, Any] | None, note: str | None) -> dict[str, Any]:
    price = None if not primary else primary.get("price")
    check_price = None if not check else check.get("price")
    gap = gap_pct(price, check_price) if price is not None and check_price is not None else None
    if price is None:
        verify = "na"
    elif gap is None:
        verify = "unchecked"
    elif gap > 0.5:
        verify = "gap"
    else:
        verify = "matched"
    return {
        "id": market["id"],
        "label": market["label"],
        "price": price,
        "changePct": None if not primary else primary.get("changePct"),
        "currency": "INR" if market["kind"] in {"nse-index", "nse-stock", "fx-reference"} else "USD",
        "source": None if not primary else primary.get("source"),
        "asOf": None if not primary else primary.get("asOf"),
        "delayed": True,
        "status": "na" if price is None else "ok",
        "checkPrice": check_price,
        "checkSource": None if not check else check.get("source"),
        "checkAsOf": None if not check else check.get("asOf"),
        "gapPct": None if gap is None else round(gap * 1000) / 1000,
        "verifyStatus": verify,
        "instrument": market["label"] if not primary else primary.get("instrument"),
        "note": note,
    }


def fetch_yahoo_history(series_id: str, symbol: str | None = None) -> list[dict[str, Any]]:
    market = MARKET_BY_ID[series_id]
    if series_id == "BRENTICE":
        return []
    chart_symbol = symbol or market.get("historyYahoo") or market["yahoo"]
    if not symbol and series_id in {"BRENT", "GOLD"} and market.get("cnbc"):
        cnbc = fetch_cnbc(market["cnbc"])
        mapped = yahoo_from_contract(cnbc["instrument"], "brent" if series_id == "BRENT" else "gold") if cnbc else None
        if mapped:
            chart_symbol = mapped
    try:
        data = fetch_json(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(chart_symbol)}?interval=1d&range=6mo", timeout=25)
        result = ((data.get("chart") or {}).get("result") or [None])[0]
        if not result or not result.get("timestamp"):
            return []
        closes = (((result.get("indicators") or {}).get("quote") or [{}])[0]).get("close") or []
        out = []
        for ts, close in zip(result["timestamp"], closes):
            if close is None:
                continue
            out.append({"day": datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d"), "close": float(close)})
        return out
    except Exception:
        return []


def fetch_all_quotes() -> list[dict[str, Any]]:
    nse, _nse_error = fetch_nse_indices()
    fbil = fetch_fbil_usd()
    quotes = []
    for market in MARKETS:
        if market["kind"] == "nse-index":
            primary = nse.get(market["nseIndex"]) if market.get("nseIndex") else None
            check = None
            if market.get("moneycontrolIndex"):
                check = fetch_moneycontrol_index(market["moneycontrolIndex"])
            if check is None:
                check = fetch_yahoo(market["yahoo"])
            note = (
                None
                if primary and check
                else ("Second source unavailable. Official NSE print shown; cross-check is N/A." if primary else "NSE print missing. Displayed value is N/A rather than a substitute estimate.")
            )
            quotes.append(finish_quote(market, primary, check if primary else None, note))
            continue
        if market["kind"] == "nse-stock":
            primary = fetch_moneycontrol_stock(market["moneycontrolStock"], market["nseSymbol"]) if market.get("moneycontrolStock") and market.get("nseSymbol") else None
            check = fetch_yahoo(market["yahoo"])
            quotes.append(
                finish_quote(
                    market,
                    primary,
                    check,
                    "NSE quote-equity returns 403 from this host. Displayed print is Moneycontrol NSE cash for this NSE symbol, cross-checked against Yahoo Finance. A missing or mismatched Moneycontrol symbol is shown as N/A."
                    if primary
                    else "Moneycontrol NSE cash print missing or symbol mismatch. Displayed value is N/A rather than a substitute.",
                )
            )
            continue
        if market["kind"] == "fx-reference":
            spot = fetch_yahoo("INR=X")
            quotes.append(finish_quote(market, fbil, spot, "Primary is the FBIL USD/INR reference rate published by RBI. Cross-check is the spot rate, a different fixing. A gap above 0.5% is flagged."))
            continue
        if market["id"] in {"BRENT", "GOLD"}:
            cnbc = fetch_cnbc(market["cnbc"]) if market.get("cnbc") else None
            mapped = yahoo_from_contract(cnbc["instrument"], "brent" if market["id"] == "BRENT" else "gold") if cnbc else None
            yahoo = fetch_yahoo(mapped) if mapped else None
            note = (
                "Named NYMEX Brent front-month contract. Yahoo continuous BZ=F can sit on a different month and is not used as the displayed Brent print."
                if market["id"] == "BRENT"
                else "Named COMEX gold front-month contract, cross-checked against the matching Yahoo contract when the month can be mapped."
            )
            quotes.append(finish_quote(market, cnbc, yahoo, note))
            continue
        if market["id"] == "BRENTICE":
            primary = fetch_cnbc(market["cnbc"]) if market.get("cnbc") else None
            quotes.append(finish_quote(market, primary, None, "ICE Brent front month from CNBC. No second ICE print was available, so the cross-check is N/A rather than a NYMEX substitute."))
    return quotes


def score_slice(stats: dict[str, Any], history_events: list[int]) -> dict[str, Any]:
    baseline_window = history_events[-30:]
    baseline = mean(baseline_window) if len(baseline_window) >= 7 else None
    last7 = history_events[-6:] + [stats["events"]]
    prior7 = history_events[-13:-6]
    momentum = None
    if len(history_events) >= 13 and (mean(prior7) or 0) > 0:
        momentum = (mean(last7) or 0) / (mean(prior7) or 1)
    volume_ratio = None
    if baseline and baseline > 0:
        volume_ratio = stats["events"] / baseline
    elif stats["events"] > 0 and baseline == 0:
        volume_ratio = 2
    scored = theme_score(
        {
            "events": stats["events"],
            "volumeBaseline": baseline,
            "volumeRatio": volume_ratio,
            "avgTone": stats.get("avgTone"),
            "conflictShare": stats.get("conflictShare"),
            "avgGoldstein": stats.get("avgGoldstein"),
            "momentumRatio": momentum,
        }
    )
    return {
        **stats,
        "volumeBaseline": baseline,
        "volumeRatio": volume_ratio,
        "momentumRatio": momentum,
        "score": scored["score"],
        "band": scored["band"],
        "components": scored["components"],
    }


def why_sentence(name: str, band: str | None, events: int | None, volume_ratio: float | None, tone: float | None, headlines: list[str], min_events: int | None = None) -> str:
    if min_events is not None and (events is None or events < min_events):
        base = f"{name} is N/A today: too few events to score ({events or 0})."
        if not headlines:
            return base
        return f"{base} Headlines: {'; '.join(headlines[:2])}."
    if not band:
        return f"{name} is N/A today."
    bits = []
    if volume_ratio is not None:
        bits.append(f"coverage is {volume_ratio:.1f}× normal")
    if tone is not None:
        tone_word = "very negative" if tone < -4 else "negative" if tone < -1 else "near neutral"
        bits.append(f"tone is {tone_word} ({tone:.1f})")
    because = f" because {' and '.join(bits)}" if bits else ""
    if not headlines:
        return f"{name} is {band} today{because}. Driving headlines N/A."
    return f"{name} is {band} today{because}, driven mainly by: {'; '.join(headlines[:2])}."


def load_shock_averages() -> list[dict[str, Any]]:
    try:
        text = SHOCK_LOCAL.read_text() if SHOCK_LOCAL.exists() else fetch_text(SHOCK_CSV, timeout=15, retries=2)
        rows = list(csv.DictReader(io.StringIO(text)))
        grouped: dict[str, list[float]] = {}
        for row in rows:
            if row.get("asset") != "Nifty 50" or not row.get("event_day_return"):
                continue
            try:
                value = float(row["event_day_return"])
            except ValueError:
                continue
            grouped.setdefault(row.get("theme") or "", []).append(value)
        return [
            {"theme": theme, "events": len(values), "niftyEventDayPct": (sum(values) / len(values)) * 100}
            for theme, values in grouped.items()
            if theme
        ]
    except Exception:
        return []


def bootstrap_history() -> dict[str, Any]:
    existing = read_json(HISTORY, None)
    if existing and existing.get("days"):
        return existing
    seed = read_json(SEED, None)
    if not seed:
        return {"days": [], "markets": {}, "sourceNotes": []}
    days = []
    by_theme: dict[str, list[int]] = {t["id"]: [] for t in SCORED}
    for day in seed.get("days") or []:
        scored_themes = {}
        theme_scores: dict[str, float | None] = {}
        for theme in SCORED:
            stats = (day.get("themes") or {}).get(theme["id"])
            if not stats:
                continue
            scored = score_slice(stats, by_theme[theme["id"]])
            scored_themes[theme["id"]] = scored
            by_theme[theme["id"]].append(stats["events"])
            if theme["id"] != "usiranisrael":
                theme_scores[theme["id"]] = scored["score"]
        days.append(
            {
                "date": day["date"],
                "indiaEvents": day.get("indiaEvents"),
                "source": "GDELT 1.0 daily Events export",
                "themes": scored_themes,
                "countries": {},
                "index": overall_score(theme_scores),
            }
        )
    markets = {}
    for key, payload in (seed.get("markets") or {}).items():
        markets[key] = [{"day": p["date"], "close": p["close"]} for p in payload.get("points") or []]
    return {
        "generatedAt": seed.get("generatedAt"),
        "eventSource": seed.get("eventSource"),
        "days": days,
        "markets": markets,
        "sourceNotes": ["History seeded from GDELT 1.0 daily aggregates computed for the original desk."],
    }


def backfill_missing_days(history: dict[str, Any], until_day: str) -> list[str]:
    notes = []
    have = {row["date"] for row in history.get("days") or []}
    if not have:
        return notes
    start = datetime.strptime(max(have), "%Y-%m-%d").date() + timedelta(days=1)
    end = datetime.strptime(until_day, "%Y-%m-%d").date() - timedelta(days=1)
    day = start
    by_theme: dict[str, list[int]] = {t["id"]: [] for t in SCORED}
    by_country: dict[str, list[int]] = {c["id"]: [] for c in COUNTRIES}
    for row in history["days"]:
        for theme in SCORED:
            stats = (row.get("themes") or {}).get(theme["id"])
            if stats and stats.get("events") is not None:
                by_theme[theme["id"]].append(int(stats["events"]))
        for country in COUNTRIES:
            stats = (row.get("countries") or {}).get(country["id"])
            if stats and stats.get("events") is not None:
                by_country[country["id"]].append(int(stats["events"]))
    while day <= end:
        iso = day.isoformat()
        try:
            parsed = fetch_daily_events(iso)
            scored_themes = {}
            theme_scores: dict[str, float | None] = {}
            for theme in SCORED:
                stats = parsed["themes"][theme["id"]]
                scored = score_slice(stats, by_theme[theme["id"]])
                scored_themes[theme["id"]] = scored
                by_theme[theme["id"]].append(stats["events"])
                if theme["id"] != "usiranisrael":
                    theme_scores[theme["id"]] = scored["score"]
            countries = {}
            for country in COUNTRIES:
                stats = parsed["countries"][country["id"]]
                scored = score_slice(stats, by_country[country["id"]])
                if stats["events"] < MIN_COUNTRY_EVENTS:
                    scored["score"] = None
                    scored["band"] = None
                countries[country["id"]] = scored
                by_country[country["id"]].append(stats["events"])
            history["days"].append(
                {
                    "date": iso,
                    "indiaEvents": parsed["indiaEvents"],
                    "source": "GDELT 1.0 daily Events export",
                    "themes": scored_themes,
                    "countries": countries,
                    "index": overall_score(theme_scores),
                }
            )
            notes.append(f"Backfilled {iso} from GDELT daily file")
        except Exception as exc:  # noqa: BLE001
            notes.append(f"Daily file {iso} unavailable: {exc}")
        day += timedelta(days=1)
    return notes


def history_events(history: dict[str, Any], slice_id: str, before_day: str, country: bool = False) -> list[int]:
    out = []
    key = "countries" if country else "themes"
    for row in history.get("days") or []:
        if row["date"] >= before_day:
            continue
        stats = (row.get(key) or {}).get(slice_id)
        if stats and stats.get("events") is not None:
            out.append(int(stats["events"]))
    return out


def upsert_day(history: dict[str, Any], day_row: dict[str, Any]) -> None:
    days = history.setdefault("days", [])
    for i, row in enumerate(days):
        if row["date"] == day_row["date"]:
            days[i] = day_row
            break
    else:
        days.append(day_row)
    days.sort(key=lambda row: row["date"])
    history["days"] = days[-120:]


def filter_headlines(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    kept = []
    seen = set()
    for row in rows:
        title = decode_headline(row.get("title") or "")
        url = row.get("url") or ""
        if not title or not is_original_url(url) or headline_noise(title):
            continue
        theme = THEME_BY_ID.get(row.get("themeId"))
        country = COUNTRY_BY_ID.get(row.get("themeId"))
        if theme and not headline_fits_theme(theme, title):
            continue
        if country and not headline_fits_country(country, title):
            continue
        if not theme and not country:
            continue
        key = (row.get("themeId"), url)
        if key in seen:
            continue
        seen.add(key)
        kept.append({**row, "title": title})
    return kept


def pick_headlines(rows: list[dict[str, Any]], slice_id: str, limit: int = 8) -> list[dict[str, Any]]:
    matched = [row for row in rows if row.get("themeId") == slice_id and headline_recent_enough(row.get("publishedAt"))]
    matched.sort(key=lambda row: (headline_rank(row["title"]), row.get("publishedAt") or ""), reverse=True)
    return matched[:limit]


def fill_drivers(existing: list[dict[str, Any]], headlines: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = list(existing)
    seen = {item["url"] for item in out}
    for headline in headlines:
        if len(out) >= 5:
            break
        if headline["url"] in seen:
            continue
        seen.add(headline["url"])
        out.append(
            {
                "title": headline["title"],
                "url": headline["url"],
                "source": headline.get("source"),
                "publishedAt": headline.get("publishedAt"),
                "tag": "headline",
            }
        )
    return out[:5]


def resolve_driver_titles(candidates: list[dict[str, Any]], slice_id: str) -> list[dict[str, Any]]:
    theme = THEME_BY_ID.get(slice_id)
    country = COUNTRY_BY_ID.get(slice_id)
    out = []
    seen_titles = set()
    for candidate in candidates:
        if len(out) >= 5:
            break
        url = candidate.get("url") or ""
        if not is_original_url(url):
            continue
        article = article_from_original(url)
        if not article:
            continue
        title = article["title"]
        if theme and not headline_fits_theme(theme, title):
            continue
        if country and not headline_fits_country(country, title):
            continue
        key = re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()[:72]
        if key in seen_titles:
            continue
        seen_titles.add(key)
        out.append(
            {
                "title": title,
                "url": url,
                "source": host_of(url),
                "publishedAt": article.get("publishedAt"),
                "tag": driver_tag(candidate),
            }
        )
    return out


def quote_map(quotes: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {q["id"]: q for q in quotes}


def market_cards(ids: list[str], quotes: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    cards = []
    for mid in ids:
        q = quotes.get(mid) or {}
        market = MARKET_BY_ID.get(mid) or {"label": mid}
        cards.append(
            {
                "id": mid,
                "label": q.get("label") or market["label"],
                "price": q.get("price"),
                "changePct": q.get("changePct"),
                "source": q.get("source"),
                "asOf": q.get("asOf"),
                "status": q.get("status") or "na",
                "checkPrice": q.get("checkPrice"),
                "checkSource": q.get("checkSource"),
                "gapPct": q.get("gapPct"),
                "verifyStatus": q.get("verifyStatus"),
            }
        )
    return cards


def prior_score(history: dict[str, Any], slice_id: str, day: str, country: bool = False) -> float | None:
    key = "countries" if country else "themes"
    rows = [row for row in history.get("days") or [] if row["date"] < day]
    for row in reversed(rows):
        stats = (row.get(key) or {}).get(slice_id) or {}
        if stats.get("score") is not None:
            return stats["score"]
    return None


def spark_for(history: dict[str, Any], slice_id: str, country: bool = False) -> list[dict[str, Any]]:
    key = "countries" if country else "themes"
    points = []
    for row in history.get("days") or []:
        stats = (row.get(key) or {}).get(slice_id) or {}
        points.append({"day": row["date"], "score": stats.get("score")})
    return points[-7:]


def build_takeaway(index: dict[str, Any], themes: list[dict[str, Any]], quotes: list[dict[str, Any]], shock: list[dict[str, Any]]) -> dict[str, Any]:
    ranked = sorted(themes, key=lambda t: ((t.get("score") if t.get("score") is not None else -1), t.get("weight") or 0), reverse=True)
    top = ranked[0] if ranked else None
    countries = next((t.get("countries") or [] for t in themes if t["id"] == "neighbourhood"), [])
    hot_country = sorted([c for c in countries if c.get("score") is not None], key=lambda c: c.get("score") or -1, reverse=True)
    hot_country = hot_country[0] if hot_country else None
    concern = hot_country["name"] if top and top["id"] == "neighbourhood" and hot_country and (hot_country.get("score") or 0) >= 30 else (top.get("short") if top else "N/A")
    concern_parent = "neighbourhood" if top and top["id"] == "neighbourhood" and concern != top.get("short") else (top.get("id") if top else None)
    steady_name = {"china": "China", "pakistan": "Pakistan", "mideast": "the Gulf", "us": "USA", "russia": "Russia", "indopacific": "Indo-Pacific", "neighbourhood": "Neighbourhood"}
    steady = [steady_name.get(t["id"], t["short"]) for t in ranked if t.get("band") == "Calm" and t["id"] != concern_parent]
    if not steady:
        calm_clause = "; no theatre is in the Calm band"
    elif len(steady) == 1:
        calm_clause = f"; {steady[0]} is steady"
    elif len(steady) == 2:
        calm_clause = f"; {steady[0]} and {steady[1]} are steady"
    else:
        calm_clause = f"; {', '.join(steady[:-1])} and {steady[-1]} are steady"
    band_word = {"High Alert": "High Alert", "Elevated / Watch": "Watch", "Calm": "Calm"}.get(index.get("band"), "N/A")
    verdict = f"Overall {band_word}. The real concern today is {concern}{calm_clause}."
    channels = {
        "mideast": {"ids": ["BRENT", "USDINR", "IOC", "BPCL", "HINDPETRO"]},
        "usiranisrael": {"ids": ["BRENT", "USDINR", "IOC", "BPCL", "HINDPETRO"]},
        "pakistan": {"ids": ["HAL", "BEL", "BDL"]},
        "china": {"ids": ["HAL", "BEL", "BDL"]},
        "us": {"ids": ["NIFTYIT", "USDINR"]},
        "russia": {"ids": ["BRENT"]},
        "neighbourhood": {"ids": [], "limited": True},
        "indopacific": {"ids": [], "limited": True},
    }
    labels = {"BRENT": "Brent", "USDINR": "USD/INR", "IOC": "IOC", "BPCL": "BPCL", "HINDPETRO": "HPCL", "HAL": "HAL", "BEL": "BEL", "BDL": "BDL", "NIFTYIT": "Nifty IT"}
    qmap = quote_map(quotes)

    def move_text(mid: str, change: float | None) -> str:
        label = labels.get(mid, mid)
        if mid == "USDINR" and change is None:
            return "USD/INR once-a-day fixing"
        if change is None:
            return f"{label} N/A"
        if abs(change) < 0.1:
            return f"{label} flat"
        return f"{label} {'+' if change > 0 else ''}{change:.1f}%"

    impact_parts = []
    for theme in ranked[:2]:
        channel = channels.get(theme["id"])
        if not channel or channel.get("limited"):
            impact_parts.append(f"{theme['short']}: limited direct market link.")
            continue
        moves = [move_text(mid, (qmap.get(mid) or {}).get("changePct")) for mid in channel["ids"]]
        known = [(qmap.get(mid) or {}).get("changePct") for mid in channel["ids"]]
        known = [v for v in known if v is not None]
        calm_tape = bool(known) and all(abs(v) < 0.5 for v in known)
        impact_parts.append(f"{theme['short']}, delayed: {', '.join(moves)}{' — no market stress yet' if calm_tape else ''}.")
    history_theme = next((t for t in ranked if t["id"] == concern_parent), top)
    history = None
    if history_theme:
        study = SHOCK_MAP.get(history_theme["id"])
        row = next((item for item in shock if item["theme"] == study), None)
        if row and row["events"] >= 2:
            sign = "+" if row["niftyEventDayPct"] > 0 else ""
            history = f"Past {row['theme']} events: average Nifty event-day {sign}{row['niftyEventDayPct']:.2f}%. Source: Shock Study, {row['events']} events."
    return {"verdict": verdict, "impact": " ".join(impact_parts), "history": history, "shockUrl": "../shock-study/"}


def build_brief(day: str, index: dict[str, Any], themes: list[dict[str, Any]], quotes: list[dict[str, Any]], history: dict[str, Any]) -> dict[str, Any]:
    prev = None
    for row in reversed(history.get("days") or []):
        if row["date"] < day:
            prev = row
            break
    ymap = {}
    if prev:
        for theme in SCORED:
            stats = (prev.get("themes") or {}).get(theme["id"]) or {}
            ymap[theme["id"]] = stats.get("score")
    moves = []
    for theme in themes + ([themes[-1]["subtheme"]] if themes and themes[-1].get("subtheme") else []):
        pass
    scored = []
    for theme in themes:
        scored.append(theme)
        if theme.get("subtheme"):
            scored.append(theme["subtheme"])
    movers = []
    for theme in scored:
        if theme["id"] == "usiranisrael":
            continue
        prev_score = ymap.get(theme["id"])
        delta = None if theme.get("score") is None or prev_score is None else round((theme["score"] - prev_score) * 10) / 10
        movers.append({**theme, "delta": delta})
    movers.sort(key=lambda item: abs(item["delta"] or 0), reverse=True)
    top_movers = [m for m in movers if m["delta"] is not None and abs(m["delta"]) >= 0.3][:3]
    lines = []
    change = "change N/A" if index.get("change") is None else f"{'+' if index['change'] > 0 else ''}{index['change']:.1f} vs prior session"
    if index.get("score") is None:
        return {"day": day, "title": f"Evening brief · {day}", "body": "", "bullets": []}
    lines.append(f"Index {index['score']:.1f} · {index.get('band')} · {change}.")
    if not top_movers:
        lines.append("Biggest movers N/A.")
    for mover in top_movers:
        driver = (mover.get("drivers") or [{}])[0]
        headline = driver.get("title") or "driving headline N/A"
        delta = f"{'+' if mover['delta'] > 0 else ''}{mover['delta']:.1f}"
        lines.append(f"{mover['short']} {mover['score']:.1f} ({delta}). {headline}")
    sub = next((t.get("subtheme") for t in themes if t.get("subtheme")), None)
    if not sub or sub.get("score") is None:
        lines.append("US–Iran–Israel N/A · tracked inside Middle East.")
    else:
        lines.append(f"US–Iran–Israel {sub['score']:.1f} · {sub.get('band') or 'N/A'} · tracked inside Middle East.")
    qmap = quote_map(quotes)
    for mid in ["NIFTY50", "INDIAVIX", "USDINR", "BRENT"]:
        q = qmap.get(mid)
        if not q or q.get("price") is None:
            lines.append(f"{(q or {}).get('label') or mid} N/A.")
            continue
        ch = "once-a-day fixing" if mid == "USDINR" and q.get("changePct") is None else ("change N/A" if q.get("changePct") is None else f"{'+' if q['changePct'] > 0 else ''}{q['changePct']:.2f}%")
        digits = 4 if mid == "USDINR" else 2
        lines.append(f"{q['label']} {q['price']:,.{digits}f} ({ch}) · {q.get('source')}.")
    lines.append("Research only. Not investment advice.")
    return {"day": day, "title": f"Evening brief · {day}", "body": "\n".join(lines), "bullets": lines}


def merge_quotes(fresh: list[dict[str, Any]], previous: list[dict[str, Any]]) -> list[dict[str, Any]]:
    prev = {q["id"]: q for q in previous}
    out = []
    for quote in fresh:
        if quote.get("price") is None and prev.get(quote["id"], {}).get("price") is not None:
            kept = dict(prev[quote["id"]])
            kept["status"] = "stale"
            kept["note"] = (kept.get("note") or "") + " Latest fetch missed this print, so the previous delayed quote is shown."
            out.append(kept)
        else:
            out.append(quote)
    return out


def main() -> int:
    DATA.mkdir(parents=True, exist_ok=True)
    notes: list[str] = []
    previous = read_json(SNAPSHOT, None)
    history = bootstrap_history()
    day = ist_date_string()
    notes.extend(backfill_missing_days(history, day))

    events_ok = False
    parse = None
    events_source = None
    events_error = None
    try:
        today = fetch_today_events()
        parse = today["parse"]
        events_source = f"GDELT 2.0 Events, {today['files']} fifteen-minute files"
        events_ok = True
        notes.append(f"Events: india {parse['indiaEvents']} from {today['files']} files")
    except Exception as exc:  # noqa: BLE001
        events_error = str(exc)
        notes.append(f"Events kept previous: {exc}")

    headlines: list[dict[str, Any]] = []
    google, google_error = fetch_google_news()
    headlines.extend(google)
    notes.append(f"Google News {len(google)}" + (f" · {google_error}" if google_error else ""))
    doc, doc_error = fetch_doc_headlines()
    headlines.extend(doc)
    notes.append(f"GDELT DOC {len(doc)}" + (f" · {doc_error}" if doc_error else ""))
    if parse:
        try:
            originals = headlines_from_urls(parse.get("sampleUrls") or [])
            headlines.extend(originals)
            notes.append(f"Original event URLs {len(originals)}")
        except Exception as exc:  # noqa: BLE001
            notes.append(f"Original URL titles skipped: {exc}")
    if previous and previous.get("timeline") and len(headlines) < 8:
        headlines.extend(previous.get("timeline") or [])
        notes.append("Headline feed filled from the previous snapshot where the live fetch was thin")
    headlines = filter_headlines(headlines)

    quotes: list[dict[str, Any]] = []
    try:
        quotes = fetch_all_quotes()
        notes.append(f"Quotes {sum(1 for q in quotes if q.get('price') is not None)}/{len(quotes)}")
    except Exception as exc:  # noqa: BLE001
        notes.append(f"Markets kept previous: {exc}")
        quotes = (previous or {}).get("quotes") or []
    if previous:
        quotes = merge_quotes(quotes or previous.get("quotes") or [], previous.get("quotes") or [])

    market_history = dict(history.get("markets") or {})
    for market in MARKETS:
        points = fetch_yahoo_history(market["id"])
        if len(points) > 1:
            market_history[market["id"]] = points
        time.sleep(0.15)
    history["markets"] = market_history

    if parse and events_ok:
        country_counts = {}
        for country in COUNTRIES:
            seen = {row["url"] for row in headlines if headline_fits_country(country, row["title"]) and headline_recent_enough(row.get("publishedAt"))}
            country_counts[country["id"]] = len(seen)
        scored_themes = {}
        theme_scores: dict[str, float | None] = {}
        for theme in SCORED:
            stats = dict(parse["themes"][theme["id"]])
            scored = score_slice(stats, history_events(history, theme["id"], day))
            scored_themes[theme["id"]] = scored
            if theme["id"] != "usiranisrael":
                theme_scores[theme["id"]] = scored["score"]
        countries = {}
        for country in COUNTRIES:
            stats = dict(parse["countries"][country["id"]])
            stats["events"] = max(stats["events"], country_counts.get(country["id"], 0))
            scored = score_slice(stats, history_events(history, country["id"], day, country=True))
            if stats["events"] < MIN_COUNTRY_EVENTS:
                scored["score"] = None
                scored["band"] = None
            countries[country["id"]] = scored
        index_score = overall_score(theme_scores)
        prev_index = None
        for row in reversed(history.get("days") or []):
            if row["date"] < day and row.get("index") is not None:
                prev_index = row["index"]
                break
        change = None if index_score is None or prev_index is None else round((index_score - prev_index) * 10) / 10
        upsert_day(
            history,
            {
                "date": day,
                "indiaEvents": parse["indiaEvents"],
                "source": events_source,
                "themes": scored_themes,
                "countries": countries,
                "index": index_score,
                "prevScore": prev_index,
                "change": change,
            },
        )
    elif previous and previous.get("index"):
        notes.append("Today's event score was not replaced because the GDELT fetch failed")
        scored_themes = {}
        countries = {}
        day_row = next((row for row in history.get("days") or [] if row["date"] == (previous.get("index") or {}).get("day")), None)
        if day_row:
            scored_themes = day_row.get("themes") or {}
            countries = day_row.get("countries") or {}
            index_score = day_row.get("index")
            change = day_row.get("change")
            prev_index = day_row.get("prevScore")
            day = day_row["date"]
        else:
            index_score = previous["index"].get("score")
            change = previous["index"].get("change")
            prev_index = previous["index"].get("prevScore")
    else:
        notes.append("No event scores available yet")
        write_json(STATUS, {"ok": False, "updatedAt": now_utc().isoformat(), "notes": notes, "eventsError": events_error})
        return 1

    qmap = quote_map(quotes)
    drivers_by_slice: dict[str, list[dict[str, Any]]] = {}
    if parse:
        by_slice: dict[str, list[dict[str, Any]]] = {}
        for candidate in parse.get("drivers") or []:
            by_slice.setdefault(candidate["sliceId"], []).append(candidate)
        for slice_id, items in by_slice.items():
            try:
                drivers_by_slice[slice_id] = resolve_driver_titles(items, slice_id)
            except Exception:
                drivers_by_slice[slice_id] = []

    theme_cards = []
    for theme in THEMES:
        stats = scored_themes.get(theme["id"]) or {}
        feed = pick_headlines(headlines, theme["id"], 8)
        if len(feed) < 5:
            extra = [row for row in headlines if row.get("themeId") != theme["id"] and headline_fits_theme(theme, row["title"])]
            for row in extra:
                if len(feed) >= 5:
                    break
                if any(item["url"] == row["url"] for item in feed):
                    continue
                feed.append(row)
        drivers = fill_drivers(drivers_by_slice.get(theme["id"]) or [], feed)
        prior = prior_score(history, theme["id"], day)
        change_theme = None if stats.get("score") is None or prior is None else round((stats["score"] - prior) * 10) / 10
        card = {
            "id": theme["id"],
            "name": theme["name"],
            "short": theme["short"],
            "blurb": theme["blurb"],
            "score": stats.get("score"),
            "band": stats.get("band"),
            "change": change_theme,
            "events": stats.get("events"),
            "spark": spark_for(history, theme["id"]),
            "headlines": feed[:5],
            "markets": market_cards(theme["markets"], qmap),
            "components": stats.get("components") or component_scores({}),
            "weight": THEME_WEIGHTS[theme["id"]],
            "why": why_sentence(theme["short"], stats.get("band"), stats.get("events"), stats.get("volumeRatio"), stats.get("avgTone"), [d["title"] for d in drivers]),
            "drivers": drivers,
            "volumeRatio": stats.get("volumeRatio"),
            "avgTone": stats.get("avgTone"),
        }
        if theme["id"] == "mideast":
            sub_stats = scored_themes.get("usiranisrael") or {}
            sub_feed = pick_headlines(headlines, "usiranisrael", 8)
            sub_drivers = fill_drivers(drivers_by_slice.get("usiranisrael") or [], sub_feed)
            sub_prior = prior_score(history, "usiranisrael", day)
            card["subtheme"] = {
                "id": "usiranisrael",
                "name": SUBTHEME["name"],
                "short": SUBTHEME["short"],
                "blurb": SUBTHEME["blurb"],
                "score": sub_stats.get("score"),
                "band": sub_stats.get("band"),
                "change": None if sub_stats.get("score") is None or sub_prior is None else round((sub_stats["score"] - sub_prior) * 10) / 10,
                "events": sub_stats.get("events"),
                "spark": spark_for(history, "usiranisrael"),
                "headlines": sub_feed[:5],
                "markets": market_cards(SUBTHEME["markets"], qmap),
                "components": sub_stats.get("components") or component_scores({}),
                "weight": 0,
                "why": why_sentence(SUBTHEME["short"], sub_stats.get("band"), sub_stats.get("events"), sub_stats.get("volumeRatio"), sub_stats.get("avgTone"), [d["title"] for d in sub_drivers]),
                "drivers": sub_drivers,
            }
        if theme["id"] == "neighbourhood":
            country_cards = []
            for country in COUNTRIES:
                cstats = countries.get(country["id"]) or {}
                cfeed = pick_headlines(headlines, country["id"], 5)
                cdrivers = fill_drivers(drivers_by_slice.get(country["id"]) or [], cfeed)
                country_cards.append(
                    {
                        "id": country["id"],
                        "name": country["name"],
                        "score": cstats.get("score"),
                        "band": cstats.get("band"),
                        "events": cstats.get("events"),
                        "why": why_sentence(country["name"], cstats.get("band"), cstats.get("events"), cstats.get("volumeRatio"), cstats.get("avgTone"), [d["title"] for d in cdrivers], MIN_COUNTRY_EVENTS),
                        "drivers": cdrivers,
                    }
                )
            card["countries"] = country_cards
        theme_cards.append(card)

    index = {
        "day": day,
        "score": index_score,
        "band": band_for(index_score),
        "change": change,
        "prevScore": prev_index,
    }
    shock = load_shock_averages()
    takeaway = build_takeaway(index, theme_cards, quotes, shock)
    brief = build_brief(day, index, theme_cards, quotes, history)
    briefs = read_json(BRIEFS, {"items": []})
    items = [item for item in briefs.get("items") or [] if item.get("day") != day]
    if brief.get("bullets"):
        items.insert(0, brief)
    briefs = {"items": items[:30]}

    timeline = sorted(headlines, key=lambda row: row.get("publishedAt") or "", reverse=True)[:80]
    index_history = [{"day": row["date"], "score": row.get("index")} for row in history.get("days") or []]
    nifty_history = market_history.get("NIFTY50") or []
    theme_charts = []
    for theme in THEMES:
        theme_charts.append(
            {
                "id": theme["id"],
                "name": theme["name"],
                "history": [{"day": row["date"], "score": ((row.get("themes") or {}).get(theme["id"]) or {}).get("score")} for row in history.get("days") or []],
                "marketLabel": theme["chartLabel"],
                "market": market_history.get(theme["chartMarket"]) or [],
            }
        )

    updated = now_utc()
    snapshot = {
        "updatedAt": updated.isoformat(),
        "updatedAtIst": format_ist(updated),
        "scoreDay": day,
        "eventsSource": events_source or (previous or {}).get("eventsSource"),
        "eventsError": events_error,
        "index": index,
        "takeaway": takeaway,
        "themes": theme_cards,
        "quotes": quotes,
        "indexHistory": index_history,
        "niftyHistory": nifty_history,
        "themeCharts": theme_charts,
        "brief": brief,
        "timeline": timeline,
        "facts": FACTS,
        "matchedQuotes": sum(1 for q in quotes if q.get("verifyStatus") == "matched"),
        "highAlertCount": sum(1 for t in theme_cards if t.get("band") == "High Alert"),
    }

    if snapshot["index"].get("score") is None and previous:
        notes.append("Snapshot kept previous because the new index was empty")
        snapshot = previous
        snapshot["eventsError"] = events_error
        snapshot["updatedAt"] = previous.get("updatedAt")
        snapshot["updatedAtIst"] = previous.get("updatedAtIst")

    write_json(HISTORY, history)
    write_json(SNAPSHOT, snapshot)
    write_json(BRIEFS, briefs)
    write_json(
        STATUS,
        {
            "ok": snapshot.get("index", {}).get("score") is not None,
            "updatedAt": updated.isoformat(),
            "updatedAtIst": format_ist(updated),
            "scoreDay": snapshot.get("scoreDay"),
            "eventsSource": snapshot.get("eventsSource"),
            "eventsError": events_error,
            "notes": notes,
            "historyDays": len(history.get("days") or []),
        },
    )
    print("\n".join(notes))
    print(f"Wrote snapshot score={snapshot.get('index', {}).get('score')} day={snapshot.get('scoreDay')} history={len(history.get('days') or [])}")
    return 0 if snapshot.get("index", {}).get("score") is not None else 1


if __name__ == "__main__":
    raise SystemExit(main())
