#!/usr/bin/env python3
"""Store delayed Nifty, VIX, Brent, gold and USD/INR prints for Finance HQ.

Yahoo Finance is the keyless source. A failed fetch keeps the previous file.
These are delayed prints, not live ticks.
"""

from __future__ import annotations

import json
import ssl
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = DATA / "quotes.json"
UA = "Mozilla/5.0 (compatible; FinanceHQ/1.0; +https://shubhamshrimankar7-alt.github.io/finance/)"
CTX = ssl.create_default_context()
IST = timezone(timedelta(hours=5, minutes=30))

SERIES = [
    {"id": "nifty", "label": "Nifty 50", "yahoo": "^NSEI", "unit": "index points"},
    {"id": "vix", "label": "India VIX", "yahoo": "^INDIAVIX", "unit": "index points"},
    {"id": "brent", "label": "Brent crude", "yahoo": "BZ=F", "unit": "USD/bbl"},
    {"id": "gold", "label": "Gold", "yahoo": "GC=F", "unit": "USD/troy oz"},
    {"id": "usdinr", "label": "USD/INR", "yahoo": "INR=X", "unit": "INR per USD"},
]


def format_ist(ts: int | None) -> str:
    if not ts:
        return "N/A"
    return datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(IST).strftime("%d %b %Y, %H:%M IST")


def fetch_chart(symbol: str) -> dict:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?interval=1d&range=5d"
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=25, context=CTX) as resp:
        payload = json.loads(resp.read().decode())
    result = ((payload.get("chart") or {}).get("result") or [None])[0]
    if not result:
        raise RuntimeError(f"no chart for {symbol}")
    meta = result.get("meta") or {}
    price = meta.get("regularMarketPrice")
    prev = meta.get("chartPreviousClose") or meta.get("previousClose")
    change = meta.get("regularMarketChangePercent")
    if change is None and price is not None and prev:
        change = (price - prev) / prev * 100
    return {
        "price": price,
        "changePct": change,
        "asOf": format_ist(meta.get("regularMarketTime")),
        "source": "Yahoo Finance",
        "delayed": True,
    }


def main() -> int:
    previous = {}
    if OUT.exists():
        try:
            previous = json.loads(OUT.read_text())
        except Exception:
            previous = {}
    quotes = []
    notes = []
    old = {q.get("id"): q for q in previous.get("quotes") or []}
    for item in SERIES:
        try:
            chart = fetch_chart(item["yahoo"])
            if chart["price"] is None:
                raise RuntimeError("price missing")
            quotes.append({**item, **chart, "note": "Delayed end-of-day or delayed vendor print, not a live tick."})
        except Exception as exc:  # noqa: BLE001
            if item["id"] in old and old[item["id"]].get("price") is not None:
                kept = dict(old[item["id"]])
                kept["stale"] = True
                quotes.append(kept)
                notes.append(f"{item['label']} kept previous: {exc}")
            else:
                quotes.append({**item, "price": None, "changePct": None, "asOf": "N/A", "source": "N/A", "delayed": True, "note": str(exc)})
                notes.append(f"{item['label']} N/A: {exc}")
    payload = {
        "updatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "note": "Delayed end-of-day or delayed vendor prints, not live ticks. A failed fetch keeps the last good print.",
        "quotes": quotes,
        "notes": notes,
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n")
    print(json.dumps({"quotes": len(quotes), "notes": notes}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
