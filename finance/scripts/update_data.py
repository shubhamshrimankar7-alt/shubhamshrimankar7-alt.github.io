#!/usr/bin/env python3
"""Refresh permitted public data for Finance HQ. Keeps the last good file if a fetch fails."""

from __future__ import annotations

import json
import ssl
import time
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
UA = "FinanceHQ/1.0 (personal research; +https://github.com/shubhamshrimankar7-alt/shubhamshrimankar7-alt.github.io)"
SEED = json.loads((DATA / "mf-seed.json").read_text())
CTX = ssl.create_default_context()


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def fetch(url: str, timeout: int = 45, retries: int = 3) -> bytes:
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as resp:
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(2 ** i)
    raise RuntimeError(f"fetch failed for {url}: {last}")


def read_json(path: Path, default):
    if path.exists():
        return json.loads(path.read_text())
    return default


def write_json(path: Path, payload) -> None:
    path.write_text(json.dumps(payload, indent=2) + "\n")


def parse_amfi(text: str) -> dict:
    rows = {}
    for line in text.splitlines():
        parts = [p.strip() for p in line.split(";")]
        if len(parts) < 6 or not parts[0].isdigit():
            continue
        code = parts[0]
        if len(parts) >= 8:
            name, nav, date = parts[3], parts[6], parts[7]
            plan = parts[4]
            option = parts[5]
            label = " ".join(x for x in (name, plan, option) if x and x != "-")
        else:
            label, nav, date = parts[3], parts[4], parts[5]
        try:
            nav_f = float(nav)
        except ValueError:
            continue
        if nav_f <= 0:
            continue
        rows[code] = {"code": code, "name": label, "nav": nav_f, "date": date}
    return rows


def parse_mfapi_history(payload: dict) -> list:
    points = []
    for row in payload.get("data") or []:
        try:
            d, m, y = row["date"].split("-")
            iso = f"{y}-{m}-{d}"
            nav = float(row["nav"])
        except Exception:
            continue
        if nav > 0:
            points.append([iso, round(nav, 4)])
    points.sort(key=lambda x: x[0])
    # Keep daily bars for the latest 2 years and weekly bars before that.
    if not points:
        return []
    cutoff = points[-1][0]
    y, m, d = map(int, cutoff.split("-"))
    cut = f"{y - 2:04d}-{m:02d}-{d:02d}"
    kept = []
    last_week = None
    for iso, nav in points:
        if iso >= cut:
            kept.append([iso, nav])
            continue
        week = iso[:8]  # year-month plus a coarse week bucket via day//7
        day = int(iso[-2:])
        key = f"{iso[:8]}{day // 7}"
        if key != last_week:
            kept.append([iso, nav])
            last_week = key
    return kept


def col_letter_index(cell_ref: str) -> int:
    letters = "".join(ch for ch in cell_ref if ch.isalpha())
    n = 0
    for ch in letters:
        n = n * 26 + (ord(ch.upper()) - 64)
    return n - 1


def parse_world_bank(blob: bytes) -> dict:
    z = zipfile.ZipFile(BytesIO(blob))
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    ss = []
    root = ET.fromstring(z.read("xl/sharedStrings.xml"))
    for si in root.findall("m:si", ns):
        ss.append("".join((t.text or "") for t in si.findall(".//m:t", ns)))
    sheet = ET.fromstring(z.read("xl/worksheets/sheet2.xml"))
    rows = sheet.findall("m:sheetData/m:row", ns)

    def values(row):
        out = {}
        for c in row.findall("m:c", ns):
            ref = c.attrib.get("r", "")
            v = c.find("m:v", ns)
            if v is None:
                continue
            val = ss[int(v.text)] if c.attrib.get("t") == "s" else v.text
            out[col_letter_index(ref)] = val
        return out

    header = None
    series = {"brent": [], "gas": [], "gold": []}
    updated = ""
    wanted = {
        "Crude oil, Brent": "brent",
        "Natural gas, US": "gas",
        "Gold": "gold",
    }
    for row in rows:
        vals = values(row)
        joined = " ".join(str(v) for v in vals.values())
        if joined.startswith("Updated on"):
            updated = joined
        if vals.get(2) == "Crude oil, Brent" or "Crude oil, Brent" in vals.values():
            header = vals
            continue
        date = str(vals.get(0, ""))
        if header and len(date) == 7 and date[4] == "M":
            iso = f"{date[:4]}-{date[5:]}-01"
            name_to_idx = {str(name): idx for idx, name in header.items()}
            for label, key in wanted.items():
                idx = name_to_idx.get(label)
                if idx is None:
                    continue
                raw = vals.get(idx)
                try:
                    num = float(raw)
                except (TypeError, ValueError):
                    continue
                series[key].append([iso, round(num, 4)])
    return {"updated": updated, "series": series}


def sma(values, period):
    if len(values) < period:
        return None
    return sum(values[-period:]) / period


def pct_change(series, lookback):
    if len(series) <= lookback:
        return None
    a = series[-1 - lookback][1]
    b = series[-1][1]
    if not a:
        return None
    return b / a - 1


def build_mood(nav_hist: dict, macro: dict) -> dict:
    components = []
    score = 0
    nifty = (nav_hist.get("120716") or {}).get("points") or []
    closes = [p[1] for p in nifty]
    if len(closes) >= 200:
        ma50 = sma(closes, 50)
        ma200 = sma(closes, 200)
        price = closes[-1]
        if price > ma50 > ma200:
            score += 2
            components.append({"name": "Nifty 50 fund trend", "value": "Price above 50-day and 50-day above 200-day", "tilt": "Risk-On"})
        elif price < ma50 < ma200:
            score -= 2
            components.append({"name": "Nifty 50 fund trend", "value": "Price below 50-day and 50-day below 200-day", "tilt": "Risk-Off"})
        else:
            components.append({"name": "Nifty 50 fund trend", "value": "Averages are mixed", "tilt": "Neutral"})
    else:
        components.append({"name": "Nifty 50 fund trend", "value": "Not enough NAV history", "tilt": "Neutral"})

    # Breadth proxy: share of tracked funds whose latest NAV is above the prior point.
    up = down = 0
    for fund in nav_hist.values():
        pts = fund.get("points") or []
        if len(pts) >= 2:
            if pts[-1][1] > pts[-2][1]:
                up += 1
            elif pts[-1][1] < pts[-2][1]:
                down += 1
    if up + down:
        if up > down:
            score += 1
            tilt = "Risk-On"
        elif down > up:
            score -= 1
            tilt = "Risk-Off"
        else:
            tilt = "Neutral"
        components.append({"name": "Tracked-fund breadth", "value": f"{up} up, {down} down", "tilt": tilt})

    brent = ((macro.get("brent") or {}).get("points")) or []
    brent_chg = pct_change(brent, 3)
    if brent_chg is not None:
        if brent_chg > 0.08:
            score -= 1
            tilt = "Risk-Off"
        elif brent_chg < -0.08:
            score += 1
            tilt = "Risk-On"
        else:
            tilt = "Neutral"
        components.append({"name": "Brent crude, 3-month change", "value": f"{brent_chg * 100:.1f}%", "tilt": tilt})

    fx = ((macro.get("usdinr") or {}).get("points")) or []
    fx_chg = pct_change(fx, 63)
    if fx_chg is not None:
        if fx_chg > 0.03:
            score -= 1
            tilt = "Risk-Off"
        elif fx_chg < -0.02:
            score += 1
            tilt = "Risk-On"
        else:
            tilt = "Neutral"
        components.append({"name": "USD/INR, about 3-month change", "value": f"{fx_chg * 100:.1f}%", "tilt": tilt})

    components.append({"name": "India VIX", "value": "Delayed print is on the macro page when Yahoo Finance returns it", "tilt": "Neutral"})
    components.append({"name": "FII/DII flows", "value": "Daily cash-market prints are on the risk calculator when NSE returns them", "tilt": "Neutral"})
    components.append({"name": "Nifty, Bank, Realty index levels", "value": "Delayed Nifty 50 is on the macro page. Bank Nifty and Nifty Realty are not stored on this desk. Mood still uses the UTI Nifty 50 Index Fund NAV.", "tilt": "Neutral"})

    if score >= 2:
        label = "Risk-On"
    elif score <= -2:
        label = "Risk-Off"
    else:
        label = "Neutral"
    return {
        "asOf": now_iso(),
        "label": label,
        "score": score,
        "components": components,
        "note": "Mood uses the UTI Nifty 50 Index Fund NAV as a Nifty proxy, tracked-fund breadth, Brent and USD/INR. VIX and FII flows are omitted when no permitted source is available.",
    }


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    status = read_json(DATA / "status.json", {"sources": {}})
    sources = status.setdefault("sources", {})

    # AMFI latest NAVs
    try:
        text = fetch("https://portal.amfiindia.com/spages/NAVAll.txt").decode("utf-8", "replace")
        parsed = parse_amfi(text)
        funds = []
        for item in SEED["funds"]:
            row = parsed.get(item["schemeCode"])
            funds.append({
                **item,
                "nav": None if not row else row["nav"],
                "navDate": None if not row else row["date"],
                "amfiName": None if not row else row["name"],
            })
        write_json(DATA / "navs.json", {"asOf": now_iso(), "source": "AMFI NAVAll.txt", "funds": funds})
        sources["amfi"] = {"ok": True, "asOf": now_iso(), "detail": f"{len(parsed)} schemes parsed"}
    except Exception as exc:  # noqa: BLE001
        sources["amfi"] = {**(sources.get("amfi") or {}), "ok": False, "error": str(exc), "checkedAt": now_iso()}

    # NAV history via mfapi, which republishes AMFI NAVs. Latest AMFI point is appended when newer.
    history = read_json(DATA / "nav-history.json", {"funds": {}})
    funds_hist = history.setdefault("funds", {})
    latest = {f["schemeCode"]: f for f in read_json(DATA / "navs.json", {"funds": []}).get("funds", [])}
    hist_ok = 0
    for item in SEED["funds"]:
        code = item["schemeCode"]
        try:
            payload = json.loads(fetch(f"https://api.mfapi.in/mf/{code}").decode())
            points = parse_mfapi_history(payload)
            nav_row = latest.get(code) or {}
            if nav_row.get("nav") and nav_row.get("navDate"):
                # AMFI dates look like 01-Jan-2027
                try:
                    iso = datetime.strptime(nav_row["navDate"], "%d-%b-%Y").date().isoformat()
                    if not points or points[-1][0] < iso:
                        points.append([iso, nav_row["nav"]])
                    elif points[-1][0] == iso:
                        points[-1][1] = nav_row["nav"]
                except ValueError:
                    pass
            funds_hist[code] = {"name": item["name"], "points": points}
            hist_ok += 1
            time.sleep(0.4)
        except Exception as exc:  # noqa: BLE001
            if code not in funds_hist:
                funds_hist[code] = {"name": item["name"], "points": [], "error": str(exc)}
    history["asOf"] = now_iso()
    history["source"] = "AMFI NAVs, history via mfapi.in which republishes AMFI"
    write_json(DATA / "nav-history.json", history)
    sources["navHistory"] = {"ok": hist_ok == len(SEED["funds"]), "asOf": now_iso(), "detail": f"{hist_ok}/{len(SEED['funds'])} funds"}

    macro = read_json(DATA / "macro.json", {})
    try:
        blob = fetch("https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx", timeout=60)
        wb = parse_world_bank(blob)
        for key, unit in (("brent", "USD/bbl"), ("gas", "USD/mmbtu"), ("gold", "USD/troy oz")):
            pts = wb["series"].get(key) or []
            if pts:
                macro[key] = {
                    "name": {"brent": "Brent crude", "gas": "US natural gas", "gold": "Gold"}[key],
                    "unit": unit,
                    "frequency": "monthly",
                    "source": "World Bank Commodity Price Data (Pink Sheet), CC BY 4.0",
                    "asOf": pts[-1][0],
                    "latest": pts[-1][1],
                    "points": pts[-180:],
                    "workbookNote": wb.get("updated"),
                }
        sources["worldBank"] = {"ok": True, "asOf": now_iso(), "detail": wb.get("updated") or "Pink Sheet parsed"}
    except Exception as exc:  # noqa: BLE001
        sources["worldBank"] = {**(sources.get("worldBank") or {}), "ok": False, "error": str(exc), "checkedAt": now_iso()}

    try:
        fx = json.loads(fetch("https://api.frankfurter.app/2016-01-01..?from=USD&to=INR").decode())
        points = [[day, vals["INR"]] for day, vals in sorted((fx.get("rates") or {}).items())]
        if points:
            macro["usdinr"] = {
                "name": "USD/INR",
                "unit": "INR per USD",
                "frequency": "daily",
                "source": "Frankfurter API, European Central Bank reference rates",
                "asOf": points[-1][0],
                "latest": points[-1][1],
                "points": points[-800:],
            }
        sources["usdinr"] = {"ok": True, "asOf": points[-1][0] if points else now_iso(), "detail": "Frankfurter / ECB"}
    except Exception as exc:  # noqa: BLE001
        sources["usdinr"] = {**(sources.get("usdinr") or {}), "ok": False, "error": str(exc), "checkedAt": now_iso()}

    macro["unavailable"] = {
        "india10y": "No permitted free daily source was reachable. FRED and OECD endpoints did not respond from the updater.",
        "nifty": "Delayed Nifty 50 print is stored in quotes.json from Yahoo Finance, with source and as-of IST. The UTI Nifty 50 Index Fund NAV remains the mood proxy.",
        "niftyBank": "Bank Nifty is not stored on this desk.",
        "niftyRealty": "Nifty Realty is not stored on this desk.",
        "indiaVix": "Delayed India VIX print is stored in quotes.json from Yahoo Finance, with source and as-of IST.",
        "fiiDii": "Daily FII/DII cash-market prints are on the risk calculator at /risk/, from NSE when that fetch succeeds.",
        "stockPrices": "NSE, BSE, Yahoo and similar feeds do not allow this public site to store and republish prices. Import a CSV you are allowed to use.",
        "fundamentals": "No permitted free fundamentals file was confirmed. The research page leaves those fields blank.",
    }
    macro["asOf"] = now_iso()
    write_json(DATA / "macro.json", macro)

    mood = build_mood(funds_hist, macro)
    write_json(DATA / "mood.json", mood)
    sources["mood"] = {"ok": True, "asOf": mood["asOf"], "detail": mood["label"]}

    status["asOf"] = now_iso()
    status["sources"] = sources
    write_json(DATA / "status.json", status)
    print(json.dumps({"asOf": status["asOf"], "sources": {k: v.get("ok") for k, v in sources.items()}}, indent=2))


if __name__ == "__main__":
    main()
