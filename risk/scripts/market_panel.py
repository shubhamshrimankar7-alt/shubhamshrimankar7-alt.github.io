#!/usr/bin/env python3
"""Refresh the India market panel and calculator basis for /risk/.

Every value carries a source and an as-of IST time. Failed fetches keep the
previous file. Prints are delayed, not live ticks.
"""

from __future__ import annotations

import csv
import json
import math
import re
import ssl
import statistics
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PANEL = DATA / "market-panel.json"
HISTORY = DATA / "market-history.json"
CALC = DATA / "calculator.json"
SHOCK_CSV = ROOT.parent / "shock-study" / "data" / "event-results.csv"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
CTX = ssl.create_default_context()
IST = timezone(timedelta(hours=5, minutes=30))


def now_utc() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def format_ist(value: datetime | str | None) -> str:
    if not value:
        return "N/A"
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return value
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(IST).strftime("%d %b %Y, %H:%M IST")


def read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text())
    except Exception:
        return default


def write_json(path: Path, payload: Any) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    tmp.replace(path)


def fetch(url: str, timeout: int = 25, headers: dict[str, str] | None = None) -> bytes:
    hdrs = {"User-Agent": UA, "Accept": "*/*"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout, context=CTX) as resp:
        return resp.read()


def yahoo_chart(symbol: str, range_: str = "1y") -> dict[str, Any]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?interval=1d&range={range_}"
    payload = json.loads(fetch(url).decode())
    result = ((payload.get("chart") or {}).get("result") or [None])[0]
    if not result:
        raise RuntimeError(f"no chart for {symbol}")
    meta = result.get("meta") or {}
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    stamps = result.get("timestamp") or []
    closes = quote.get("close") or []
    points = []
    for ts, close in zip(stamps, closes):
        if close is None:
            continue
        points.append({"day": datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d"), "close": float(close)})
    price = meta.get("regularMarketPrice")
    prev = meta.get("chartPreviousClose") or meta.get("previousClose")
    change = meta.get("regularMarketChangePercent")
    if change is None and price is not None and prev:
        change = (price - prev) / prev * 100
    as_of = datetime.fromtimestamp(meta["regularMarketTime"], tz=timezone.utc).isoformat() if meta.get("regularMarketTime") else None
    return {"price": None if price is None else float(price), "changePct": None if change is None else float(change), "asOf": as_of, "points": points, "source": "Yahoo Finance"}


def parse_ibja(html: str) -> dict[str, Any]:
    text = re.sub(r"<[^>]+>", " ", html)
    text = re.sub(r"\s+", " ", text)
    matches = list(re.finditer(r"(\d{2}/\d{2}/\d{4})\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)", text))
    if len(matches) < 1:
        raise RuntimeError("IBJA rate rows not found")
    # Page publishes an AM block then a PM block. Use the last block that has the newest date.
    rows = []
    for match in matches:
        day = datetime.strptime(match.group(1), "%d/%m/%Y").strftime("%Y-%m-%d")
        rows.append(
            {
                "day": day,
                "gold999": float(match.group(2)),
                "gold995": float(match.group(3)),
                "gold916": float(match.group(4)),
                "silver999": float(match.group(7)),
            }
        )
    newest = max(row["day"] for row in rows)
    latest_rows = [row for row in rows if row["day"] == newest]
    chosen = latest_rows[-1]
    session = "PM" if len(latest_rows) > 1 or rows.index(chosen) >= len(rows) / 2 else "AM"
    history = []
    seen = set()
    for row in rows:
        if row["day"] in seen:
            # keep the later print for that date
            history = [item for item in history if item["day"] != row["day"]]
        seen.add(row["day"])
        history.append(row)
    history.sort(key=lambda row: row["day"])
    return {"latest": chosen, "session": session, "history": history, "asOf": newest}


def nse_fii() -> list[dict[str, Any]]:
    home = urllib.request.Request("https://www.nseindia.in/", headers={"User-Agent": UA, "Accept": "text/html"})
    with urllib.request.urlopen(home, timeout=20, context=CTX) as resp:
        cookie = "; ".join(c.split(";")[0] for c in (resp.headers.get_all("Set-Cookie") or []))
    raw = fetch(
        "https://www.nseindia.in/api/fiidiiTradeReact",
        headers={"User-Agent": UA, "Accept": "application/json", "Referer": "https://www.nseindia.in/", "Cookie": cookie},
    )
    rows = json.loads(raw.decode())
    if not isinstance(rows, list) or not rows:
        raise RuntimeError("NSE FII/DII payload empty")
    return rows


def quote_card(label: str, unit: str, chart: dict[str, Any] | None, note: str) -> dict[str, Any]:
    if not chart or chart.get("price") is None:
        return {"label": label, "unit": unit, "price": None, "changePct": None, "source": "N/A", "asOfIst": "N/A", "note": note, "delayed": True}
    return {
        "label": label,
        "unit": unit,
        "price": chart["price"],
        "changePct": chart.get("changePct"),
        "source": chart.get("source") or "Yahoo Finance",
        "asOf": chart.get("asOf"),
        "asOfIst": format_ist(chart.get("asOf")),
        "note": note,
        "delayed": True,
    }


def pct_returns(points: list[dict[str, Any]]) -> dict[str, float]:
    out = {}
    for prev, cur in zip(points, points[1:]):
        if prev["close"]:
            out[cur["day"]] = cur["close"] / prev["close"] - 1
    return out


def beta(y: dict[str, float], x: dict[str, float]) -> float | None:
    days = sorted(set(y) & set(x))
    if len(days) < 40:
        return None
    xs = [x[d] for d in days]
    ys = [y[d] for d in days]
    mx = sum(xs) / len(xs)
    my = sum(ys) / len(ys)
    var = sum((v - mx) ** 2 for v in xs)
    if var == 0:
        return None
    cov = sum((a - mx) * (b - my) for a, b in zip(xs, ys))
    return cov / var


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    idx = (len(ordered) - 1) * p
    lo = math.floor(idx)
    hi = math.ceil(idx)
    if lo == hi:
        return ordered[lo]
    return ordered[lo] * (hi - idx) + ordered[hi] * (idx - lo)


def shock_basis() -> dict[str, Any]:
    if not SHOCK_CSV.exists():
        return {"ok": False, "note": "Shock Study CSV is not in this repository yet."}
    rows = list(csv.DictReader(SHOCK_CSV.open()))
    themes: dict[str, Any] = {}
    wanted = {
        "Nifty 50": "nifty",
        "Bank Nifty": "banknifty",
        "Brent crude": "brent",
        "USD/INR": "usdinr",
        "Gold in INR": "goldinr",
        "IOC": "omc",
        "BPCL": "omc",
        "HPCL": "omc",
        "ONGC": "upstream",
        "HAL": "defence",
        "BEL": "defence",
        "India VIX": "vix",
    }
    grouped: dict[str, dict[str, list[float]]] = {}
    for row in rows:
        key = wanted.get(row.get("asset") or "")
        if not key or not row.get("event_day_return"):
            continue
        try:
            value = float(row["event_day_return"]) * 100
        except ValueError:
            continue
        grouped.setdefault(row["theme"], {}).setdefault(key, []).append(value)
    for theme, assets in grouped.items():
        themes[theme] = {}
        for key, values in assets.items():
            themes[theme][key] = {
                "n": len(values),
                "bear": None if not values else round(percentile(values, 0.25), 2),
                "base": None if not values else round(statistics.median(values), 2),
                "bull": None if not values else round(percentile(values, 0.75), 2),
            }
    return {
        "ok": True,
        "source": "India Geopolitical Shock Study event-results.csv",
        "events": 25,
        "note": "Ranges are the 25th percentile, median and 75th percentile of event-day returns in the Shock Study. Small samples, especially China, Russia and US trade.",
        "themes": themes,
    }


def build_calculator(charts: dict[str, dict[str, Any]]) -> dict[str, Any]:
    nifty = pct_returns((charts.get("^NSEI") or {}).get("points") or [])
    brent = pct_returns((charts.get("BZ=F") or {}).get("points") or [])
    fx = pct_returns((charts.get("INR=X") or {}).get("points") or [])
    series = {
        "nifty": nifty,
        "it": pct_returns((charts.get("^CNXIT") or {}).get("points") or []),
        "metals": pct_returns((charts.get("^CNXMETAL") or {}).get("points") or []),
        "aviation": pct_returns((charts.get("INDIGO.NS") or {}).get("points") or []),
        "paints": pct_returns((charts.get("ASIANPAINT.NS") or {}).get("points") or []),
        "omc": pct_returns((charts.get("IOC.NS") or {}).get("points") or []),
        "defence": pct_returns((charts.get("HAL.NS") or {}).get("points") or []),
        "upstream": pct_returns((charts.get("ONGC.NS") or {}).get("points") or []),
        "gold": pct_returns((charts.get("GC=F") or {}).get("points") or []),
        "silver": pct_returns((charts.get("SI=F") or {}).get("points") or []),
    }
    regressions = {}
    for name, rets in series.items():
        regressions[name] = {
            "brentBeta": None if beta(rets, brent) is None else round(beta(rets, brent), 3),
            "fxBeta": None if beta(rets, fx) is None else round(beta(rets, fx), 3),
            "niftyBeta": None if name == "nifty" or beta(rets, nifty) is None else round(beta(rets, nifty), 3),
            "sampleDays": len(set(rets) & set(brent)),
        }
    return {
        "generatedAt": now_utc().isoformat(),
        "method": "Event-type ranges come from Shock Study event-day returns. Extra oil and USD/INR sliders use simple daily-return betas from about one year of Yahoo Finance closes. FII outflow uses a labelled rule of thumb only when FII history is too short for a regression: each Rs 1,000 crore of FII net selling is shown as a 0.10 to 0.30 percent Nifty range, not a fitted coefficient.",
        "disclaimer": "Educational estimate, not investment advice.",
        "shock": shock_basis(),
        "regressions": regressions,
        "fiiRule": {"perThousandCroreBear": -0.30, "perThousandCroreBase": -0.18, "perThousandCroreBull": -0.10, "basis": "Rule of thumb, not a regression. Stored FII history is still short."},
    }


def append_history(history: dict[str, Any], key: str, day: str, value: float | None) -> None:
    if value is None or not day:
        return
    rows = history.setdefault(key, [])
    rows = [row for row in rows if row.get("day") != day]
    rows.append({"day": day, "value": value})
    rows.sort(key=lambda row: row["day"])
    history[key] = rows[-400:]


def fii_totals(history_rows: list[dict[str, Any]], category: str) -> dict[str, Any]:
    if not history_rows:
        return {"mtd": None, "ytd": None, "from": None, "note": "No stored FII/DII history yet."}
    latest = history_rows[-1]["day"]
    month = latest[:7]
    year = latest[:4]
    def total(prefix: str) -> float:
        return round(sum(row[category] for row in history_rows if row["day"].startswith(prefix) and row.get(category) is not None), 2)
    return {
        "mtd": total(month),
        "ytd": total(year),
        "from": history_rows[0]["day"],
        "note": f"Totals use stored NSE cash-market prints from {history_rows[0]['day']} onward. Earlier days are not filled in.",
    }


def main() -> int:
    DATA.mkdir(parents=True, exist_ok=True)
    previous = read_json(PANEL, {})
    history = read_json(HISTORY, {})
    notes = []
    charts: dict[str, dict[str, Any]] = {}
    symbols = {
        "nifty": "^NSEI",
        "banknifty": "^NSEBANK",
        "vix": "^INDIAVIX",
        "usdinr": "INR=X",
        "brent": "BZ=F",
        "wti": "CL=F",
        "goldusd": "GC=F",
        "silverusd": "SI=F",
        "it": "^CNXIT",
        "metals": "^CNXMETAL",
        "indigo": "INDIGO.NS",
        "asianpaint": "ASIANPAINT.NS",
        "ioc": "IOC.NS",
        "hal": "HAL.NS",
        "ongc": "ONGC.NS",
    }
    for key, symbol in symbols.items():
        try:
            charts[symbol] = yahoo_chart(symbol, "1y")
        except Exception as exc:  # noqa: BLE001
            notes.append(f"{key} chart failed: {exc}")

    panel: dict[str, Any] = {"delayedNote": "Delayed end-of-day or delayed vendor prints, not live ticks."}
    panel["nifty"] = quote_card("Nifty 50", "index points", charts.get("^NSEI"), "Yahoo Finance delayed index print.")
    panel["banknifty"] = quote_card("Bank Nifty", "index points", charts.get("^NSEBANK"), "Yahoo Finance delayed index print.")
    panel["vix"] = quote_card("India VIX", "index points", charts.get("^INDIAVIX"), "Yahoo Finance delayed index print.")
    panel["usdinr"] = quote_card("USD/INR", "INR per USD", charts.get("INR=X"), "Yahoo Finance delayed spot. This is not the RBI/FBIL reference rate.")
    panel["brent"] = quote_card("Brent", "USD per barrel", charts.get("BZ=F"), "Yahoo Finance continuous Brent futures, delayed.")
    panel["wti"] = quote_card("WTI", "USD per barrel", charts.get("CL=F"), "Yahoo Finance continuous WTI futures, delayed.")
    brent = (charts.get("BZ=F") or {}).get("price")
    fx = (charts.get("INR=X") or {}).get("price")
    if brent is not None and fx is not None:
        panel["brentInr"] = {
            "label": "Brent in INR",
            "unit": "INR per barrel",
            "price": round(brent * fx, 2),
            "changePct": None,
            "source": "Yahoo Finance Brent × Yahoo Finance USD/INR",
            "asOfIst": format_ist((charts.get("BZ=F") or {}).get("asOf")),
            "note": "Converted from delayed Brent futures and delayed USD/INR. Not an MCX print.",
            "delayed": True,
        }
    else:
        panel["brentInr"] = previous.get("brentInr") or {"label": "Brent in INR", "price": None, "source": "N/A", "asOfIst": "N/A", "note": "Conversion unavailable.", "delayed": True}

    try:
        ibja = parse_ibja(fetch("https://ibjarates.com/", timeout=25).decode("utf-8", errors="replace"))
        latest = ibja["latest"]
        as_of = ibja["asOf"]
        session = ibja["session"]
        panel["gold24k"] = {"label": "Gold 24K / 999", "unit": "INR per 10g", "price": latest["gold999"], "source": f"IBJA {session} rate", "asOfIst": as_of, "note": "IBJA benchmark, without 3% GST and making charges.", "delayed": True}
        panel["gold22k"] = {"label": "Gold 22K / 916", "unit": "INR per 10g", "price": latest["gold916"], "source": f"IBJA {session} rate", "asOfIst": as_of, "note": "IBJA benchmark, without 3% GST and making charges.", "delayed": True}
        panel["silver"] = {"label": "Silver 999", "unit": "INR per kg", "price": latest["silver999"], "source": f"IBJA {session} rate", "asOfIst": as_of, "note": "IBJA benchmark, without 3% GST and making charges.", "delayed": True}
        history["gold24k"] = [{"day": row["day"], "value": row["gold999"]} for row in ibja["history"]]
        history["gold22k"] = [{"day": row["day"], "value": row["gold916"]} for row in ibja["history"]]
        history["silver"] = [{"day": row["day"], "value": row["silver999"]} for row in ibja["history"]]
        notes.append(f"IBJA {session} rates for {as_of}")
    except Exception as exc:  # noqa: BLE001
        notes.append(f"IBJA unavailable: {exc}")
        gold = (charts.get("GC=F") or {}).get("price")
        silver = (charts.get("SI=F") or {}).get("price")
        if gold and fx:
            # 1 troy ounce = 31.1034768 g
            est24 = gold * fx / 31.1034768 * 10
            panel["gold24k"] = {"label": "Gold 24K estimate", "unit": "INR per 10g", "price": round(est24, 2), "source": "Estimate: Yahoo gold futures × USD/INR", "asOfIst": format_ist((charts.get("GC=F") or {}).get("asOf")), "note": "IBJA could not be fetched. This estimate excludes import duty, GST and making charges.", "delayed": True, "estimate": True}
            panel["gold22k"] = {"label": "Gold 22K estimate", "unit": "INR per 10g", "price": round(est24 * 0.916, 2), "source": "Estimate: 91.6% of the 24K spot conversion", "asOfIst": format_ist((charts.get("GC=F") or {}).get("asOf")), "note": "Excludes duty, GST and making charges.", "delayed": True, "estimate": True}
        else:
            panel["gold24k"] = previous.get("gold24k")
            panel["gold22k"] = previous.get("gold22k")
        if silver and fx:
            panel["silver"] = {"label": "Silver estimate", "unit": "INR per kg", "price": round(silver * fx / 31.1034768 * 1000, 2), "source": "Estimate: Yahoo silver futures × USD/INR", "asOfIst": format_ist((charts.get("SI=F") or {}).get("asOf")), "note": "IBJA could not be fetched. This estimate excludes duty, GST and making charges.", "delayed": True, "estimate": True}
        else:
            panel["silver"] = previous.get("silver")

    fii_rows = history.get("fiiDaily") or []
    try:
        raw_rows = nse_fii()
        day = None
        parsed = {"day": None, "fiiBuy": None, "fiiSell": None, "fiiNet": None, "diiBuy": None, "diiSell": None, "diiNet": None}
        for row in raw_rows:
            day = datetime.strptime(row["date"], "%d-%b-%Y").strftime("%Y-%m-%d")
            cat = row.get("category") or ""
            buy = float(str(row.get("buyValue")).replace(",", ""))
            sell = float(str(row.get("sellValue")).replace(",", ""))
            net = float(str(row.get("netValue")).replace(",", ""))
            if "FII" in cat:
                parsed.update({"fiiBuy": buy, "fiiSell": sell, "fiiNet": net})
            elif cat == "DII":
                parsed.update({"diiBuy": buy, "diiSell": sell, "diiNet": net})
        parsed["day"] = day
        fii_rows = [row for row in fii_rows if row.get("day") != day]
        fii_rows.append(parsed)
        fii_rows.sort(key=lambda row: row["day"])
        history["fiiDaily"] = fii_rows[-400:]
        panel["fii"] = {
            "ok": True,
            "source": "NSE India FII/DII cash-market report",
            "asOfIst": day,
            "unit": "INR crore",
            "latest": parsed,
            "fii": fii_totals(fii_rows, "fiiNet"),
            "dii": fii_totals(fii_rows, "diiNet"),
            "note": "Daily cash-market gross buy, gross sell and net. History grows as each successful run stores that day's NSE print.",
        }
        notes.append(f"NSE FII/DII {day}")
    except Exception as exc:  # noqa: BLE001
        notes.append(f"NSE FII/DII unavailable: {exc}")
        if previous.get("fii", {}).get("ok"):
            kept = dict(previous["fii"])
            kept["stale"] = True
            kept["note"] = "Latest NSE fetch failed. Showing the last stored print, with its original as-of date."
            panel["fii"] = kept
        else:
            panel["fii"] = {"ok": False, "source": "NSE India", "note": "FII/DII data could not be fetched from NSE on this run, and no earlier print is stored. No number is shown.", "latest": None}

    panel["gsec10y"] = {
        "label": "India 10Y G-sec yield",
        "price": None,
        "source": "N/A",
        "asOfIst": "N/A",
        "note": "No free keyless daily 10Y yield print was reachable from this updater. FRED and Investing.com did not return a usable series. The field stays N/A.",
        "delayed": True,
    }

    for key, symbol in (("nifty", "^NSEI"), ("banknifty", "^NSEBANK"), ("vix", "^INDIAVIX"), ("usdinr", "INR=X"), ("brent", "BZ=F"), ("wti", "CL=F")):
        chart = charts.get(symbol) or {}
        if chart.get("points"):
            history[key] = [{"day": p["day"], "value": p["close"]} for p in chart["points"][-260:]]

    updated = now_utc()
    panel["updatedAt"] = updated.isoformat()
    panel["updatedAtIst"] = format_ist(updated)
    panel["notes"] = notes
    if not panel.get("nifty", {}).get("price") and previous:
        notes.append("Panel kept previous market file because Nifty was missing")
        panel = previous
        panel["notes"] = notes
    write_json(PANEL, panel)
    write_json(HISTORY, history)
    write_json(CALC, build_calculator(charts))
    print("market panel", panel.get("updatedAtIst"), "fii", (panel.get("fii") or {}).get("ok"), "gold", (panel.get("gold24k") or {}).get("price"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
