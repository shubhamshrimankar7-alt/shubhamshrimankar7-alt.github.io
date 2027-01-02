import assert from "node:assert/strict";
import {
  DEFAULT_COSTS,
  bookSummary,
  brokerageAmount,
  closedTradeStats,
  concentrationWarnings,
  consecutiveLosses,
  dailySharpe,
  maxDrawdown,
  positionSize,
  realisedPnl,
  rewardRisk,
  scoreChecklist,
  tradeCosts,
  unrealisedPnl,
} from "../js/math.js";

function near(actual, expected, tol, label) {
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: expected ${expected} ± ${tol}, got ${actual}`);
}

// Brokerage is the lower of ₹20 and 0.03% of turnover.
near(brokerageAmount(10000, DEFAULT_COSTS, "swing"), 3, 0.001, "small ticket brokerage");
near(brokerageAmount(100000, DEFAULT_COSTS, "swing"), 20, 0.001, "capped brokerage");
near(brokerageAmount(50000, { ...DEFAULT_COSTS, deliveryBrokerageZero: true }, "swing"), 0, 0, "zero delivery brokerage");

// Delivery buy of ₹10,000: brokerage 3, STT 10, exchange 0.31, SEBI 0.01, stamp 1.50, GST on 3.32.
const buy = tradeCosts({ side: "BUY", qty: 10, price: 1000, tradeType: "swing", costs: DEFAULT_COSTS });
near(buy.turnover, 10000, 0, "buy turnover");
near(buy.brokerage, 3, 0.001, "buy brokerage");
near(buy.stt, 10, 0.001, "delivery STT buy");
near(buy.exchange, 0.31, 0.01, "exchange charge");
near(buy.sebi, 0.01, 0.001, "SEBI fee");
near(buy.stamp, 1.5, 0.001, "delivery stamp");
near(buy.gst, 0.6, 0.02, "GST on delivery buy");
near(buy.dp, 0, 0, "no DP on buy");
assert.ok(buy.total > 15 && buy.total < 16, `buy total ${buy.total}`);

const sell = tradeCosts({ side: "SELL", qty: 10, price: 1100, tradeType: "swing", costs: DEFAULT_COSTS });
near(sell.stt, 11, 0.001, "delivery STT sell");
near(sell.stamp, 0, 0, "no stamp on sell");
near(sell.dp, 15.34, 0.001, "DP on delivery sell");

const intraBuy = tradeCosts({ side: "BUY", qty: 10, price: 1000, tradeType: "intraday", costs: DEFAULT_COSTS });
near(intraBuy.stt, 0, 0, "no STT on intraday buy");
near(intraBuy.stamp, 0.3, 0.001, "intraday stamp");
const intraSell = tradeCosts({ side: "SELL", qty: 10, price: 1000, tradeType: "intraday", costs: DEFAULT_COSTS });
near(intraSell.stt, 2.5, 0.001, "intraday STT sell");
near(intraSell.dp, 0, 0, "no DP on intraday");

near(unrealisedPnl(10, 100, 110), 100, 0, "open pnl");
near(
  realisedPnl({ qty: 10, entryPrice: 100, exitPrice: 110, entryCosts: 5, exitCosts: 6 }),
  89,
  0,
  "realised after costs"
);

const size = positionSize({ equity: 1_000_000, entry: 100, stop: 95, riskPct: 1, maxStockPct: 20 });
assert.equal(size.qty, 2000);
assert.equal(size.cappedBy, "risk");
near(size.riskUsed, 10000, 0, "1% risk used");

const capped = positionSize({ equity: 1_000_000, entry: 100, stop: 99, riskPct: 1, maxStockPct: 20 });
assert.equal(capped.qty, 2000);
assert.equal(capped.cappedBy, "capital");

near(rewardRisk(100, 95, 110), 2, 0, "2R");
near(rewardRisk(100, 95, 108), 1.6, 0, "below 2R");

const book = bookSummary({
  cash: 800000,
  realisedPnl: 1200,
  startCapital: 1_000_000,
  positions: [
    { qty: 100, avgPrice: 1000, lastPrice: 1100 },
    { qty: 50, avgPrice: 2000, lastPrice: 1900 },
  ],
});
near(book.invested, 200000, 0, "invested");
near(book.openPnl, 5000, 0, "open pnl book");
near(book.equity, 1005000, 0, "equity");
near(book.returnPct, 0.5, 0.001, "return pct");

const dd = maxDrawdown([100, 120, 90, 95, 130, 117]);
near(dd.maxDdPct, 25, 0.01, "max dd pct");
near(dd.maxDdAbs, 30, 0, "max dd abs");

const stats = closedTradeStats([
  { pnl: 100 },
  { pnl: -50 },
  { pnl: 80 },
  { pnl: -40 },
]);
near(stats.winRate, 50, 0, "win rate");
near(stats.avgWin, 90, 0, "avg win");
near(stats.avgLoss, 45, 0, "avg loss");
near(stats.expectancy, 22.5, 0, "expectancy");
near(stats.profitFactor, 2, 0, "profit factor");

const sharpe = dailySharpe([100, 101, 100.5, 102, 103, 102.2]);
assert.ok(sharpe != null && Number.isFinite(sharpe), "sharpe computed");

const warns = concentrationWarnings(
  [
    { symbol: "AAA", sector: "IT", qty: 300, lastPrice: 1000 },
    { symbol: "BBB", sector: "IT", qty: 50, lastPrice: 1000 },
  ],
  1_000_000,
  { maxStockPct: 20, maxSectorPct: 30, maxPositions: 8 }
);
assert.ok(warns.some((w) => w.includes("AAA")));
assert.ok(warns.some((w) => w.includes("IT")));

assert.equal(
  consecutiveLosses([
    { pnl: 10, closedAt: "2026-01-01" },
    { pnl: -5, closedAt: "2026-01-02" },
    { pnl: -4, closedAt: "2026-01-03" },
    { pnl: -3, closedAt: "2026-01-04" },
  ]),
  3
);

const scored = scoreChecklist([
  { pass: true, mandatory: true, weight: 2 },
  { pass: true, mandatory: true, weight: 2 },
  { pass: false, mandatory: false, weight: 1 },
]);
assert.equal(scored.locked, false);
assert.ok(scored.score >= 70);

const locked = scoreChecklist([{ pass: false, mandatory: true, weight: 1 }]);
assert.equal(locked.locked, true);
assert.equal(locked.grade, "C");

console.log("test_math.mjs: all assertions passed");
