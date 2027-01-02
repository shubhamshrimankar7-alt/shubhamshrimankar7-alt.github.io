#!/usr/bin/env python3
"""Refresh delayed Indian Stock Quant data for GitHub Pages.

Uses keyless Yahoo Finance chart/quoteSummary feeds and the AMFI NAV file.
A failed fetch keeps the previous JSON. Values are delayed end-of-day or
delayed vendor prints, not live ticks.
"""

from __future__ import annotations

import json
import math
import ssl
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = DATA / "snapshot.json"
STATUS = DATA / "status.json"
PREV_XRAY = DATA / "xray.json"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
CTX = ssl.create_default_context()
IST = timezone(timedelta(hours=5, minutes=30))

NIFTY50 = [
    ("ADANIENT", "Adani Enterprises"), ("ADANIPORTS", "Adani Ports"), ("APOLLOHOSP", "Apollo Hospitals"),
    ("ASIANPAINT", "Asian Paints"), ("AXISBANK", "Axis Bank"), ("BAJAJ-AUTO", "Bajaj Auto"),
    ("BAJFINANCE", "Bajaj Finance"), ("BAJAJFINSV", "Bajaj Finserv"), ("BEL", "Bharat Electronics"),
    ("BHARTIARTL", "Bharti Airtel"), ("BSE", "BSE"), ("CIPLA", "Cipla"), ("COALINDIA", "Coal India"),
    ("DRREDDY", "Dr Reddy's Labs"), ("EICHERMOT", "Eicher Motors"), ("ETERNAL", "Eternal"),
    ("GRASIM", "Grasim"), ("HCLTECH", "HCL Technologies"), ("HDFCBANK", "HDFC Bank"),
    ("HDFCLIFE", "HDFC Life"), ("HINDALCO", "Hindalco"), ("HINDUNILVR", "Hindustan Unilever"),
    ("ICICIBANK", "ICICI Bank"), ("INDIGO", "InterGlobe Aviation"), ("INFY", "Infosys"), ("ITC", "ITC"),
    ("JIOFIN", "Jio Financial"), ("JSWSTEEL", "JSW Steel"), ("KOTAKBANK", "Kotak Mahindra Bank"),
    ("LT", "Larsen & Toubro"), ("M&M", "Mahindra & Mahindra"), ("MARUTI", "Maruti Suzuki"),
    ("MAXHEALTH", "Max Healthcare"), ("NESTLEIND", "Nestle India"), ("NTPC", "NTPC"), ("ONGC", "ONGC"),
    ("POWERGRID", "Power Grid"), ("RELIANCE", "Reliance Industries"), ("SBILIFE", "SBI Life"),
    ("SBIN", "State Bank of India"), ("SHRIRAMFIN", "Shriram Finance"), ("SUNPHARMA", "Sun Pharma"),
    ("TATACONSUM", "Tata Consumer"), ("TATASTEEL", "Tata Steel"), ("TCS", "TCS"),
    ("TECHM", "Tech Mahindra"), ("TITAN", "Titan"), ("TMPV", "Tata Motors PV"), ("TRENT", "Trent"),
    ("ULTRACEMCO", "UltraTech Cement"),
]
NEXT50 = [
    ("ABB", "ABB India"), ("ADANIENSOL", "Adani Energy Solutions"), ("ADANIGREEN", "Adani Green Energy"),
    ("ADANIPOWER", "Adani Power"), ("AMBUJACEM", "Ambuja Cements"), ("DMART", "Avenue Supermarts"),
    ("BAJAJHLDNG", "Bajaj Holdings"), ("BANKBARODA", "Bank of Baroda"), ("BPCL", "BPCL"),
    ("BOSCHLTD", "Bosch"), ("BRITANNIA", "Britannia"), ("CGPOWER", "CG Power"), ("CANBK", "Canara Bank"),
    ("CHOLAFIN", "Cholamandalam Finance"), ("CUMMINSIND", "Cummins India"), ("DLF", "DLF"),
    ("DIVISLAB", "Divi's Labs"), ("GAIL", "GAIL"), ("GODREJCP", "Godrej Consumer"), ("HDFCAMC", "HDFC AMC"),
    ("HAL", "Hindustan Aeronautics"), ("HINDZINC", "Hindustan Zinc"), ("POWERINDIA", "Hitachi Energy India"),
    ("HYUNDAI", "Hyundai Motor India"), ("IOC", "Indian Oil"), ("IRFC", "IRFC"), ("JINDALSTEL", "Jindal Steel"),
    ("LTM", "LTM"), ("MAZDOCK", "Mazagon Dock"), ("MUTHOOTFIN", "Muthoot Finance"), ("PIDILITIND", "Pidilite"),
    ("POLYCAB", "Polycab"), ("PFC", "Power Finance Corp"), ("PNB", "Punjab National Bank"),
    ("MOTHERSON", "Samvardhana Motherson"), ("ENRIN", "Siemens Energy India"), ("SIEMENS", "Siemens"),
    ("SOLARINDS", "Solar Industries"), ("TVSMOTOR", "TVS Motor"), ("TATACAP", "Tata Capital"),
    ("TMCV", "Tata Motors"), ("TATAPOWER", "Tata Power"), ("TORNTPHARM", "Torrent Pharma"),
    ("UNIONBANK", "Union Bank"), ("VBL", "Varun Beverages"), ("VAML", "Vedanta Aluminium"),
    ("VEDL", "Vedanta"), ("IDEA", "Vodafone Idea"), ("WIPRO", "Wipro"), ("ZYDUSLIFE", "Zydus Lifesciences"),
]
INDICES = [
    {"id": "nifty50", "name": "Nifty 50", "exchange": "NSE", "yahoo": "^NSEI"},
    {"id": "sensex", "name": "Sensex", "exchange": "BSE", "yahoo": "^BSESN"},
    {"id": "next50", "name": "Nifty Next 50", "exchange": "NSE", "yahoo": "^NSMIDCP"},
    {"id": "banknifty", "name": "Bank Nifty", "exchange": "NSE", "yahoo": "^NSEBANK"},
    {"id": "vix", "name": "India VIX", "exchange": "NSE", "yahoo": "^INDIAVIX"},
]
FINANCIAL = {"AXISBANK", "BAJFINANCE", "BAJAJFINSV", "HDFCBANK", "HDFCLIFE", "ICICIBANK", "JIOFIN", "KOTAKBANK", "SBILIFE", "SBIN", "SHRIRAMFIN", "BANKBARODA", "CANBK", "CHOLAFIN", "HDFCAMC", "IRFC", "MUTHOOTFIN", "PFC", "PNB", "TATACAP", "UNIONBANK", "BSE"}

METRICS = [
    ("revenue_growth", "Growth", "Sales / Revenue Growth"),
    ("pat_growth", "Growth", "Net Profit / PAT Growth"),
    ("eps_growth", "Growth", "EPS Growth"),
    ("opm", "Growth", "Operating Profit Margin"),
    ("roce", "Quality", "ROCE"),
    ("roe", "Quality", "ROE"),
    ("cfo_pat", "Quality", "CFO / PAT"),
    ("fcf", "Quality", "Free Cash Flow"),
    ("debt_equity", "Safety", "Debt-to-Equity"),
    ("interest_coverage", "Safety", "Interest Coverage"),
    ("current_ratio", "Safety", "Current Ratio"),
    ("promoter_holding", "Safety", "Promoter Holding %"),
    ("promoter_pledge", "Safety", "Promoter Pledge %"),
    ("fii_dii_trend", "Safety", "FII + DII Holding Trend"),
    ("pe", "Valuation", "P/E Ratio"),
    ("peg", "Valuation", "PEG Ratio"),
    ("pb", "Valuation", "P/B Ratio"),
    ("ev_ebitda", "Valuation", "EV / EBITDA"),
    ("dma_trend", "Technicals", "Price vs 50-DMA & 200-DMA"),
    ("rsi", "Technicals", "RSI (14-Day)"),
    ("rel_strength", "Technicals", "Relative Strength vs Nifty 50"),
    ("volume_delivery", "Technicals", "Volume vs 20D Avg"),
    ("dist_52w_high", "Technicals", "Distance from 52-Week High"),
    ("liquidity", "Technicals", "Avg Daily Traded Value"),
]
PILLAR_W = {"Growth": 25, "Quality": 25, "Safety": 20, "Valuation": 15, "Technicals": 15}
POINTS = {"Strong": 1, "Neutral": 0.5, "Red Flag": 0}


def now_utc() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def format_ist(value: datetime | str | None) -> str:
    if not value:
        return "N/A"
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return "N/A"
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
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(path)


def fetch(url: str, timeout: int = 25, headers: dict[str, str] | None = None, retries: int = 3) -> bytes:
    last = None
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
            time.sleep(min(6, 2 ** i))
    raise RuntimeError(f"{url}: {last}")


def raw_num(value: Any) -> float | None:
    if value is None:
        return None
    if isinstance(value, dict):
        value = value.get("raw", value.get("fmt"))
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(num) else num


def sma(values: list[float], n: int) -> float | None:
    if len(values) < n:
        return None
    return sum(values[-n:]) / n


def rsi14(closes: list[float]) -> float | None:
    if len(closes) < 15:
        return None
    gains = []
    losses = []
    for i in range(-14, 0):
        delta = closes[i] - closes[i - 1]
        gains.append(max(delta, 0))
        losses.append(max(-delta, 0))
    avg_gain = sum(gains) / 14
    avg_loss = sum(losses) / 14
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


def pct_return(closes: list[float], days: int) -> float | None:
    if len(closes) <= days or closes[-1 - days] == 0:
        return None
    return (closes[-1] / closes[-1 - days] - 1) * 100


def yahoo_chart(symbol: str, range_: str = "1y") -> dict[str, Any]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?interval=1d&range={range_}"
    payload = json.loads(fetch(url, timeout=20).decode())
    result = ((payload.get("chart") or {}).get("result") or [None])[0]
    if not result:
        raise RuntimeError(f"no chart for {symbol}")
    meta = result.get("meta") or {}
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    closes = [c for c in (quote.get("close") or []) if c is not None]
    volumes = [v or 0 for v in (quote.get("volume") or [])]
    price = meta.get("regularMarketPrice")
    prev = meta.get("chartPreviousClose") or meta.get("previousClose")
    change_pct = meta.get("regularMarketChangePercent")
    if change_pct is None and price is not None and prev:
        change_pct = (price - prev) / prev * 100
    as_of = None
    if meta.get("regularMarketTime"):
        as_of = datetime.fromtimestamp(meta["regularMarketTime"], tz=timezone.utc).isoformat()
    return {
        "symbol": symbol,
        "name": meta.get("longName") or meta.get("shortName") or symbol,
        "price": price,
        "previousClose": prev,
        "changePct": change_pct,
        "change": None if price is None or prev is None else price - prev,
        "volume": meta.get("regularMarketVolume"),
        "high52": meta.get("fiftyTwoWeekHigh"),
        "low52": meta.get("fiftyTwoWeekLow"),
        "asOf": as_of,
        "closes": closes,
        "volumes": volumes[-len(closes):] if closes else [],
        "source": "Yahoo Finance",
    }


class YahooSession:
    def __init__(self) -> None:
        self.cookie = ""
        self.crumb = ""

    def ensure(self) -> None:
        if self.crumb:
            return
        req = urllib.request.Request("https://fc.yahoo.com", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=20, context=CTX) as resp:
            cookies = resp.headers.get_all("Set-Cookie") or []
        self.cookie = "; ".join(c.split(";")[0] for c in cookies)
        crumb_req = urllib.request.Request(
            "https://query2.finance.yahoo.com/v1/test/getcrumb",
            headers={"User-Agent": UA, "Cookie": self.cookie},
        )
        with urllib.request.urlopen(crumb_req, timeout=20, context=CTX) as resp:
            self.crumb = resp.read().decode().strip()
        if not self.crumb or "<" in self.crumb:
            raise RuntimeError("Yahoo crumb unavailable")

    def json(self, url: str) -> Any:
        self.ensure()
        join = "&" if "?" in url else "?"
        full = f"{url}{join}crumb={urllib.parse.quote(self.crumb)}"
        req = urllib.request.Request(full, headers={"User-Agent": UA, "Cookie": self.cookie, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=25, context=CTX) as resp:
            return json.loads(resp.read().decode())


SESSION = YahooSession()


def quote_summary(yahoo: str) -> dict[str, Any] | None:
    try:
        import yfinance as yf

        info = yf.Ticker(yahoo).info or {}
        if info:
            return {
                "summaryDetail": {
                    "trailingPE": info.get("trailingPE"),
                },
                "defaultKeyStatistics": {
                    "trailingPE": info.get("trailingPE"),
                    "priceToBook": info.get("priceToBook"),
                    "enterpriseToEbitda": info.get("enterpriseToEbitda"),
                    "pegRatio": info.get("pegRatio"),
                    "trailingEps": info.get("trailingEps"),
                },
                "financialData": {
                    "revenueGrowth": info.get("revenueGrowth"),
                    "earningsGrowth": info.get("earningsGrowth"),
                    "operatingMargins": info.get("operatingMargins"),
                    "returnOnEquity": info.get("returnOnEquity"),
                    "debtToEquity": info.get("debtToEquity"),
                    "currentRatio": info.get("currentRatio"),
                    "freeCashflow": info.get("freeCashflow"),
                },
                "majorHoldersBreakdown": {
                    "insidersPercentHeld": info.get("heldPercentInsiders"),
                    "institutionsPercentHeld": info.get("heldPercentInstitutions"),
                },
                "assetProfile": {"sector": info.get("sector")},
            }
    except Exception:
        pass
    modules = "price,summaryDetail,defaultKeyStatistics,financialData,assetProfile,majorHoldersBreakdown"
    url = f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{urllib.parse.quote(yahoo)}?modules={modules}"
    try:
        payload = SESSION.json(url)
        return ((payload.get("quoteSummary") or {}).get("result") or [None])[0]
    except Exception:
        return None


def band(value: float | None, strong, red) -> str:
    if value is None:
        return "N/A"
    if red(value):
        return "Red Flag"
    if strong(value):
        return "Strong"
    return "Neutral"


def score_stock(symbol: str, name: str, chart: dict[str, Any], nifty: dict[str, Any] | None, summary: dict[str, Any] | None) -> dict[str, Any]:
    closes = chart.get("closes") or []
    volumes = chart.get("volumes") or []
    price = chart.get("price")
    financial = symbol in FINANCIAL
    detail = (summary or {}).get("summaryDetail") or {}
    stats = (summary or {}).get("defaultKeyStatistics") or {}
    fin = (summary or {}).get("financialData") or {}
    holders = (summary or {}).get("majorHoldersBreakdown") or {}
    profile = (summary or {}).get("assetProfile") or {}

    sma50 = sma(closes, 50)
    sma200 = sma(closes, 200)
    rsi = rsi14(closes)
    stock_3m = pct_return(closes, 63)
    stock_6m = pct_return(closes, 126)
    nifty_closes = (nifty or {}).get("closes") or []
    nifty_3m = pct_return(nifty_closes, 63)
    nifty_6m = pct_return(nifty_closes, 126)
    rs_3m = None if stock_3m is None or nifty_3m is None else stock_3m - nifty_3m
    rs_6m = None if stock_6m is None or nifty_6m is None else stock_6m - nifty_6m
    vol_avg = sma([float(v) for v in volumes], 20) if volumes else None
    vol_ratio = None if not vol_avg or not chart.get("volume") else chart["volume"] / vol_avg
    high52 = chart.get("high52")
    dist = None if price is None or not high52 else (high52 - price) / high52 * 100
    traded = None
    if closes and volumes:
        window = list(zip(closes[-20:], volumes[-20:]))
        if window:
            traded = sum(c * v for c, v in window) / len(window) / 1e7

    rev_g = raw_num(fin.get("revenueGrowth"))
    earn_g = raw_num(fin.get("earningsGrowth"))
    opm = raw_num(fin.get("operatingMargins"))
    roe = raw_num(fin.get("returnOnEquity"))
    de = raw_num(fin.get("debtToEquity"))
    cr = raw_num(fin.get("currentRatio"))
    pe = raw_num(detail.get("trailingPE")) or raw_num(stats.get("trailingPE"))
    pb = raw_num(stats.get("priceToBook"))
    ev = raw_num(stats.get("enterpriseToEbitda"))
    peg = raw_num(stats.get("pegRatio"))
    fcf = raw_num(fin.get("freeCashflow"))
    insider = raw_num(holders.get("insidersPercentHeld"))
    eps = raw_num(stats.get("trailingEps"))

    rows = []

    def add(metric_id: str, actual: str, status: str, note: str = "") -> None:
        spec = next(m for m in METRICS if m[0] == metric_id)
        rows.append({"id": metric_id, "pillar": spec[1], "metric": spec[2], "actual": actual, "status": status, "note": note})

    if rev_g is None:
        add("revenue_growth", "N/A", "N/A", "Yahoo revenue growth missing")
    else:
        pct = rev_g * 100
        add("revenue_growth", f"YoY {pct:.1f}%", band(pct, lambda x: x > 15, lambda x: x < 8))
    if earn_g is None:
        add("pat_growth", "N/A", "N/A")
    else:
        pct = earn_g * 100
        add("pat_growth", f"YoY {pct:.1f}%", "Red Flag" if pct < 0 else band(pct, lambda x: x > 18, lambda x: x < 10))
    add("eps_growth", "N/A" if eps is None else f"TTM EPS {eps:.2f}", "N/A", "3Y EPS CAGR not in free feed")
    if financial:
        add("opm", "N/A", "N/A", "OPM not meaningful for lenders/insurers")
        add("roce", "N/A", "N/A", "ROCE not meaningful for financial companies")
        add("cfo_pat", "N/A", "N/A", "Lender cash flow is not comparable")
        add("fcf", "N/A", "N/A", "Lender free cash flow is not comparable")
        add("debt_equity", "N/A", "N/A", "D/E not a risk signal for lenders")
        add("interest_coverage", "N/A", "N/A", "Interest is an operating cost for lenders")
        add("current_ratio", "N/A", "N/A", "Current ratio not meaningful for financial companies")
        add("ev_ebitda", "N/A", "N/A", "EV/EBITDA not meaningful for financial companies")
    else:
        if opm is None:
            add("opm", "N/A", "N/A")
        else:
            pct = opm * 100
            add("opm", f"{pct:.1f}% TTM", band(pct, lambda x: x > 15, lambda x: x < 8))
        add("roce", "N/A", "N/A", "ROCE needs statement history; left N/A when the free snapshot does not include it")
        if roe is None:
            add("roe", "N/A", "N/A")
        else:
            pct = roe * 100
            add("roe", f"{pct:.1f}%", band(pct, lambda x: x > 15, lambda x: x < 10), "Yahoo TTM ROE")
        add("cfo_pat", "N/A", "N/A", "3Y CFO/PAT needs statement history")
        if fcf is None:
            add("fcf", "N/A", "N/A")
        else:
            add("fcf", f"₹{fcf/1e7:,.0f} Cr", "Strong" if fcf > 0 else "Red Flag")
        if de is None:
            add("debt_equity", "N/A", "N/A")
        else:
            ratio = de / 100 if de > 5 else de
            add("debt_equity", f"{ratio:.2f}", band(ratio, lambda x: x < 0.5, lambda x: x > 1), "Yahoo debt-to-equity")
        add("interest_coverage", "N/A", "N/A", "Interest coverage needs statement history")
        if cr is None:
            add("current_ratio", "N/A", "N/A")
        else:
            add("current_ratio", f"{cr:.2f}", band(cr, lambda x: x > 1.5, lambda x: x < 1))
        if ev is None:
            add("ev_ebitda", "N/A", "N/A")
        else:
            add("ev_ebitda", f"{ev:.2f}x", band(ev, lambda x: x < 12, lambda x: x > 25))
    if insider is None:
        add("promoter_holding", "N/A", "N/A")
    else:
        pct = insider * 100
        add("promoter_holding", f"{pct:.2f}% Yahoo insider", "Strong" if pct > 50 else "Neutral", "Proxy only; trend not in free feed")
    add("promoter_pledge", "N/A", "N/A", "Not in free feed")
    add("fii_dii_trend", "N/A", "N/A", "Holding trend not in free feed")
    if pe is None:
        add("pe", "N/A" if eps is None or eps > 0 else f"Negative EPS {eps:.2f}", "N/A" if eps is None or eps > 0 else "Red Flag")
    elif pe <= 0:
        add("pe", f"{pe:.1f}", "Red Flag")
    elif pe < 15 or pe <= 25:
        add("pe", f"{pe:.1f}", "Strong")
    elif pe <= 50:
        add("pe", f"{pe:.1f}", "Neutral")
    else:
        add("pe", f"{pe:.1f}", "Red Flag")
    if peg is None:
        add("peg", "N/A", "N/A")
    else:
        add("peg", f"{peg:.2f}", band(peg, lambda x: x < 1.2, lambda x: x > 2.5))
    if pb is None:
        add("pb", "N/A", "N/A")
    elif pb < 2.5:
        add("pb", f"{pb:.2f}", "Strong")
    elif pb <= 5:
        add("pb", f"{pb:.2f}", "Neutral")
    else:
        add("pb", f"{pb:.2f}", "Red Flag")
    if price is None or sma50 is None or sma200 is None:
        add("dma_trend", "N/A", "N/A")
    elif price < sma200:
        add("dma_trend", f"Price {price:.2f} < 200-DMA {sma200:.2f}", "Red Flag")
    elif price > sma50 > sma200:
        add("dma_trend", f"Price {price:.2f} > 50-DMA > 200-DMA", "Strong")
    else:
        add("dma_trend", "Mixed moving-average order", "Neutral")
    if rsi is None:
        add("rsi", "N/A", "N/A")
    elif 50 <= rsi <= 68:
        add("rsi", f"{rsi:.1f}", "Strong")
    elif rsi > 75 or rsi < 35:
        add("rsi", f"{rsi:.1f}", "Red Flag")
    else:
        add("rsi", f"{rsi:.1f}", "Neutral")
    if rs_3m is None and rs_6m is None:
        add("rel_strength", "N/A", "N/A")
    else:
        vals = [v for v in (rs_3m, rs_6m) if v is not None]
        status = "Neutral"
        if len(vals) == 2 and all(v > 2 for v in vals):
            status = "Strong"
        elif len(vals) == 2 and all(v < -2 for v in vals):
            status = "Red Flag"
        add("rel_strength", " · ".join(f"{label} {val:+.1f} pp" for label, val in (("3M", rs_3m), ("6M", rs_6m)) if val is not None), status)
    if vol_ratio is None:
        add("volume_delivery", "N/A", "N/A", "NSE delivery % is not in the free feed")
    else:
        add("volume_delivery", f"{vol_ratio:.2f}× 20D volume", "Strong" if vol_ratio > 1.5 else "Neutral", "Delivery % N/A")
    if dist is None:
        add("dist_52w_high", "N/A", "N/A")
    elif dist <= 15:
        add("dist_52w_high", f"{dist:.1f}% below high", "Strong")
    elif dist <= 25:
        add("dist_52w_high", f"{dist:.1f}% below high", "Neutral")
    elif dist > 40:
        add("dist_52w_high", f"{dist:.1f}% below high", "Red Flag")
    else:
        add("dist_52w_high", f"{dist:.1f}% below high", "Neutral")
    if traded is None:
        add("liquidity", "N/A", "N/A")
    elif traded > 10:
        add("liquidity", f"₹{traded:.1f} Cr/day", "Strong")
    elif traded >= 2:
        add("liquidity", f"₹{traded:.1f} Cr/day", "Neutral")
    else:
        add("liquidity", f"₹{traded:.1f} Cr/day", "Red Flag")

    counts = {p: sum(1 for m in METRICS if m[1] == p) for p in PILLAR_W}
    avail = [r for r in rows if r["status"] != "N/A"]
    total_w = sum(PILLAR_W[r["pillar"]] / counts[r["pillar"]] for r in avail)
    earned = sum((PILLAR_W[r["pillar"]] / counts[r["pillar"]]) * POINTS[r["status"]] for r in avail)
    score = None if total_w == 0 else round(earned / total_w * 100, 1)
    major = [r for r in rows if r["status"] == "Red Flag" and r["id"] in {"debt_equity", "interest_coverage", "promoter_pledge"}]
    if score is None:
        verdict = "Avoid"
        reason = "Score could not be computed"
    elif major:
        verdict = "Avoid"
        reason = "Major safety red flag: " + ", ".join(r["metric"] for r in major)
    elif score < 55:
        verdict = "Avoid"
        reason = f"Score {score} is below 55"
    elif score >= 75 and not any(r["status"] == "Red Flag" and r["pillar"] == "Safety" for r in rows):
        verdict = "Strong Candidate"
        reason = f"Score {score} >= 75 and no safety red flags"
    else:
        verdict = "Watchlist"
        reason = f"Score {score}"
    return {
        "symbol": symbol,
        "name": chart.get("name") or name,
        "sector": profile.get("sector") or ("Financial Services" if financial else "N/A"),
        "price": price,
        "changePct": chart.get("changePct"),
        "asOf": chart.get("asOf"),
        "asOfIst": format_ist(chart.get("asOf")),
        "source": "Yahoo Finance delayed quote",
        "score": score,
        "verdict": verdict,
        "reason": reason,
        "metrics": rows,
        "coverage": f"{len(avail)}/24 metrics scored",
        "disclaimer": "Research only. Not investment advice. Delayed data, not live ticks.",
    }


def parse_amfi(text: str) -> list[dict[str, Any]]:
    rows = []
    category = ""
    amc = ""
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith(("Open Ended", "Close Ended", "Interval")) and ";" not in line:
            category = line
            continue
        if ";" not in line and "scheme code" not in line.lower():
            amc = line
            continue
        cols = line.split(";")
        if len(cols) < 6 or not cols[0].isdigit():
            continue
        if len(cols) >= 8:
            name, nav, date, plan, option = cols[3], cols[6], cols[7], cols[4], cols[5]
        else:
            name, nav, date, plan, option = cols[3], cols[4], cols[5], "", ""
        try:
            nav_f = float(nav)
        except ValueError:
            continue
        rows.append({"code": cols[0], "name": name, "plan": plan, "option": option, "nav": nav_f, "navDate": date, "category": category, "amc": amc})
    return rows


def fund_score(code: str) -> dict[str, Any] | None:
    try:
        payload = json.loads(fetch(f"https://api.mfapi.in/mf/{code}", timeout=20).decode())
    except Exception:
        return None
    points = []
    for row in payload.get("data") or []:
        try:
            d, m, y = row["date"].split("-")
            points.append((f"{y}-{m}-{d}", float(row["nav"])))
        except Exception:
            continue
    points.sort()
    if len(points) < 30:
        return {"code": code, "historyPoints": len(points), "score": None, "note": "History too short to score"}
    navs = [p[1] for p in points]
    ret_1y = None if len(navs) < 252 or navs[-252] == 0 else (navs[-1] / navs[-252] - 1) * 100
    # max drawdown over available history, capped to last 3y-ish
    peak = navs[0]
    max_dd = 0.0
    for nav in navs[-756:]:
        peak = max(peak, nav)
        max_dd = min(max_dd, nav / peak - 1)
    score = 50.0
    if ret_1y is not None:
        score += max(-20, min(25, ret_1y))
    score += max(-20, min(0, max_dd * 100))
    score = max(0, min(100, score))
    return {
        "code": code,
        "name": (payload.get("meta") or {}).get("scheme_name"),
        "historyPoints": len(points),
        "historyAsOf": points[-1][0],
        "return1y": None if ret_1y is None else round(ret_1y, 2),
        "maxDrawdown": round(max_dd * 100, 2),
        "score": round(score, 1),
        "source": "AMFI NAV via mfapi.in",
        "note": "Score uses trailing NAV return and drawdown only. It is a research screen, not advice.",
    }


def main() -> int:
    DATA.mkdir(parents=True, exist_ok=True)
    previous = read_json(OUT, {})
    notes = []
    pulse = []
    charts: dict[str, dict[str, Any]] = {}
    for item in INDICES:
        try:
            chart = yahoo_chart(item["yahoo"], "1y")
            charts[item["yahoo"]] = chart
            pulse.append({
                **item,
                "price": chart["price"],
                "changePct": chart["changePct"],
                "asOf": chart["asOf"],
                "asOfIst": format_ist(chart["asOf"]),
                "source": "Yahoo Finance",
                "delayed": True,
                "note": "Delayed end-of-day or delayed vendor print, not a live tick.",
            })
        except Exception as exc:  # noqa: BLE001
            old = next((c for c in previous.get("pulse") or [] if c.get("id") == item["id"]), None)
            if old:
                pulse.append({**old, "stale": True})
                notes.append(f"{item['name']} kept previous: {exc}")
            else:
                pulse.append({**item, "price": None, "changePct": None, "asOf": None, "asOfIst": "N/A", "source": "N/A", "delayed": True})
                notes.append(f"{item['name']} N/A: {exc}")

    nifty = charts.get("^NSEI")
    universe = [("nifty50", NIFTY50), ("next50", NEXT50)]
    scans = {}
    xrays = dict(read_json(PREV_XRAY, {}))
    for uid, rows in universe:
        scan_rows = []
        for symbol, name in rows:
            yahoo = f"{symbol}.NS"
            try:
                chart = yahoo_chart(yahoo, "1y")
                charts[yahoo] = chart
                scan_rows.append({
                    "symbol": symbol,
                    "name": name,
                    "price": chart["price"],
                    "changePct": chart["changePct"],
                    "volume": chart["volume"],
                    "asOf": chart["asOf"],
                    "asOfIst": format_ist(chart["asOf"]),
                    "source": "Yahoo Finance",
                })
            except Exception as exc:  # noqa: BLE001
                old = next((r for r in ((previous.get("scans") or {}).get(uid) or {}).get("rows") or [] if r.get("symbol") == symbol), None)
                scan_rows.append(old or {"symbol": symbol, "name": name, "price": None, "changePct": None, "source": "N/A", "asOfIst": "N/A"})
                notes.append(f"{symbol} quote kept previous or N/A: {exc}")
            time.sleep(0.05)
        ranked = sorted([r for r in scan_rows if r.get("changePct") is not None], key=lambda r: r["changePct"], reverse=True)
        scans[uid] = {
            "label": "Nifty 50" if uid == "nifty50" else "Nifty Next 50",
            "rows": scan_rows,
            "gainers": ranked[:5],
            "losers": list(reversed(ranked[-5:])),
            "source": "Yahoo Finance delayed quotes",
        }

    def build_one(pair: tuple[str, str]) -> tuple[str, dict[str, Any] | None, str | None]:
        symbol, name = pair
        yahoo = f"{symbol}.NS"
        chart = charts.get(yahoo)
        if not chart:
            return symbol, None, "chart missing"
        summary = quote_summary(yahoo)
        try:
            return symbol, score_stock(symbol, name, chart, nifty, summary), None
        except Exception as exc:  # noqa: BLE001
            return symbol, None, str(exc)

    names = NIFTY50 + NEXT50
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(build_one, pair) for pair in names]
        for fut in as_completed(futs):
            symbol, result, err = fut.result()
            if result:
                xrays[symbol] = result
            elif symbol not in xrays:
                notes.append(f"{symbol} X-Ray N/A: {err}")
            else:
                notes.append(f"{symbol} X-Ray kept previous: {err}")

    funds = previous.get("funds") or []
    fund_scores = dict(previous.get("fundScores") or {})
    try:
        text = fetch("https://portal.amfiindia.com/spages/NAVAll.txt", timeout=40).decode("utf-8", errors="replace")
        parsed = parse_amfi(text)
        if parsed:
            funds = parsed
            notes.append(f"AMFI schemes {len(funds)}")
        else:
            notes.append("AMFI parse empty; kept previous fund list")
    except Exception as exc:  # noqa: BLE001
        notes.append(f"AMFI kept previous: {exc}")

    # Score a stable set of widely used direct-growth index and flexi funds when present.
    wanted = []
    for row in funds:
        label = f"{row.get('name','')} {row.get('plan','')} {row.get('option','')}".lower()
        if "direct" in label and "growth" in label and any(k in label for k in ("nifty 50", "nifty next 50", "flexi cap", "large cap", "parag parikh", "hdfc flexi")):
            wanted.append(row["code"])
        if len(wanted) >= 24:
            break
    for code in wanted:
        scored = fund_score(code)
        if scored:
            fund_scores[code] = scored
        time.sleep(0.15)

    updated = now_utc()
    snapshot = {
        "updatedAt": updated.isoformat(),
        "updatedAtIst": format_ist(updated),
        "delayedNote": "All market values are delayed end-of-day or delayed vendor prints, not live ticks.",
        "pulse": pulse,
        "scans": scans,
        "universe": [{"symbol": s, "name": n, "universe": "nifty50"} for s, n in NIFTY50] + [{"symbol": s, "name": n, "universe": "next50"} for s, n in NEXT50],
        "xrayCount": len(xrays),
        "fundsAsOf": next((f.get("navDate") for f in funds if f.get("navDate")), None),
        "fundSource": "AMFI NAVAll.txt",
        "fundCount": len(funds),
        "fundScores": fund_scores,
        "notes": notes[:40],
    }
    # Keep the large fund list and xrays in separate files so the home snapshot stays small.
    write_json(DATA / "funds.json", {"asOf": snapshot["fundsAsOf"], "source": "AMFI NAVAll.txt", "funds": funds})
    write_json(PREV_XRAY, xrays)
    if not pulse and previous:
        snapshot = previous
        notes.append("Snapshot kept previous because pulse was empty")
    write_json(OUT, snapshot)
    write_json(STATUS, {"ok": bool(pulse), "updatedAt": updated.isoformat(), "updatedAtIst": format_ist(updated), "notes": notes, "xrays": len(xrays), "funds": len(funds)})
    print(f"quant snapshot pulse={len(pulse)} xrays={len(xrays)} funds={len(funds)}")
    return 0 if pulse else 1


if __name__ == "__main__":
    raise SystemExit(main())
