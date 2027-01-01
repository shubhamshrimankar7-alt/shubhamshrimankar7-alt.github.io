import assert from "node:assert/strict";
import {
  amortization,
  cagr,
  compositeScore,
  emi,
  maxDrawdown,
  positionSize,
  principalFromEmi,
  rsi,
  sharpe,
  technicalSnapshot,
  tenureFromEmi,
  tradeCost,
  xirr,
  yearlySchedule,
} from "../js/calc.js";

function near(actual, expected, tol, label) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected} ± ${tol}, got ${actual}`
  );
}

// Known EMI: ₹10,00,000 at 9% for 20 years is about ₹8,997.
const homeEmi = emi(1_000_000, 9, 240);
near(homeEmi, 8997.26, 0.05, "home loan EMI");
near(Math.round(homeEmi), 8997, 0, "rounded EMI");

// Zero-rate EMI is principal divided by months.
near(emi(120000, 0, 12), 10000, 1e-9, "zero rate EMI");

// Tenure and affordable principal invert the EMI formula.
const tenure = tenureFromEmi(1_000_000, 9, homeEmi);
assert.equal(tenure, 240);
near(principalFromEmi(homeEmi, 9, 240), 1_000_000, 1, "principal from EMI");

// Amortization: first month interest on ₹10 lakh at 9% is ₹7,500.
const sched = amortization(1_000_000, 9, 240);
assert.equal(sched.rows.length, 240);
near(sched.rows[0].interest, 7500, 0.02, "first month interest");
near(sched.rows.at(-1).balance, 0, 1, "loan closes");
near(sched.totalPaid, sched.totalInterest + 1_000_000, 2, "paid equals principal plus interest");
const years = yearlySchedule(sched.rows);
assert.equal(years.length, 20);
assert.ok(years[0].interest > years[19].interest);

// Prepayment that reduces tenure finishes sooner and cuts interest.
const prepaid = amortization(1_000_000, 9, 240, {
  extraMonthly: 5000,
  mode: "tenure",
});
assert.ok(prepaid.months < 240);
assert.ok(prepaid.totalInterest < sched.totalInterest);

// Prepayment that reduces EMI keeps a similar tenure but lowers later instalments.
const reduced = amortization(1_000_000, 9, 240, {
  lumpSum: 100000,
  lumpMonth: 12,
  mode: "emi",
});
assert.ok(reduced.rows[12].installment < reduced.rows[0].installment);
assert.ok(reduced.totalInterest < sched.totalInterest);

// Position size: ₹1,00,000 capital, 1% risk, entry 100, stop 95 → 200 shares.
const pos = positionSize({ capital: 100000, riskPct: 1, entry: 100, stop: 95 });
assert.equal(pos.shares, 200);
near(pos.riskAmount, 1000, 1e-9, "risk amount");
near(pos.positionValue, 20000, 1e-9, "position value");

// CAGR: 100 to 200 in 10 years is about 7.177%.
near(cagr(100, 200, 10), 2 ** 0.1 - 1, 1e-12, "cagr");

// XIRR: invest 1,000 and receive 1,100 after one year → about 10%.
const irr = xirr([
  { date: "2024-01-01", amount: -1000 },
  { date: "2025-01-01", amount: 1100 },
]);
near(irr, 0.1, 0.002, "xirr");

// Delivery costs on ₹1,00,000 buy, zero brokerage, 0.05% slippage.
const buy = tradeCost("buy", 100000);
near(buy.stt, 100, 1e-6, "STT buy");
near(buy.stamp, 15, 1e-6, "stamp");
near(buy.exchange, 3.07, 1e-6, "exchange");
near(buy.sebi, 0.1, 1e-6, "sebi");
near(buy.gst, 0.18 * (3.07 + 0.1), 1e-6, "GST");
near(buy.slip, 50, 1e-6, "slippage");

// Drawdown and Sharpe on a simple path.
near(maxDrawdown([100, 120, 90, 110]), 90 / 120 - 1, 1e-12, "max drawdown");
assert.equal(sharpe([0.01, 0.01, 0.01]), null);

// RSI stays inside 0–100 and a flat rise is strong.
const rising = Array.from({ length: 40 }, (_, i) => 100 + i);
const rsiVals = rsi(rising, 14).filter((v) => v != null);
assert.ok(rsiVals.every((v) => v >= 0 && v <= 100));
assert.ok(rsiVals.at(-1) > 70);

const snap = technicalSnapshot(rising.concat(rising.map((v) => v + 40)));
assert.ok(snap.price > snap.ma50);
const scored = compositeScore(snap, "Neutral");
assert.ok(scored.score >= 0 && scored.score <= 100);
assert.ok(["Strong", "Watch", "Avoid"].includes(scored.verdict));

console.log("All calculator tests passed.");
console.log(`EMI check: ${homeEmi.toFixed(2)}`);
