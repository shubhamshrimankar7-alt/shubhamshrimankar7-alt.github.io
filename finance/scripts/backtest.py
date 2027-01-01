#!/usr/bin/env python3
"""Walk-forward backtests on stored NAV history. No look-ahead: signal uses data through day t, trade at t+1."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"

COSTS = {
    "sttSell": 0.00001,  # equity mutual fund redemption STT
    "slippage": 0.0005,
}


def load(name, default):
    path = DATA / name
    if not path.exists():
        return default
    return json.loads(path.read_text())


def sma_at(closes, i, period):
    if i + 1 < period:
        return None
    window = closes[i + 1 - period : i + 1]
    return sum(window) / period


def rsi_series(closes, period=14):
    out = [None] * len(closes)
    if len(closes) <= period:
        return out
    gain = loss = 0.0
    for i in range(1, period + 1):
        ch = closes[i] - closes[i - 1]
        if ch >= 0:
            gain += ch
        else:
            loss -= ch
    gain /= period
    loss /= period
    out[period] = 100.0 if loss == 0 else 100 - 100 / (1 + gain / loss)
    for i in range(period + 1, len(closes)):
        ch = closes[i] - closes[i - 1]
        g = ch if ch > 0 else 0.0
        l = -ch if ch < 0 else 0.0
        gain = (gain * (period - 1) + g) / period
        loss = (loss * (period - 1) + l) / period
        out[i] = 100.0 if loss == 0 else 100 - 100 / (1 + gain / loss)
    return out


def max_drawdown(equity):
    peak = equity[0]
    dd = 0.0
    for v in equity:
        peak = max(peak, v)
        if peak:
            dd = min(dd, v / peak - 1)
    return dd


def sharpe(rets, periods=52):
    if len(rets) < 3:
        return None
    mean = sum(rets) / len(rets)
    var = sum((r - mean) ** 2 for r in rets) / (len(rets) - 1)
    if var <= 0:
        return None
    return (mean / var ** 0.5) * (periods ** 0.5)


def cagr(equity, dates):
    if len(equity) < 2 or equity[0] <= 0:
        return None
    start = datetime.fromisoformat(dates[0])
    end = datetime.fromisoformat(dates[-1])
    years = max((end - start).days / 365.25, 1 / 365.25)
    return (equity[-1] / equity[0]) ** (1 / years) - 1


def apply_cost(value, side):
    slip = value * COSTS["slippage"]
    stt = value * COSTS["sttSell"] if side == "sell" else 0
    return slip + stt


def metrics(dates, equity, trades):
    rets = []
    for i in range(1, len(equity)):
        if equity[i - 1]:
            rets.append(equity[i] / equity[i - 1] - 1)
    wins = [t for t in trades if t > 0]
    return {
        "cagr": None if cagr(equity, dates) is None else round(cagr(equity, dates), 4),
        "maxDrawdown": round(max_drawdown(equity), 4),
        "sharpe": None if sharpe(rets) is None else round(sharpe(rets), 3),
        "winRate": None if not trades else round(len(wins) / len(trades), 3),
        "trades": len(trades),
        "endValue": round(equity[-1], 2),
        "equity": [[dates[i], round(equity[i], 2)] for i in range(0, len(equity), max(1, len(equity) // 60))],
    }


def buy_hold(points, capital=100000):
    if len(points) < 5:
        return None
    dates = [p[0] for p in points]
    px = points[0][1]
    units = (capital - apply_cost(capital, "buy")) / px
    equity = [units * p[1] for p in points]
    return metrics(dates, equity, [])


def trend_follow(points, capital=100000):
    closes = [p[1] for p in points]
    dates = [p[0] for p in points]
    cash = capital
    units = 0.0
    equity = []
    trades = []
    entry = None
    for i in range(len(points) - 1):
        ma50 = sma_at(closes, i, 50)
        ma200 = sma_at(closes, i, 200)
        # Trade next bar.
        nxt = closes[i + 1]
        if ma50 and ma200 and units == 0 and closes[i] > ma50 > ma200:
            spend = cash
            cost = apply_cost(spend, "buy")
            units = (spend - cost) / nxt
            cash = 0
            entry = nxt
        elif units > 0 and ma50 and closes[i] < ma50:
            proceeds = units * nxt
            cash = proceeds - apply_cost(proceeds, "sell")
            if entry:
                trades.append(nxt / entry - 1)
            units = 0
            entry = None
        equity.append(cash + units * closes[i])
    equity.append(cash + units * closes[-1])
    # align dates with equity length
    return metrics(dates[: len(equity)], equity, trades)


def rsi_reversion(points, capital=100000):
    closes = [p[1] for p in points]
    dates = [p[0] for p in points]
    rsis = rsi_series(closes)
    cash = capital
    units = 0.0
    equity = []
    trades = []
    entry = None
    for i in range(len(points) - 1):
        nxt = closes[i + 1]
        if units == 0 and rsis[i] is not None and rsis[i] < 30:
            cost = apply_cost(cash, "buy")
            units = (cash - cost) / nxt
            cash = 0
            entry = nxt
        elif units > 0 and rsis[i] is not None and rsis[i] > 55:
            proceeds = units * nxt
            cash = proceeds - apply_cost(proceeds, "sell")
            trades.append(nxt / entry - 1 if entry else 0)
            units = 0
            entry = None
        equity.append(cash + units * closes[i])
    equity.append(cash + units * closes[-1])
    return metrics(dates[: len(equity)], equity, trades)


def score_at(closes, i):
    if i < 60:
        return None
    window = closes[: i + 1]
    price = window[-1]
    ma50 = sma_at(window, len(window) - 1, 50)
    ma200 = sma_at(window, len(window) - 1, min(200, len(window)))
    r = rsi_series(window)[-1]
    score = 50
    if ma50 and ma200 and price > ma50 > ma200:
        score += 18
    elif ma50 and ma200 and price < ma50 < ma200:
        score -= 18
    if r is not None:
        if 45 <= r <= 65:
            score += 8
        elif r > 75:
            score -= 10
        elif r < 30:
            score -= 4
    return max(0, min(100, score))


def verdict_test(points):
    """Hit rate: Strong should beat the next 63 sessions more often than Avoid."""
    closes = [p[1] for p in points]
    buckets = {"Strong": [], "Watch": [], "Avoid": []}
    for i in range(60, len(closes) - 64):
        score = score_at(closes, i)
        if score is None:
            continue
        verdict = "Strong" if score >= 68 else "Avoid" if score <= 40 else "Watch"
        fwd = closes[i + 63] / closes[i + 1] - 1  # enter next day, hold ~3 months
        buckets[verdict].append(fwd)
    def summarize(vals):
        if not vals:
            return {"n": 0, "avgForward": None, "hitRate": None}
        hits = sum(1 for v in vals if v > 0)
        return {"n": len(vals), "avgForward": round(sum(vals) / len(vals), 4), "hitRate": round(hits / len(vals), 3)}
    return {k: summarize(v) for k, v in buckets.items()}


def split_oos(points, frac=0.7):
    cut = max(220, int(len(points) * frac))
    return points[:cut], points[cut:]


def run_one(name, points):
    if len(points) < 260:
        return {"name": name, "error": "Need about 1 year of history."}
    ins, oos = split_oos(points)
    return {
        "name": name,
        "inSample": {
            "buyHold": buy_hold(ins),
            "trend": trend_follow(ins),
            "rsi": rsi_reversion(ins),
            "verdict": verdict_test(ins),
        },
        "outOfSample": {
            "buyHold": buy_hold(oos),
            "trend": trend_follow(oos),
            "rsi": rsi_reversion(oos),
            "verdict": verdict_test(oos),
        },
    }


def momentum_top(funds, capital=100000):
    # Monthly rebalance into the fund with the best 6-month NAV return. Uses only past data.
    series = {}
    for code, fund in funds.items():
        pts = fund.get("points") or []
        if len(pts) > 200:
            series[code] = {d: v for d, v in pts}
    if len(series) < 2:
        return None
    dates = sorted(set.intersection(*[set(s) for s in series.values()]))
    if len(dates) < 200:
        return None
    cash = capital
    held = None
    units = 0.0
    equity = []
    eq_dates = []
    trades = []
    entry = None
    last_month = None
    for i, day in enumerate(dates):
        month = day[:7]
        if i > 130 and month != last_month:
            # rank using prices up to previous date
            prev = dates[i - 1]
            look = dates[i - 126]
            ranked = []
            for code, mp in series.items():
                if prev in mp and look in mp and mp[look]:
                    ranked.append((mp[prev] / mp[look] - 1, code))
            ranked.sort(reverse=True)
            pick = ranked[0][1] if ranked else None
            px = series[pick][day]
            if held != pick:
                if held and units:
                    proceeds = units * series[held][day]
                    cash = proceeds - apply_cost(proceeds, "sell")
                    if entry:
                        trades.append(series[held][day] / entry - 1)
                cost = apply_cost(cash, "buy")
                units = (cash - cost) / px
                cash = 0
                held = pick
                entry = px
            last_month = month
        mark = cash + (units * series[held][day] if held else 0)
        equity.append(mark)
        eq_dates.append(day)
    return metrics(eq_dates, equity, trades)


def main():
    hist = load("nav-history.json", {"funds": {}})
    funds = hist.get("funds") or {}
    results = []
    for code, fund in funds.items():
        results.append(run_one(fund.get("name") or code, fund.get("points") or []))
    bench = funds.get("120716", {}).get("points") or []
    payload = {
        "asOf": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "universe": "Tracked mutual-fund NAVs. Stock-level tests need an imported price history because exchange prices are not stored.",
        "limitations": [
            "Signals use data through day t and trade at the next available NAV.",
            "The first 70% of each series is in-sample and the last 30% is out-of-sample.",
            "Survivorship bias is limited here because the fund list is the user's own set, not a reconstructed historical index.",
            "Costs include 0.05% slippage and equity-fund redemption STT of 0.001% on sells.",
            "This is a research check, not a promise of future results.",
        ],
        "benchmark": buy_hold(bench) if bench else None,
        "momentum": momentum_top(funds),
        "funds": results,
    }
    # Model health: out-of-sample Strong hit rate vs Avoid, and trend CAGR vs buy-and-hold on the Nifty fund.
    nifty = next((r for r in results if r.get("name", "").startswith("UTI Nifty 50")), None)
    warning = False
    health = "Not enough history yet."
    if nifty and nifty.get("outOfSample"):
        oos = nifty["outOfSample"]
        strong = (oos.get("verdict") or {}).get("Strong") or {}
        avoid = (oos.get("verdict") or {}).get("Avoid") or {}
        trend = oos.get("trend") or {}
        hold = oos.get("buyHold") or {}
        if strong.get("avgForward") is not None and avoid.get("avgForward") is not None:
            if strong["avgForward"] < avoid["avgForward"]:
                warning = True
        if trend.get("cagr") is not None and hold.get("cagr") is not None and trend["cagr"] < hold["cagr"] - 0.02:
            warning = True
        health = "Recent out-of-sample results are weaker than the benchmark." if warning else "Recent out-of-sample results are not worse than the check thresholds."
    payload["modelHealth"] = {"warning": warning, "summary": health}
    history = load("backtest-history.json", {"runs": []})
    history["runs"].append({
        "asOf": payload["asOf"],
        "warning": warning,
        "summary": health,
        "benchmarkCagr": None if not payload["benchmark"] else payload["benchmark"].get("cagr"),
    })
    history["runs"] = history["runs"][-52:]
    (DATA / "backtests.json").write_text(json.dumps(payload, indent=2) + "\n")
    (DATA / "backtest-history.json").write_text(json.dumps(history, indent=2) + "\n")
    print(health)


if __name__ == "__main__":
    main()
