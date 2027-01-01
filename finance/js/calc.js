/** Pure finance and research maths. No DOM. Used by the app and by unit tests. */

export function monthlyRate(annualPct) {
  return annualPct / 12 / 100;
}

export function emi(principal, annualPct, months) {
  const p = Number(principal);
  const n = Math.round(Number(months));
  if (!(p > 0) || !(n > 0)) return 0;
  const r = monthlyRate(annualPct);
  if (r === 0) return p / n;
  const f = (1 + r) ** n;
  return (p * r * f) / (f - 1);
}

export function tenureFromEmi(principal, annualPct, emiAmount) {
  const p = Number(principal);
  const e = Number(emiAmount);
  const r = monthlyRate(annualPct);
  if (!(p > 0) || !(e > 0)) return null;
  if (r === 0) return Math.ceil(p / e);
  if (e <= p * r) return null;
  const n = Math.log(e / (e - p * r)) / Math.log(1 + r);
  return Math.ceil(n - 1e-9);
}

export function principalFromEmi(emiAmount, annualPct, months) {
  const e = Number(emiAmount);
  const n = Math.round(Number(months));
  if (!(e > 0) || !(n > 0)) return 0;
  const r = monthlyRate(annualPct);
  if (r === 0) return e * n;
  const f = (1 + r) ** n;
  return (e * (f - 1)) / (r * f);
}

export function amortization(principal, annualPct, months, opts = {}) {
  const extraMonthly = Number(opts.extraMonthly || 0);
  const lumpSum = Number(opts.lumpSum || 0);
  const lumpMonth = Math.round(Number(opts.lumpMonth || 0));
  const mode = opts.mode === "emi" ? "emi" : "tenure";
  let balance = Number(principal);
  const n = Math.round(Number(months));
  let installment = emi(balance, annualPct, n);
  const r = monthlyRate(annualPct);
  const rows = [];
  let month = 0;
  const maxMonths = Math.max(n * 2, n + 1);
  while (balance > 0.5 && month < maxMonths) {
    month += 1;
    const interest = balance * r;
    let principalPaid = installment - interest;
    if (principalPaid < 0) principalPaid = 0;
    let extra = extraMonthly;
    if (lumpSum > 0 && month === lumpMonth) extra += lumpSum;
    if (principalPaid + extra > balance) {
      principalPaid = balance;
      extra = 0;
    }
    balance = Math.max(0, balance - principalPaid - extra);
    rows.push({
      month,
      installment: round2(installment),
      interest: round2(interest),
      principal: round2(principalPaid),
      extra: round2(extra),
      balance: round2(balance),
    });
    if (balance <= 0.5) break;
    if (mode === "emi" && extra > 0) {
      const left = Math.max(1, n - month);
      installment = emi(balance, annualPct, left);
    }
  }
  const totalInterest = rows.reduce((s, row) => s + row.interest, 0);
  const totalPaid = rows.reduce((s, row) => s + row.installment + row.extra, 0);
  return {
    emi: round2(emi(principal, annualPct, n)),
    months: rows.length,
    totalInterest: round2(totalInterest),
    totalPaid: round2(totalPaid),
    rows,
  };
}

export function yearlySchedule(rows) {
  const years = [];
  for (const row of rows) {
    const y = Math.ceil(row.month / 12);
    if (!years[y - 1]) {
      years[y - 1] = { year: y, interest: 0, principal: 0, extra: 0, paid: 0, balance: row.balance };
    }
    const bucket = years[y - 1];
    bucket.interest += row.interest;
    bucket.principal += row.principal;
    bucket.extra += row.extra;
    bucket.paid += row.installment + row.extra;
    bucket.balance = row.balance;
  }
  return years.map((y) => ({
    year: y.year,
    interest: round2(y.interest),
    principal: round2(y.principal),
    extra: round2(y.extra),
    paid: round2(y.paid),
    balance: round2(y.balance),
  }));
}

export function positionSize({ capital, riskPct, entry, stop }) {
  const cap = Number(capital);
  const risk = Number(riskPct) / 100;
  const px = Number(entry);
  const sl = Number(stop);
  const perShare = Math.abs(px - sl);
  if (!(cap > 0) || !(risk > 0) || !(px > 0) || !(perShare > 0)) {
    return { shares: 0, riskAmount: 0, positionValue: 0, perShareRisk: perShare || 0 };
  }
  const riskAmount = cap * risk;
  const shares = Math.floor(riskAmount / perShare);
  return {
    shares,
    riskAmount: round2(riskAmount),
    positionValue: round2(shares * px),
    perShareRisk: round2(perShare),
  };
}

export function cagr(start, end, years) {
  const a = Number(start);
  const b = Number(end);
  const y = Number(years);
  if (!(a > 0) || !(b > 0) || !(y > 0)) return null;
  return (b / a) ** (1 / y) - 1;
}

export function xirr(cashflows, guess = 0.1) {
  if (!cashflows || cashflows.length < 2) return null;
  const flows = cashflows
    .map((cf) => ({ amount: Number(cf.amount), date: new Date(cf.date) }))
    .sort((a, b) => a.date - b.date);
  if (!flows.some((f) => f.amount > 0) || !flows.some((f) => f.amount < 0)) return null;
  const t0 = flows[0].date.getTime();
  const years = (d) => (d.getTime() - t0) / (365.25 * 24 * 3600 * 1000);
  const npv = (rate) =>
    flows.reduce((s, f) => s + f.amount / (1 + rate) ** years(f.date), 0);
  const dNpv = (rate) =>
    flows.reduce((s, f) => {
      const y = years(f.date);
      return s - (y * f.amount) / (1 + rate) ** (y + 1);
    }, 0);
  let rate = guess;
  for (let i = 0; i < 80; i += 1) {
    const f = npv(rate);
    const df = dNpv(rate);
    if (!Number.isFinite(f) || !Number.isFinite(df) || Math.abs(df) < 1e-12) break;
    const next = rate - f / df;
    if (!Number.isFinite(next) || next <= -0.999) break;
    if (Math.abs(next - rate) < 1e-10) return next;
    rate = next;
  }
  return Number.isFinite(rate) ? rate : null;
}

export function sma(values, period) {
  const out = Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function rsi(values, period = 14) {
  const out = Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const ch = values[i] - values[i - 1];
    if (ch >= 0) gain += ch;
    else loss -= ch;
  }
  gain /= period;
  loss /= period;
  out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i += 1) {
    const ch = values[i] - values[i - 1];
    const g = ch > 0 ? ch : 0;
    const l = ch < 0 ? -ch : 0;
    gain = (gain * (period - 1) + g) / period;
    loss = (loss * (period - 1) + l) / period;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function ema(values, period) {
  const out = Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((s, v) => s + v, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function macd(values, fast = 12, slow = 26, signal = 9) {
  const ef = ema(values, fast);
  const es = ema(values, slow);
  const line = values.map((_, i) => (ef[i] == null || es[i] == null ? null : ef[i] - es[i]));
  const compact = [];
  const indexMap = [];
  line.forEach((v, i) => {
    if (v != null) {
      compact.push(v);
      indexMap.push(i);
    }
  });
  const sigCompact = ema(compact, signal);
  const signalLine = Array(values.length).fill(null);
  const hist = Array(values.length).fill(null);
  sigCompact.forEach((v, j) => {
    if (v == null) return;
    const i = indexMap[j];
    signalLine[i] = v;
    hist[i] = line[i] - v;
  });
  return { line, signal: signalLine, hist };
}

export function maxDrawdown(equity) {
  let peak = equity[0] || 0;
  let maxDd = 0;
  for (const v of equity) {
    if (v > peak) peak = v;
    if (peak > 0) maxDd = Math.min(maxDd, v / peak - 1);
  }
  return maxDd;
}

export function sharpe(returns, periodsPerYear = 252) {
  if (!returns.length) return null;
  const mean = returns.reduce((s, v) => s + v, 0) / returns.length;
  const variance =
    returns.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, returns.length - 1);
  const sd = Math.sqrt(variance);
  if (!(sd > 0)) return null;
  return (mean / sd) * Math.sqrt(periodsPerYear);
}

export const DELIVERY_COSTS = {
  brokeragePct: 0,
  brokerageFlat: 0,
  sttBuy: 0.001,
  sttSell: 0.001,
  stampBuy: 0.00015,
  exchange: 0.0000307,
  sebi: 0.000001,
  gst: 0.18,
  slippage: 0.0005,
};

export function tradeCost(side, value, costs = DELIVERY_COSTS) {
  const v = Math.abs(Number(value));
  const brokerage = Math.max(costs.brokerageFlat || 0, v * (costs.brokeragePct || 0));
  const stt = v * (side === "buy" ? costs.sttBuy : costs.sttSell);
  const stamp = side === "buy" ? v * costs.stampBuy : 0;
  const exchange = v * costs.exchange;
  const sebi = v * costs.sebi;
  const gst = (brokerage + exchange + sebi) * costs.gst;
  const slip = v * costs.slippage;
  const total = brokerage + stt + stamp + exchange + sebi + gst + slip;
  return { brokerage, stt, stamp, exchange, sebi, gst, slip, total };
}

export function last(arr) {
  for (let i = arr.length - 1; i >= 0; i -= 1) {
    if (arr[i] != null && Number.isFinite(arr[i])) return arr[i];
  }
  return null;
}

export function technicalSnapshot(closes) {
  if (!closes || closes.length < 30) return null;
  const price = closes[closes.length - 1];
  const ma50 = last(sma(closes, Math.min(50, closes.length)));
  const ma200 = closes.length >= 200 ? last(sma(closes, 200)) : null;
  const rsi14 = last(rsi(closes, 14));
  const m = macd(closes);
  const window = closes.slice(-252);
  const high52 = Math.max(...window);
  const low52 = Math.min(...window);
  const rets = [];
  for (let i = 1; i < window.length; i += 1) rets.push(window[i] / window[i - 1] - 1);
  const vol = rets.length
    ? Math.sqrt(rets.reduce((s, v) => s + v * v, 0) / rets.length) * Math.sqrt(252)
    : null;
  let peak = closes[0];
  let dd = 0;
  for (const c of closes) {
    if (c > peak) peak = c;
    dd = Math.min(dd, c / peak - 1);
  }
  let trend = "Sideways";
  if (ma50 != null && ma200 != null) {
    if (price > ma50 && ma50 > ma200) trend = "Uptrend";
    else if (price < ma50 && ma50 < ma200) trend = "Downtrend";
  } else if (ma50 != null) {
    trend = price >= ma50 ? "Above 50-day average" : "Below 50-day average";
  }
  return {
    price,
    ma50,
    ma200,
    rsi14,
    macd: last(m.line),
    macdSignal: last(m.signal),
    macdHist: last(m.hist),
    high52,
    low52,
    volatility: vol,
    drawdown: dd,
    trend,
  };
}

export function compositeScore(tech, mood = "Neutral") {
  if (!tech) return { score: null, verdict: "Watch", reasons: ["Not enough price history."] };
  const reasons = [];
  let score = 50;
  if (tech.trend === "Uptrend") {
    score += 18;
    reasons.push("Price is above the 50-day average and the 50-day is above the 200-day.");
  } else if (tech.trend === "Downtrend") {
    score -= 18;
    reasons.push("Price is below the 50-day average and the 50-day is below the 200-day.");
  } else {
    reasons.push("Trend is mixed.");
  }
  if (tech.rsi14 != null) {
    if (tech.rsi14 >= 45 && tech.rsi14 <= 65) {
      score += 8;
      reasons.push(`RSI ${tech.rsi14.toFixed(1)} is in a calm zone.`);
    } else if (tech.rsi14 > 75) {
      score -= 10;
      reasons.push(`RSI ${tech.rsi14.toFixed(1)} is stretched.`);
    } else if (tech.rsi14 < 30) {
      score -= 4;
      reasons.push(`RSI ${tech.rsi14.toFixed(1)} is weak.`);
    }
  }
  if (tech.macdHist != null) {
    if (tech.macdHist > 0) {
      score += 8;
      reasons.push("MACD histogram is positive.");
    } else {
      score -= 6;
      reasons.push("MACD histogram is negative.");
    }
  }
  if (tech.drawdown != null && tech.drawdown < -0.35) {
    score -= 10;
    reasons.push("Drawdown from the peak is deeper than 35%.");
  }
  if (tech.volatility != null && tech.volatility > 0.45) {
    score -= 8;
    reasons.push("Recent volatility is high.");
  }
  if (mood === "Risk-Off") {
    score -= 8;
    reasons.push("Market mood is Risk-Off, so the score is marked down.");
  } else if (mood === "Risk-On") {
    score += 4;
    reasons.push("Market mood is Risk-On.");
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  let verdict = "Watch";
  if (score >= 68) verdict = "Strong";
  else if (score <= 40) verdict = "Avoid";
  reasons.push("This is a research aid, not investment advice. Fundamentals are shown only when a permitted source has them.");
  return { score, verdict, reasons };
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function formatINR(n, digits = 0) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(v);
}

export function formatCompactINR(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  const sign = v < 0 ? "-" : "";
  const abs = Math.abs(v);
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} crore`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} lakh`;
  return formatINR(v, 0);
}
