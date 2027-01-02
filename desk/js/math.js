/** Pure paper-trading maths. No DOM. Used by the desk and by unit tests. */

export const STARTING_CAPITAL = 1_000_000;

export const DEFAULT_COSTS = {
  brokerageFlat: 20,
  brokeragePct: 0.03,
  deliveryBrokerageZero: false,
  sttDeliveryPct: 0.1,
  sttIntradaySellPct: 0.025,
  exchangePct: 0.00307,
  sebiPerCrore: 10,
  stampDeliveryBuyPct: 0.015,
  stampIntradayBuyPct: 0.003,
  gstPct: 18,
  dpCharge: 15.34,
  sourceNote:
    "Defaults follow published Indian cash-market levies checked against NSE/SEBI notes and Zerodha's charges page: delivery STT 0.1% each side, intraday STT 0.025% on sell, NSE cash txn about 0.00307%, SEBI ₹10/crore, stamp 0.015% delivery buy and 0.003% intraday buy, GST 18% on brokerage + exchange + SEBI. Edit if your broker differs.",
};

export const DEFAULT_RISK = {
  riskPct: 1,
  maxStockPct: 20,
  maxSectorPct: 30,
  maxPositions: 8,
  minRewardRisk: 2,
  maxDailyLossPct: 2,
  maxConsecutiveLosses: 3,
};

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function round4(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;
}

export function brokerageAmount(turnover, costs, tradeType) {
  const t = Math.max(0, Number(turnover) || 0);
  if (tradeType !== "intraday" && costs.deliveryBrokerageZero) return 0;
  const pct = t * (Number(costs.brokeragePct) / 100);
  const flat = Number(costs.brokerageFlat) || 0;
  return round2(Math.min(flat, pct));
}

export function tradeCosts({ side, qty, price, tradeType, costs }) {
  const c = { ...DEFAULT_COSTS, ...(costs || {}) };
  const q = Math.max(0, Number(qty) || 0);
  const p = Math.max(0, Number(price) || 0);
  const turnover = round2(q * p);
  const delivery = tradeType !== "intraday";
  const buy = String(side).toUpperCase() === "BUY";
  const brokerage = brokerageAmount(turnover, c, tradeType);
  let stt = 0;
  if (delivery) stt = turnover * (c.sttDeliveryPct / 100);
  else if (!buy) stt = turnover * (c.sttIntradaySellPct / 100);
  stt = round2(stt);
  const exchange = round2(turnover * (c.exchangePct / 100));
  const sebi = round2(turnover * (c.sebiPerCrore / 1e7));
  let stamp = 0;
  if (buy) stamp = turnover * ((delivery ? c.stampDeliveryBuyPct : c.stampIntradayBuyPct) / 100);
  stamp = round2(stamp);
  const gst = round2((brokerage + exchange + sebi) * (c.gstPct / 100));
  const dp = delivery && !buy ? round2(Number(c.dpCharge) || 0) : 0;
  const total = round2(brokerage + stt + exchange + sebi + stamp + gst + dp);
  return { turnover, brokerage, stt, exchange, sebi, stamp, gst, dp, total };
}

export function cashAfterBuy(cash, qty, price, costs) {
  return round2(Number(cash) - Number(qty) * Number(price) - costs.total);
}

export function cashAfterSell(cash, qty, price, costs) {
  return round2(Number(cash) + Number(qty) * Number(price) - costs.total);
}

export function positionSize({ equity, entry, stop, riskPct, maxStockPct }) {
  const eq = Number(equity) || 0;
  const e = Number(entry) || 0;
  const s = Number(stop) || 0;
  const riskBudget = eq * ((Number(riskPct) || 0) / 100);
  const perShare = e - s;
  if (!(eq > 0) || !(e > 0) || !(perShare > 0)) {
    return { qty: 0, riskBudget: round2(riskBudget), perShare: round2(perShare), cappedBy: "invalid" };
  }
  let qty = Math.floor(riskBudget / perShare);
  let cappedBy = "risk";
  const maxValue = eq * ((Number(maxStockPct) || 100) / 100);
  const maxQtyByCapital = Math.floor(maxValue / e);
  if (qty > maxQtyByCapital) {
    qty = maxQtyByCapital;
    cappedBy = "capital";
  }
  if (qty < 0) qty = 0;
  return {
    qty,
    riskBudget: round2(riskBudget),
    perShare: round2(perShare),
    riskUsed: round2(qty * perShare),
    value: round2(qty * e),
    cappedBy,
  };
}

export function rewardRisk(entry, stop, target) {
  const e = Number(entry);
  const risk = e - Number(stop);
  const reward = Number(target) - e;
  if (!(risk > 0) || !(reward > 0)) return 0;
  return round2(reward / risk);
}

export function unrealisedPnl(qty, avgPrice, lastPrice) {
  return round2((Number(lastPrice) - Number(avgPrice)) * Number(qty));
}

export function realisedPnl({ qty, entryPrice, exitPrice, entryCosts, exitCosts }) {
  const gross = (Number(exitPrice) - Number(entryPrice)) * Number(qty);
  return round2(gross - Number(entryCosts || 0) - Number(exitCosts || 0));
}

export function bookSummary({ cash, positions, realisedPnl, startCapital }) {
  let invested = 0;
  let market = 0;
  let openPnl = 0;
  for (const p of positions || []) {
    const qty = Number(p.qty) || 0;
    const avg = Number(p.avgPrice) || 0;
    const last = Number(p.lastPrice != null ? p.lastPrice : avg);
    invested += qty * avg;
    market += qty * last;
    openPnl += (last - avg) * qty;
  }
  const equity = round2(Number(cash) + market);
  const start = Number(startCapital) || STARTING_CAPITAL;
  return {
    cash: round2(cash),
    invested: round2(invested),
    marketValue: round2(market),
    openPnl: round2(openPnl),
    realisedPnl: round2(realisedPnl),
    equity,
    returnPct: start ? round2(((equity - start) / start) * 100) : 0,
  };
}

export function maxDrawdown(equityPoints) {
  const pts = (equityPoints || []).map(Number).filter((n) => Number.isFinite(n));
  if (!pts.length) return { maxDdPct: 0, maxDdAbs: 0, peak: 0, trough: 0 };
  let peak = pts[0];
  let maxDdAbs = 0;
  let maxDdPct = 0;
  let troughAt = pts[0];
  let peakAt = pts[0];
  for (const v of pts) {
    if (v > peak) peak = v;
    const ddAbs = peak - v;
    const ddPct = peak > 0 ? (ddAbs / peak) * 100 : 0;
    if (ddPct > maxDdPct) {
      maxDdPct = ddPct;
      maxDdAbs = ddAbs;
      troughAt = v;
      peakAt = peak;
    }
  }
  return {
    maxDdPct: round2(maxDdPct),
    maxDdAbs: round2(maxDdAbs),
    peak: round2(peakAt),
    trough: round2(troughAt),
  };
}

export function drawdownSeries(equityPoints) {
  const pts = (equityPoints || []).map(Number);
  let peak = pts[0] || 0;
  return pts.map((v) => {
    if (v > peak) peak = v;
    return peak > 0 ? round2(((peak - v) / peak) * 100) : 0;
  });
}

export function closedTradeStats(trades) {
  const closed = (trades || []).filter((t) => t && Number.isFinite(Number(t.pnl)));
  const wins = closed.filter((t) => Number(t.pnl) > 0);
  const losses = closed.filter((t) => Number(t.pnl) < 0);
  const winSum = wins.reduce((s, t) => s + Number(t.pnl), 0);
  const lossSum = Math.abs(losses.reduce((s, t) => s + Number(t.pnl), 0));
  const avgWin = wins.length ? winSum / wins.length : 0;
  const avgLoss = losses.length ? lossSum / losses.length : 0;
  const winRate = closed.length ? wins.length / closed.length : 0;
  const lossRate = closed.length ? losses.length / closed.length : 0;
  const expectancy = winRate * avgWin - lossRate * avgLoss;
  const profitFactor = lossSum > 0 ? winSum / lossSum : wins.length ? Infinity : 0;
  const rr = closed
    .map((t) => Number(t.rewardRiskAchieved))
    .filter((n) => Number.isFinite(n) && n !== 0);
  const avgRr = rr.length ? rr.reduce((s, n) => s + n, 0) / rr.length : 0;
  return {
    trades: closed.length,
    wins: wins.length,
    losses: losses.length,
    winRate: round2(winRate * 100),
    avgWin: round2(avgWin),
    avgLoss: round2(avgLoss),
    expectancy: round2(expectancy),
    profitFactor: profitFactor === Infinity ? Infinity : round2(profitFactor),
    avgRewardRisk: round2(avgRr),
    netPnl: round2(closed.reduce((s, t) => s + Number(t.pnl), 0)),
  };
}

export function dailySharpe(equityPoints, periodsPerYear = 252) {
  const pts = (equityPoints || []).map(Number).filter((n) => n > 0);
  if (pts.length < 3) return null;
  const rets = [];
  for (let i = 1; i < pts.length; i += 1) rets.push(pts[i] / pts[i - 1] - 1);
  const mean = rets.reduce((s, n) => s + n, 0) / rets.length;
  const variance = rets.reduce((s, n) => s + (n - mean) ** 2, 0) / (rets.length - 1);
  const sd = Math.sqrt(variance);
  if (!(sd > 0)) return 0;
  return round2((mean / sd) * Math.sqrt(periodsPerYear));
}

export function exposureBy(positions, keyFn, equity) {
  const eq = Number(equity) || 0;
  const map = new Map();
  for (const p of positions || []) {
    const key = keyFn(p) || "Unknown";
    const value = (Number(p.qty) || 0) * Number(p.lastPrice != null ? p.lastPrice : p.avgPrice);
    map.set(key, (map.get(key) || 0) + value);
  }
  return [...map.entries()]
    .map(([name, value]) => ({
      name,
      value: round2(value),
      pct: eq ? round2((value / eq) * 100) : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

export function concentrationWarnings(positions, equity, limits) {
  const lim = { ...DEFAULT_RISK, ...(limits || {}) };
  const warnings = [];
  const byStock = exposureBy(positions, (p) => p.symbol, equity);
  const bySector = exposureBy(positions, (p) => p.sector, equity);
  for (const row of byStock) {
    if (row.pct > lim.maxStockPct) {
      warnings.push(`${row.name} is ${row.pct}% of equity, above the ${lim.maxStockPct}% stock cap.`);
    }
  }
  for (const row of bySector) {
    if (row.pct > lim.maxSectorPct) {
      warnings.push(`${row.name} is ${row.pct}% of equity, above the ${lim.maxSectorPct}% sector cap.`);
    }
  }
  if ((positions || []).length > lim.maxPositions) {
    warnings.push(`Open positions ${positions.length} exceed the max of ${lim.maxPositions}.`);
  }
  return warnings;
}

export function consecutiveLosses(closedTrades) {
  const list = [...(closedTrades || [])].sort((a, b) => String(a.closedAt).localeCompare(String(b.closedAt)));
  let n = 0;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (Number(list[i].pnl) < 0) n += 1;
    else break;
  }
  return n;
}

export function dayPnlFromCurve(curve, todayEquity) {
  if (!curve || !curve.length) return { pnl: 0, pct: 0 };
  const prev = Number(curve[curve.length - 1].equity);
  const now = Number(todayEquity);
  const pnl = round2(now - prev);
  return { pnl, pct: prev ? round2((pnl / prev) * 100) : 0 };
}

export function gradeFromScore(score) {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  return "C";
}

export function scoreChecklist(answers) {
  const items = answers || [];
  if (!items.length) return { score: 0, grade: "C", passed: 0, total: 0 };
  let weight = 0;
  let got = 0;
  let mandatoryFail = false;
  for (const item of items) {
    const w = item.weight || 1;
    weight += w;
    if (item.pass) got += w;
    if (item.mandatory && !item.pass) mandatoryFail = true;
  }
  const score = weight ? Math.round((got / weight) * 100) : 0;
  return {
    score,
    grade: mandatoryFail ? "C" : gradeFromScore(score),
    passed: items.filter((i) => i.pass).length,
    total: items.length,
    locked: mandatoryFail,
  };
}

export function niftyReturnPct(start, end) {
  const a = Number(start);
  const b = Number(end);
  if (!(a > 0) || !(b > 0)) return null;
  return round2(((b - a) / a) * 100);
}
