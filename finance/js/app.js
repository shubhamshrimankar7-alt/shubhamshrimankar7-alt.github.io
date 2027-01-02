import {
  amortization,
  cagr,
  compositeScore,
  emi,
  formatCompactINR,
  formatINR,
  positionSize,
  principalFromEmi,
  technicalSnapshot,
  tenureFromEmi,
  yearlySchedule,
} from "./calc.js";
import { affectedNames, tagHeadline } from "./news.js";

function formatIst(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date) + " IST";
}

const STORE_KEY = "financehq.v1";
const CACHE_KEY = "financehq.market.v1";
const PAPER_START = 500000;

const LINKS = [
  ["home", "Home"],
  ["budget", "Budget"],
  ["funds", "Funds"],
  ["research", "Research"],
  ["news", "News"],
  ["macro", "Macro"],
  ["mood", "Mood"],
  ["paper", "Paper"],
  ["checklist", "Checklist"],
  ["journal", "Journal"],
  ["risk", "Position size"],
  ["emi", "EMI"],
  ["networth", "Net worth"],
  ["backtest", "Backtest"],
  ["report", "Report card"],
  ["status", "Data status"],
  ["settings", "Settings"],
];

const TIPS = {
  RSI: "RSI is a 0–100 momentum reading. Above 70 can mean a sharp rise. Below 30 can mean a sharp fall.",
  MACD: "MACD compares a fast and a slow average. A positive histogram means recent momentum is up.",
  DMA: "DMA means daily moving average. The 50-day and 200-day lines show the short and long trend.",
  "P/E": "P/E is price divided by earnings. A high P/E can mean the stock is expensive versus its profit.",
  "P/B": "P/B is price divided by book value.",
  ROE: "ROE is profit compared with shareholder money.",
  CAGR: "CAGR is the average yearly growth rate.",
  XIRR: "XIRR is the yearly return when money went in on different dates.",
  EMI: "EMI is the fixed monthly loan payment.",
  NAV: "NAV is the mutual fund price for one unit.",
  SIP: "SIP is a fixed amount invested on a regular date.",
  VIX: "VIX is a fear gauge. A high VIX means the market expects bigger swings.",
  drawdown: "Drawdown is the fall from the latest peak.",
  mood: "Market mood is a simple Risk-On, Neutral, or Risk-Off reading from trend, breadth, crude and the rupee.",
};

const SECTOR_LINKS = {
  OMC: "Crude up usually hurts oil marketing companies because input costs rise.",
  Paint: "Crude up can squeeze paint makers because many inputs come from oil.",
  Aviation: "Crude up and a weaker rupee usually raise airline costs.",
  Energy: "Crude moves feed straight into energy producers and users.",
  Bank: "Higher rates can help bank margins and can slow loan demand.",
  Realty: "Higher rates usually hurt realty because home loans get costlier.",
  IT: "A weaker rupee can help IT exporters. A stronger rupee can hurt them.",
  Pharma: "A weaker rupee can help export-heavy pharma firms.",
  Auto: "Higher rates can slow vehicle loans.",
  Finance: "Rate changes affect lenders and their funding cost.",
  FMCG: "Inflation can squeeze household budgets and volume growth.",
  Cement: "Realty and infrastructure demand drive cement.",
  Metal: "Global growth and geopolitics often move metal prices.",
  Power: "Power demand follows the broader economy.",
  Telecom: "Telecom is less tied to crude and more to pricing and data use.",
  "Capital Goods": "Capex cycles and government spending matter here.",
};

const state = {
  route: "home",
  market: {},
  user: loadUser(),
  tourStep: 0,
};

function loadUser() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || "null") || defaultUser();
  } catch {
    return defaultUser();
  }
}

function defaultUser() {
  return {
    pinHash: "",
    tourDone: false,
    lastBackup: "",
    profile: { age: "", horizon: "10", risk: "moderate", savingsTarget: 20 },
    budgetMonths: {},
    funds: [],
    prices: {},
    paper: { cash: PAPER_START, startCash: PAPER_START, positions: [], trades: [], startedAt: new Date().toISOString(), overrides: [] },
    checklist: { answers: {}, done: false },
    journal: [],
    assets: [],
    liabilities: [],
    networthHistory: [],
    emis: [],
  };
}

function saveUser() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state.user));
}

function $(sel, root = document) {
  return root.querySelector(sel);
}

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function tip(label) {
  const text = TIPS[label] || label;
  return `<button class="help" type="button" title="${esc(text)}" aria-label="${esc(text)}">?</button>`;
}

function go(route) {
  state.route = route;
  location.hash = route;
  render();
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function fetchJson(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(path);
  return res.json();
}

async function loadMarket() {
  const files = ["status", "macro", "mood", "navs", "nav-history", "news", "backtests", "quality", "mf-seed", "watchlist", "backtest-history", "quotes"];
  const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
  const next = { ...cached };
  await Promise.all(files.map(async (name) => {
    try {
      next[name] = await fetchJson(`data/${name}.json`);
    } catch {
      if (!next[name]) next[name] = null;
    }
  }));
  state.market = next;
  localStorage.setItem(CACHE_KEY, JSON.stringify(next));
}

function seedFunds() {
  if (state.user.funds.length) return;
  const seed = state.market["mf-seed"]?.funds || [];
  state.user.funds = seed.map((f) => ({
    ...f,
    invested: "",
    current: "",
    sip: "",
    example: true,
  }));
  saveUser();
}

function monthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function currentBudget() {
  const key = monthKey();
  if (!state.user.budgetMonths[key]) {
    state.user.budgetMonths[key] = {
      income: "",
      savingsTarget: state.user.profile.savingsTarget || 20,
      categories: {
        Rent: { budget: "", actual: "" },
        Food: { budget: "", actual: "" },
        EMI: { budget: "", actual: "" },
        Transport: { budget: "", actual: "" },
        Other: { budget: "", actual: "" },
      },
      investments: "",
    };
  }
  return state.user.budgetMonths[key];
}

function budgetStats(month = currentBudget()) {
  const income = Number(month.income || 0);
  const expenses = Object.values(month.categories || {}).reduce((s, c) => s + Number(c.actual || 0), 0);
  const investments = Number(month.investments || 0);
  const saved = income - expenses;
  const savingsRate = income > 0 ? (saved / income) * 100 : null;
  const emi = Number(month.categories?.EMI?.actual || 0);
  const alerts = [];
  if (income && expenses > income) alerts.push("Expenses are higher than income this month.");
  if (savingsRate != null && savingsRate < Number(month.savingsTarget || 20)) alerts.push("Savings rate is below your target.");
  if (income && emi / income > 0.4) alerts.push("EMI is above 40% of income.");
  for (const [name, cat] of Object.entries(month.categories || {})) {
    if (Number(cat.budget) > 0 && Number(cat.actual) > Number(cat.budget)) alerts.push(`${name} is over budget.`);
  }
  let health = 70;
  if (savingsRate != null) health = Math.max(0, Math.min(100, Math.round(40 + savingsRate)));
  if (alerts.length) health = Math.max(0, health - alerts.length * 8);
  return { income, expenses, investments, saved, savingsRate, alerts, health, emi };
}

function fundRows() {
  const navs = Object.fromEntries((state.market.navs?.funds || []).map((f) => [f.schemeCode, f]));
  return state.user.funds.map((f) => {
    const live = navs[f.schemeCode];
    const current = Number(f.current || 0);
    const invested = Number(f.invested || 0);
    return { ...f, nav: live?.nav, navDate: live?.navDate, current, invested, gain: current - invested };
  });
}

function portfolioHealth() {
  const rows = fundRows().filter((f) => f.current > 0 || f.invested > 0);
  const reasons = [];
  if (!rows.length) {
    return { score: null, reasons: ["Add invested or current values to score the portfolio."], split: suggestedSplit() };
  }
  const total = rows.reduce((s, f) => s + (f.current || f.invested), 0) || 1;
  const weights = rows.map((f) => ({ ...f, w: (f.current || f.invested) / total }));
  const cats = new Set(weights.map((f) => f.category));
  let score = 40;
  if (cats.size >= 4) { score += 20; reasons.push("Holdings cover several categories."); }
  else reasons.push("Add more categories if you want a wider mix.");
  const smallMid = weights.filter((f) => /small|mid/i.test(f.category)).reduce((s, f) => s + f.w, 0);
  if (smallMid > 0.45) { score -= 12; reasons.push("Small and mid cap funds are a large share of the portfolio."); }
  else { score += 10; reasons.push("Small and mid cap share is not extreme."); }
  const top = Math.max(...weights.map((f) => f.w));
  if (top > 0.4) { score -= 10; reasons.push("One fund is more than 40% of the portfolio."); }
  else { score += 10; reasons.push("No single fund dominates the portfolio."); }
  const indexish = weights.filter((f) => /index|large/i.test(f.category)).reduce((s, f) => s + f.w, 0);
  if (indexish > 0.7) reasons.push("Large-cap and index funds overlap, so diversification is lower than the fund count suggests.");
  else { score += 8; reasons.push("Category mix is not only large-cap funds."); }
  return { score: Math.max(0, Math.min(100, score)), reasons, split: suggestedSplit(), smallMid, top };
}

function suggestedSplit() {
  const age = Number(state.user.profile.age || 30);
  const horizon = Number(state.user.profile.horizon || 10);
  const risk = state.user.profile.risk || "moderate";
  let equity = 60;
  if (age < 35) equity += 10;
  if (age > 50) equity -= 15;
  if (horizon >= 10) equity += 5;
  if (horizon < 5) equity -= 15;
  if (risk === "low") equity -= 15;
  if (risk === "high") equity += 10;
  const mood = state.market.mood?.label || "Neutral";
  const reasons = [
    `Age ${state.user.profile.age || "not set, using 30"}, horizon ${horizon} years, risk ${risk}.`,
  ];
  if (mood === "Risk-Off") {
    equity -= 10;
    reasons.push("Market mood is Risk-Off, so the equity share is marked down by 10 points.");
  } else if (mood === "Risk-On") {
    equity += 5;
    reasons.push("Market mood is Risk-On, so the equity share is marked up by 5 points.");
  } else {
    reasons.push("Market mood is Neutral, so the base split is unchanged.");
  }
  const brent = state.market.macro?.brent;
  if (brent?.points?.length > 3) {
    const ch = brent.latest / brent.points.at(-4)[1] - 1;
    if (ch > 0.08) {
      equity -= 3;
      reasons.push("Brent is up more than 8% over about three months, so the equity share is trimmed a little.");
    }
  }
  equity = Math.max(30, Math.min(85, equity));
  return {
    equity,
    debt: 100 - equity,
    reasons,
  };
}

function paperValue() {
  const paper = state.user.paper;
  let value = Number(paper.cash || 0);
  for (const pos of paper.positions || []) {
    value += pos.qty * latestPrice(pos.symbol, pos.kind);
  }
  return value;
}

function latestPrice(symbol, kind) {
  if (kind === "fund") {
    const hist = state.market["nav-history"]?.funds?.[symbol]?.points;
    if (hist?.length) return hist.at(-1)[1];
    const nav = (state.market.navs?.funds || []).find((f) => f.schemeCode === symbol);
    return nav?.nav || 0;
  }
  const series = state.user.prices[symbol];
  return series?.length ? series.at(-1)[1] : 0;
}

function researchRows() {
  const mood = state.market.mood?.label || "Neutral";
  const rows = [];
  for (const fund of state.market.navs?.funds || []) {
    const pts = state.market["nav-history"]?.funds?.[fund.schemeCode]?.points || [];
    const closes = pts.map((p) => p[1]);
    const tech = technicalSnapshot(closes);
    const scored = compositeScore(tech, mood);
    rows.push({
      id: fund.schemeCode,
      kind: "fund",
      name: fund.name,
      sector: fund.category,
      price: fund.nav,
      asOf: fund.navDate,
      tech,
      ...scored,
    });
  }
  for (const stock of state.market.watchlist?.symbols || []) {
    const series = state.user.prices[stock.symbol] || [];
    const tech = technicalSnapshot(series.map((p) => p[1]));
    const scored = tech ? compositeScore(tech, mood) : { score: null, verdict: "Watch", reasons: ["Import a price CSV to score this stock."] };
    rows.push({
      id: stock.symbol,
      kind: "stock",
      name: stock.name,
      sector: stock.sector,
      price: series.at(-1)?.[1] || null,
      asOf: series.at(-1)?.[0] || "",
      tech,
      ...scored,
    });
  }
  return rows.sort((a, b) => (b.score || -1) - (a.score || -1));
}

function whatThisMeans() {
  const bits = [];
  const mood = state.market.mood?.label || "Neutral";
  bits.push(`Market mood is ${mood}.`);
  const brentQuote = (state.market.quotes?.quotes || []).find((q) => q.id === "brent");
  const brent = state.market.macro?.brent;
  if (brentQuote?.price != null) bits.push(`Delayed Brent is ${brentQuote.price} (${brentQuote.source || "source N/A"}, as of ${brentQuote.asOf || "N/A"}).`);
  else if (brent?.points?.length > 3) {
    const ch = (brent.latest / brent.points.at(-4)[1] - 1) * 100;
    if (ch > 5) bits.push(`The monthly Brent series is up about ${ch.toFixed(1)}% over recent months. That can pressure the rupee, inflation, oil marketers, paints and airlines.`);
    else if (ch < -5) bits.push(`The monthly Brent series is down about ${Math.abs(ch).toFixed(1)}%. That can ease cost pressure for oil users.`);
    else bits.push("The monthly Brent series has been fairly steady over recent months.");
  }
  const fxQuote = (state.market.quotes?.quotes || []).find((q) => q.id === "usdinr");
  const fx = state.market.macro?.usdinr;
  if (fxQuote?.price != null) bits.push(`Delayed USD/INR is ${fxQuote.price} (${fxQuote.source || "source N/A"}, as of ${fxQuote.asOf || "N/A"}). A weaker rupee can help exporters and hurt importers.`);
  else if (fx?.latest) bits.push(`USD/INR is ${fx.latest}. A weaker rupee can help exporters and hurt importers.`);
  bits.push("Rates matter most for banks and realty. This box is a rule-based reading, not a forecast.");
  return bits.join(" ");
}

function drawChart(canvas, points, color = "#3ecfbf") {
  if (!canvas || !points?.length) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width = canvas.clientWidth * 2;
  const h = canvas.height = 440;
  ctx.clearRect(0, 0, w, h);
  const ys = points.map((p) => p[1]);
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  points.forEach((p, i) => {
    const x = (i / Math.max(1, points.length - 1)) * (w - 16) + 8;
    const y = h - 12 - ((p[1] - min) / Math.max(1e-9, max - min)) * (h - 24);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function banners() {
  const out = [];
  const last = state.user.lastBackup ? new Date(state.user.lastBackup) : null;
  const days = last ? (Date.now() - last.getTime()) / 86400000 : 999;
  if (days > 30) {
    out.push(`<div class="banner warn">Back up your data this month. Use Settings → Backup. Last backup: ${last ? last.toLocaleDateString("en-IN") : "never"}.</div>`);
  }
  const health = state.market.backtests?.modelHealth;
  if (health?.warning && (state.route === "research" || state.route === "home" || state.route === "backtest")) {
    out.push(`<div class="banner bad">Model health warning: ${esc(health.summary)} <a href="#backtest">Open backtest</a></div>`);
  }
  const alerts = budgetStats().alerts;
  if (alerts.length && state.route === "home") {
    out.push(`<div class="banner warn">${esc(alerts[0])} <a href="#budget">Open budget</a></div>`);
  }
  return out.join("");
}

function navHtml() {
  const side = LINKS.map(([id, label]) => `<button class="side-link ${state.route === id ? "active" : ""}" data-go="${id}" type="button">${label}</button>`).join("");
  $("#side-links").innerHTML = side;
  const tabs = [["home", "Home"], ["budget", "Money"], ["funds", "Funds"], ["research", "Markets"], ["more", "More"]];
  $("#bottom-nav").innerHTML = tabs.map(([id, label]) => `<button class="${state.route === id || (id === "more" && !["home", "budget", "funds", "research"].includes(state.route)) ? "active" : ""}" data-go="${id}" type="button">${label}</button>`).join("");
}

function morePage() {
  const items = LINKS.filter(([id]) => !["home", "budget", "funds", "research"].includes(id));
  return `<section class="card"><h2>More</h2><div class="more-list">${items.map(([id, label]) => `<button class="btn secondary" data-go="${id}" type="button">${label}</button>`).join("")}</div></section>`;
}

function quoteBlock(id) {
  const row = (state.market.quotes?.quotes || []).find((q) => q.id === id);
  if (!row || row.price == null) return null;
  return {
    latest: row.price,
    asOf: `${row.source || "Yahoo Finance"} · as of ${row.asOf || "N/A"} · delayed`,
  };
}

function homePage() {
  const mood = state.market.mood || {};
  const macro = state.market.macro || {};
  const news = (state.market.news?.items || []).slice(0, 6);
  const health = portfolioHealth();
  const budget = budgetStats();
  const ideas = researchRows().filter((r) => r.score != null).slice(0, 5);
  const paperPnl = paperValue() - Number(state.user.paper.startCash || PAPER_START);
  const model = state.market.backtests?.modelHealth || {};
  const macroCards = [
    ["Brent", quoteBlock("brent") || macro.brent, "#macro"],
    ["Gas", macro.gas, "#macro"],
    ["USD/INR", quoteBlock("usdinr") || macro.usdinr, "#macro"],
    ["Gold", quoteBlock("gold") || macro.gold, "#macro"],
    ["India 10Y", null, "#macro"],
    ["India VIX", quoteBlock("vix"), "#macro"],
    ["Nifty 50", quoteBlock("nifty"), "#macro"],
    ["FII/DII", null, "#macro"],
  ];
  return `
    <h2>Command center</h2>
    <section class="grid cards">
      <article class="card linkish" data-go="mood"><h3>Market mood ${tip("mood")}</h3><div class="kpi">${esc(mood.label || "—")}</div><p class="small muted">As of ${esc(mood.asOf || "—")}</p></article>
      <article class="card linkish" data-go="funds"><h3>Fund health</h3><div class="kpi">${health.score ?? "—"}</div><p class="small muted">Suggested equity ${health.split.equity}% · <a href="#funds">See split</a></p></article>
      <article class="card linkish" data-go="paper"><h3>Paper P&amp;L</h3><div class="kpi">${formatINR(paperPnl)}</div><p class="small muted">Value ${formatINR(paperValue())} · <a href="#paper">Open paper book</a></p></article>
      <article class="card linkish" data-go="budget"><h3>Budget health</h3><div class="kpi">${budget.income ? budget.health : "—"}</div><p class="small muted">${budget.income ? `Savings rate ${budget.savingsRate.toFixed(1)}%` : "Add this month's income to start"}</p></article>
      <article class="card linkish" data-go="backtest"><h3>Model health</h3><div class="kpi">${model.warning ? "Check" : "OK"}</div><p class="small muted">${esc(model.summary || "Backtest not run yet.")}</p></article>
      <article class="card linkish" data-go="networth"><h3>Net worth</h3><div class="kpi">${formatCompactINR(netWorth())}</div><p class="small muted"><a href="#report">Monthly report</a></p></article>
    </section>
    <section class="card" style="margin-top:12px">
      <div class="row"><h3>Key macro</h3><a href="#macro">Macro detail</a></div>
      <div class="grid cards">
        ${macroCards.map(([name, block]) => `<div><div class="small muted">${name}</div><strong>${block?.latest ?? "Unavailable"}</strong><div class="small muted">${esc(block?.asOf || "No permitted source")}</div></div>`).join("")}
      </div>
    </section>
    <section class="card" style="margin-top:12px">
      <div class="row"><h3>What this means</h3><a href="#macro">Why</a></div>
      <p>${esc(whatThisMeans())}</p>
    </section>
    <section class="card" style="margin-top:12px">
      <div class="row"><h3>News</h3><a href="#news">All headlines</a></div>
      <div class="news-strip">${news.length ? news.map((n) => `<div><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.headline)}</a><div class="small muted">${esc(n.source)} · ${esc(n.region)} · <a href="#news/${encodeURIComponent(n.link)}">Impact</a></div></div>`).join("") : `<div class="empty">No headlines yet. The daily update fills this strip. If a source fails, the last good list stays.</div>`}</div>
    </section>
    <section class="card" style="margin-top:12px">
      <div class="row"><h3>Top ideas by score</h3><a href="#research">Research</a></div>
      ${ideas.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Score</th><th>Verdict</th></tr></thead><tbody>${ideas.map((r) => `<tr><td><a href="#research/${esc(r.id)}">${esc(r.name)}</a></td><td>${r.score}</td><td>${esc(r.verdict)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Scores appear after fund NAVs load. Import stock prices to score the watchlist.</div>`}
      <p class="small muted">Research aid only. Not investment advice.</p>
    </section>
    <section class="card" style="margin-top:12px">
      <h3>Budget alerts</h3>
      ${budget.alerts.length ? `<ul>${budget.alerts.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : `<p class="muted">No budget alerts. <a href="#budget">Add this month's income</a> to start.</p>`}
    </section>`;
}

function netWorth() {
  const assets = state.user.assets.reduce((s, a) => s + Number(a.value || 0), 0);
  const funds = fundRows().reduce((s, f) => s + Number(f.current || 0), 0);
  const liab = state.user.liabilities.reduce((s, a) => s + Number(a.value || 0), 0);
  return assets + funds - liab;
}

function budgetPage() {
  const month = currentBudget();
  const stats = budgetStats(month);
  const history = Object.entries(state.user.budgetMonths).sort();
  return `<section class="card stack">
    <h2>Monthly budget</h2>
    <p class="muted">Enter salary and spending. Alerts show up here and on Home.</p>
    <label>Monthly income <input id="b-income" type="number" value="${esc(month.income)}"></label>
    <label>Savings-rate target % <input id="b-target" type="number" value="${esc(month.savingsTarget)}"></label>
    <label>Investments this month <input id="b-invest" type="number" value="${esc(month.investments)}"></label>
    ${Object.entries(month.categories).map(([name, cat]) => `<div class="grid two"><label>${esc(name)} budget <input data-budget="${esc(name)}" type="number" value="${esc(cat.budget)}"></label><label>${esc(name)} actual <input data-actual="${esc(name)}" type="number" value="${esc(cat.actual)}"></label></div>`).join("")}
    <button class="btn" id="save-budget" type="button">Save month</button>
    <div class="kpi">${stats.savingsRate == null ? "—" : stats.savingsRate.toFixed(1) + "%"}</div>
    <p>Saved ${formatINR(stats.saved)} · Health ${stats.health}</p>
    ${stats.alerts.map((a) => `<div class="banner warn">${esc(a)}</div>`).join("")}
    <h3>History</h3>
    ${history.length ? `<table><thead><tr><th>Month</th><th>Income</th><th>Spend</th></tr></thead><tbody>${history.map(([k, m]) => `<tr><td>${k}</td><td>${formatINR(m.income || 0)}</td><td>${formatINR(Object.values(m.categories || {}).reduce((s, c) => s + Number(c.actual || 0), 0))}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No earlier months yet.</div>`}
    <p><a href="#report">See this in the monthly report</a> · <a href="#networth">Net worth</a></p>
  </section>`;
}

function fundsPage() {
  const rows = fundRows();
  const health = portfolioHealth();
  const split = health.split;
  return `<section class="stack">
    <article class="card">
      <h2>Mutual funds</h2>
      <p class="muted">Example funds use names and categories only. Amounts start blank. Latest NAV ${tip("NAV")} comes from AMFI when the daily update succeeds.</p>
      <div class="kpi">${health.score ?? "—"}</div>
      <p>Portfolio health. Suggested equity ${split.equity}% / debt-like ${split.debt}%.</p>
      <ul>${split.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      <p class="small muted">Mood and macro change this split. <a href="#mood">Mood</a> · <a href="#macro">Macro</a></p>
      <ul>${health.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
    </article>
    <article class="card table-wrap">
      <table><thead><tr><th>Fund</th><th>Category</th><th>Invested</th><th>Current</th><th>SIP</th><th>NAV</th></tr></thead>
      <tbody>${rows.map((f, i) => `<tr>
        <td>${esc(f.name)}${f.example ? ' <span class="pill">Example</span>' : ""}</td>
        <td>${esc(f.category)}</td>
        <td><input data-fund="${i}" data-k="invested" type="number" value="${esc(f.invested || "")}"></td>
        <td><input data-fund="${i}" data-k="current" type="number" value="${esc(f.current || "")}"></td>
        <td><input data-fund="${i}" data-k="sip" type="number" value="${esc(f.sip || "")}"></td>
        <td>${f.nav ?? "—"}<div class="small muted">${esc(f.navDate || "")}</div></td>
      </tr>`).join("")}</tbody></table>
      <button class="btn" id="save-funds" type="button">Save holdings</button>
    </article>
    <article class="card">
      <h3>Current vs suggested</h3>
      <p>Suggested equity ${split.equity}%. Enter current values to compare your actual equity share.</p>
      <p><a href="#research">Open fund research scores</a> · <a href="#paper">Paper trade a fund</a></p>
    </article>
  </section>`;
}

function researchPage(id) {
  const rows = researchRows();
  if (id) {
    const row = rows.find((r) => r.id === id);
    if (!row) return `<section class="card"><p>Not found.</p></section>`;
    const news = (state.market.news?.items || []).filter((n) => {
      const tagged = tagHeadline(n.headline);
      return tagged.sectors.includes(row.sector) || tagged.themes.includes("markets");
    }).slice(0, 5);
    return `<section class="card stack">
      <p><a href="#research">Back to research</a></p>
      <h2>${esc(row.name)}</h2>
      <div class="kpi">${row.score ?? "—"} · ${esc(row.verdict)}</div>
      <p>Price ${row.price ?? "—"} · as of ${esc(row.asOf || "—")}</p>
      <p>Trend ${esc(row.tech?.trend || "—")} · RSI ${tip("RSI")} ${row.tech?.rsi14?.toFixed?.(1) ?? "—"} · 50 DMA ${tip("DMA")} ${row.tech?.ma50?.toFixed?.(2) ?? "—"} · 200 DMA ${row.tech?.ma200?.toFixed?.(2) ?? "—"}</p>
      <p>MACD ${tip("MACD")} ${row.tech?.macdHist?.toFixed?.(3) ?? "—"} · 52-week ${row.tech ? `${row.tech.low52.toFixed(2)} – ${row.tech.high52.toFixed(2)}` : "—"} · Drawdown ${tip("drawdown")} ${row.tech ? (row.tech.drawdown * 100).toFixed(1) + "%" : "—"}</p>
      <p>P/E ${tip("P/E")}, P/B ${tip("P/B")}, ROE ${tip("ROE")}: not available from a permitted free source.</p>
      <h3>Why this verdict</h3>
      <ul>${(row.reasons || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      <h3>Sector link</h3>
      <p>${esc(SECTOR_LINKS[row.sector] || "This category can still move with market mood, rates and the rupee.")}</p>
      <p>Current mood: <a href="#mood">${esc(state.market.mood?.label || "—")}</a>. Macro: <a href="#macro">crude, rupee, gold</a>.</p>
      <h3>Related headlines</h3>
      ${news.length ? news.map((n) => `<p><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.headline)}</a></p>`).join("") : `<p class="muted">No tagged headline right now.</p>`}
      <p class="small muted">Research aid, not investment advice.</p>
      <canvas class="chart" id="price-chart"></canvas>
    </section>`;
  }
  return `<section class="card stack">
    <h2>Research</h2>
    <p class="muted">Scores use trend, RSI, MACD, drawdown and mood. Stock prices are not stored on the public site. Import a CSV you are allowed to use: symbol,date,close.</p>
    <label>Import price CSV <input id="price-file" type="file" accept=".csv,text/csv"></label>
    <label>Filter <input id="research-filter" placeholder="Name or sector"></label>
    <div class="table-wrap"><table><thead><tr><th>Name</th><th>Sector</th><th>Score</th><th>Verdict</th><th>Price</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td><a href="#research/${esc(r.id)}">${esc(r.name)}</a></td><td>${esc(r.sector)}</td><td>${r.score ?? "—"}</td><td>${esc(r.verdict)}</td><td>${r.price ?? "—"}</td></tr>`).join("")}</tbody></table></div>
    <p><a href="#backtest">See whether these verdicts held up</a> · <a href="#checklist">Pre-trade checklist</a></p>
  </section>`;
}

function newsPage(link) {
  const items = state.market.news?.items || [];
  if (link) {
    const item = items.find((n) => n.link === link);
    if (!item) return `<section class="card"><p>Headline not found.</p></section>`;
    const hit = affectedNames(item, state.user.funds, state.market.watchlist?.symbols || []);
    return `<section class="card stack">
      <p><a href="#news">Back to news</a></p>
      <h2>${esc(item.headline)}</h2>
      <p class="muted">${esc(item.source)} · ${esc(item.time)}</p>
      <p><a href="${esc(item.link)}" target="_blank" rel="noopener">Open the source</a></p>
      <p>Themes: ${hit.themes.join(", ") || "none tagged"}</p>
      <p>Sectors: ${hit.sectors.map((s) => `<a href="#research">${esc(s)}</a>`).join(", ") || "none tagged"}</p>
      <h3>Your funds that may be affected</h3>
      <p>${hit.funds.map((f) => esc(f.name)).join(", ") || "None tagged."}</p>
      <h3>Watchlist stocks that may be affected</h3>
      <p>${hit.stocks.map((s) => `<a href="#research/${esc(s.symbol)}">${esc(s.symbol)}</a>`).join(", ") || "None tagged."}</p>
      <p>Mood now: <a href="#mood">${esc(state.market.mood?.label || "—")}</a></p>
    </section>`;
  }
  return `<section class="card stack">
    <h2>News</h2>
    <p class="muted">Headlines only. Open a story to see affected sectors, funds and watchlist names. As of ${esc(state.market.news?.asOf || "—")}.</p>
    ${items.length ? items.map((n) => `<article><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.headline)}</a><div class="small muted">${esc(n.source)} · ${esc(n.region)} · <a href="#news/${encodeURIComponent(n.link)}">What it may affect</a></div></article>`).join("") : `<div class="empty">No headlines stored yet.</div>`}
  </section>`;
}

function macroPage() {
  const macro = state.market.macro || {};
  const blocks = ["brent", "gas", "usdinr", "gold"].map((k) => macro[k]).filter(Boolean);
  const delayed = state.market.quotes?.quotes || [];
  return `<section class="stack">
    <article class="card"><h2>India macro</h2><p>${esc(whatThisMeans())}</p><p>Mood: <a href="#mood">${esc(state.market.mood?.label || "—")}</a></p><p class="small muted">${esc(state.market.quotes?.note || "Delayed prints, not live ticks.")}</p></article>
    <article class="card"><h3>Delayed market prints</h3><div class="grid cards">${delayed.map((q) => `<div><div class="small muted">${esc(q.label)}</div><strong>${q.price ?? "N/A"}</strong><div class="small muted">${esc(q.source || "N/A")} · as of ${esc(q.asOf || "N/A")} · delayed${q.stale ? " · previous print" : ""}</div></div>`).join("") || "<p>No delayed prints stored yet.</p>"}</div></article>
    ${blocks.map((b) => `<article class="card"><h3>${esc(b.name)} history</h3><div class="kpi">${b.latest}</div><p class="small muted">Older series, separate from the delayed print above. ${esc(b.unit)} · ${esc(b.asOf)} · ${esc(b.source)}</p><canvas class="chart" data-series="${esc(b.name)}"></canvas></article>`).join("")}
    <article class="card"><h3>Still not stored</h3><ul>${Object.entries(macro.unavailable || {}).filter(([k]) => !((k === "nifty" || k === "indiaVix") && (state.market.quotes?.quotes || []).some((q) => q.id === (k === "indiaVix" ? "vix" : k) && q.price != null))).map(([k, v]) => `<li><strong>${esc(k)}</strong>: ${esc(v)}</li>`).join("")}</ul></article>
    <article class="card"><h3>Sector impact</h3><ul>${Object.entries(SECTOR_LINKS).map(([k, v]) => `<li><strong>${esc(k)}</strong>: ${esc(v)}</li>`).join("")}</ul></article>
  </section>`;
}

function moodPage() {
  const mood = state.market.mood || {};
  return `<section class="card stack">
    <h2>Market mood</h2>
    <div class="kpi">${esc(mood.label || "—")}</div>
    <p>${esc(mood.note || "")}</p>
    <table><thead><tr><th>Component</th><th>Reading</th><th>Tilt</th></tr></thead>
    <tbody>${(mood.components || []).map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.value)}</td><td>${esc(c.tilt)}</td></tr>`).join("")}</tbody></table>
    <p>This reading feeds <a href="#funds">fund split</a>, <a href="#research">research scores</a> and the <a href="#checklist">checklist</a>.</p>
  </section>`;
}

function paperPage() {
  const paper = state.user.paper;
  const value = paperValue();
  const pnl = value - paper.startCash;
  const trades = paper.trades || [];
  const months = (Date.now() - new Date(paper.startedAt).getTime()) / (30 * 86400000);
  const closed = trades.filter((t) => t.side === "sell");
  return `<section class="stack">
    <article class="card">
      <h2>Paper trading</h2>
      <p class="muted">Virtual money only. Default capital is ₹5,00,000. A trade needs the checklist, unless you log an override.</p>
      <div class="kpi">${formatINR(value)}</div>
      <p>Cash ${formatINR(paper.cash)} · P&amp;L ${formatINR(pnl)}</p>
      <button class="btn secondary" id="reset-paper" type="button">Reset to ₹5,00,000</button>
    </article>
    <article class="card stack">
      <h3>Place a paper trade</h3>
      <label>Fund or symbol
        <select id="paper-symbol">
          ${(state.market.navs?.funds || []).map((f) => `<option value="fund:${esc(f.schemeCode)}">${esc(f.name)}</option>`).join("")}
          ${(state.market.watchlist?.symbols || []).map((s) => `<option value="stock:${esc(s.symbol)}">${esc(s.symbol)}</option>`).join("")}
        </select>
      </label>
      <label>Side <select id="paper-side"><option>buy</option><option>sell</option></select></label>
      <label>Quantity <input id="paper-qty" type="number" value="1"></label>
      <button class="btn" id="paper-go" type="button">Place paper trade</button>
      <p class="small"><a href="#checklist">Complete the checklist first</a></p>
    </article>
    <article class="card">
      <h3>Positions</h3>
      ${(paper.positions || []).length ? `<table><thead><tr><th>Name</th><th>Qty</th><th>Price</th></tr></thead><tbody>${paper.positions.map((p) => `<tr><td>${esc(p.symbol)}</td><td>${p.qty}</td><td>${latestPrice(p.symbol, p.kind)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No paper positions. Start with one small fund buy after the checklist.</div>`}
    </article>
    <article class="card">
      <h3>Graduation check</h3>
      <p>${months >= 3 && trades.length >= 30 && pnl > 0 ? "Rules are met on time, trade count and P&amp;L. Still treat this as practice." : "Stay on paper until you have 3 months, 30+ trades, and a positive result."}</p>
      <p>Trades logged: ${trades.length}. Months: ${months.toFixed(1)}.</p>
      <h3>History</h3>
      ${trades.length ? `<ul>${trades.slice().reverse().slice(0, 12).map((t) => `<li>${esc(t.time)} · ${esc(t.side)} ${esc(t.qty)} ${esc(t.symbol)} @ ${t.price}</li>`).join("")}</ul>` : `<p class="muted">No trades yet.</p>`}
    </article>
  </section>`;
}

const CHECKS = [
  ["trend", "Is the trend in my favour?"],
  ["score", "Is the research score at least Watch, not Avoid?"],
  ["news", "Have I checked news and event risk?"],
  ["size", "Is the position within 1–2% risk?"],
  ["stop", "Is a stop-loss set?"],
  ["rr", "Is reward at least twice the risk?"],
  ["mood", "Does market mood allow a new buy?"],
  ["revenge", "Am I calm, and not revenge trading?"],
];

function checklistPage() {
  const answers = state.user.checklist.answers || {};
  const allYes = CHECKS.every(([id]) => answers[id] === "yes");
  return `<section class="card stack">
    <h2>Trading checklist</h2>
    <p class="muted">Answer every question. GO means the paper trade may proceed. WAIT means stop.</p>
    ${CHECKS.map(([id, label]) => `<label>${esc(label)}
      <select data-check="${id}"><option value="">Choose</option><option value="yes" ${answers[id] === "yes" ? "selected" : ""}>Yes</option><option value="no" ${answers[id] === "no" ? "selected" : ""}>No</option></select>
    </label>`).join("")}
    <div class="kpi">${allYes ? "GO" : "WAIT"}</div>
    <p>Mood now: <a href="#mood">${esc(state.market.mood?.label || "—")}</a>. Size help: <a href="#risk">position size</a>.</p>
    <button class="btn secondary" id="save-check" type="button">Save checklist</button>
  </section>`;
}

function journalPage() {
  const rows = state.user.journal || [];
  const wins = rows.filter((r) => Number(r.pnl) > 0);
  const losses = rows.filter((r) => Number(r.pnl) < 0);
  const winRate = rows.length ? wins.length / rows.length : null;
  const avgWin = wins.length ? wins.reduce((s, r) => s + Number(r.pnl), 0) / wins.length : 0;
  const avgLoss = losses.length ? losses.reduce((s, r) => s + Number(r.pnl), 0) / losses.length : 0;
  return `<section class="stack">
    <article class="card stack">
      <h2>Trade journal</h2>
      <label>Symbol <input id="j-symbol"></label>
      <label>P&amp;L <input id="j-pnl" type="number"></label>
      <label>Reason <input id="j-reason"></label>
      <label>Emotion <input id="j-emotion" placeholder="Calm, FOMO, fear…"></label>
      <label>Screenshot note <input id="j-note" placeholder="What the chart showed"></label>
      <button class="btn" id="save-journal" type="button">Add entry</button>
    </article>
    <article class="card">
      <h3>Stats</h3>
      <p>Win rate ${winRate == null ? "—" : (winRate * 100).toFixed(0) + "%"} · Avg win ${formatINR(avgWin)} · Avg loss ${formatINR(avgLoss)}</p>
      <p>Expectancy ${rows.length ? formatINR(winRate * avgWin + (1 - winRate) * avgLoss) : "—"}</p>
      ${rows.length ? `<ul>${rows.slice().reverse().map((r) => `<li>${esc(r.symbol)} · ${formatINR(r.pnl)} · ${esc(r.emotion)} · ${esc(r.reason)}</li>`).join("")}</ul>` : `<div class="empty">No journal entries. After a paper trade, write why you took it.</div>`}
    </article>
  </section>`;
}

function riskPage() {
  return `<section class="card stack">
    <h2>Position size</h2>
    <p class="muted">Risk 1–2% of capital. Shares = risk amount ÷ (entry − stop).</p>
    <label>Capital <input id="r-cap" type="number" value="500000"></label>
    <label>Risk % <input id="r-risk" type="number" value="1"></label>
    <label>Entry <input id="r-entry" type="number" value="100"></label>
    <label>Stop <input id="r-stop" type="number" value="95"></label>
    <button class="btn" id="calc-risk" type="button">Calculate</button>
    <div id="risk-out" class="kpi">200 shares</div>
    <p><a href="#checklist">Use this in the checklist</a></p>
  </section>`;
}

function emiPage() {
  return `<section class="card stack">
    <h2>EMI calculator</h2>
    <div class="row">
      <button class="btn secondary" data-preset="home" type="button">Home</button>
      <button class="btn secondary" data-preset="car" type="button">Car</button>
      <button class="btn secondary" data-preset="personal" type="button">Personal</button>
      <button class="btn secondary" data-preset="edu" type="button">Education</button>
    </div>
    <label>Mode
      <select id="emi-mode"><option value="emi">EMI from loan</option><option value="tenure">Tenure from EMI</option><option value="amount">Loan from EMI</option></select>
    </label>
    <label>Principal ₹ <input id="emi-p" type="number" value="1000000"></label>
    <label>Rate % <input id="emi-r" type="number" value="9"></label>
    <label>Tenure months <input id="emi-n" type="number" value="240"></label>
    <label>EMI ₹ <input id="emi-e" type="number" value="8997"></label>
    <label>Extra monthly prepayment <input id="emi-extra" type="number" value="0"></label>
    <label>One-time prepayment <input id="emi-lump" type="number" value="0"></label>
    <label>Prepayment month <input id="emi-lump-m" type="number" value="12"></label>
    <label>Prepay effect <select id="emi-effect"><option value="tenure">Reduce tenure</option><option value="emi">Reduce EMI</option></select></label>
    <button class="btn" id="calc-emi" type="button">Calculate</button>
    <div id="emi-out"></div>
  </section>`;
}

function networthPage() {
  return `<section class="stack">
    <article class="card stack">
      <h2>Net worth</h2>
      <div class="kpi">${formatCompactINR(netWorth())}</div>
      <label>Asset name <input id="a-name"></label>
      <label>Asset value <input id="a-value" type="number"></label>
      <button class="btn secondary" id="add-asset" type="button">Add asset</button>
      <label>Liability name <input id="l-name"></label>
      <label>Liability value <input id="l-value" type="number"></label>
      <button class="btn secondary" id="add-liab" type="button">Add liability</button>
      <button class="btn" id="snap-nw" type="button">Save this month</button>
    </article>
    <article class="card">
      <h3>Assets</h3>
      <ul>${state.user.assets.map((a) => `<li>${esc(a.name)} · ${formatINR(a.value)}</li>`).join("") || "<li class='muted'>None yet. Fund current values are added automatically.</li>"}</ul>
      <h3>Liabilities</h3>
      <ul>${state.user.liabilities.map((a) => `<li>${esc(a.name)} · ${formatINR(a.value)}</li>`).join("") || "<li class='muted'>None yet.</li>"}</ul>
      <h3>Monthly trend</h3>
      <ul>${state.user.networthHistory.map((h) => `<li>${esc(h.month)} · ${formatINR(h.value)}</li>`).join("") || "<li class='muted'>Save a month to start the trend.</li>"}</ul>
    </article>
  </section>`;
}

function backtestPage() {
  const bt = state.market.backtests || {};
  const nifty = (bt.funds || []).find((f) => (f.name || "").includes("Nifty 50"));
  const oos = nifty?.outOfSample || {};
  return `<section class="stack">
    <article class="card">
      <h2>Backtest</h2>
      <p class="muted">${esc(bt.universe || "Waiting for the weekly backtest.")}</p>
      <p>Model health: ${esc(bt.modelHealth?.summary || "—")}</p>
      <p>Benchmark buy-and-hold CAGR ${tip("CAGR")} ${bt.benchmark?.cagr == null ? "—" : (bt.benchmark.cagr * 100).toFixed(1) + "%"} · max drawdown ${bt.benchmark ? (bt.benchmark.maxDrawdown * 100).toFixed(1) + "%" : "—"}</p>
    </article>
    <article class="card">
      <h3>Nifty 50 fund, out of sample</h3>
      <p>Buy and hold CAGR ${fmtPct(oos.buyHold?.cagr)} · Trend CAGR ${fmtPct(oos.trend?.cagr)} · RSI CAGR ${fmtPct(oos.rsi?.cagr)}</p>
      <p>Strong hit rate ${fmtPct(oos.verdict?.Strong?.hitRate)} · Avoid hit rate ${fmtPct(oos.verdict?.Avoid?.hitRate)}</p>
      <canvas class="chart" id="bt-chart"></canvas>
    </article>
    <article class="card">
      <h3>Your simple rule</h3>
      <p class="muted">This runs on the Nifty 50 fund NAV already stored. It buys when price is above the 50-day average and sells when it falls back below. Trades use the next day.</p>
      <button class="btn" id="run-local-bt" type="button">Run trend rule</button>
      <div id="local-bt"></div>
    </article>
    <article class="card">
      <h3>Limits</h3>
      <ul>${(bt.limitations || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <p><a href="#research">Research</a> · <a href="#paper">Paper rules</a></p>
    </article>
  </section>`;
}

function fmtPct(v) {
  return v == null ? "—" : `${(v * 100).toFixed(1)}%`;
}

function reportPage() {
  const b = budgetStats();
  const h = portfolioHealth();
  const pnl = paperValue() - state.user.paper.startCash;
  return `<section class="card stack" id="report-card">
    <h2>Monthly report card</h2>
    <p>${esc(monthKey())}</p>
    <p>Savings rate: ${b.savingsRate == null ? "—" : b.savingsRate.toFixed(1) + "%"}</p>
    <p>Budget health: ${b.health}</p>
    <p>Net worth: ${formatINR(netWorth())}</p>
    <p>Fund health: ${h.score ?? "—"}</p>
    <p>Paper P&amp;L: ${formatINR(pnl)}</p>
    <p>Mood: ${esc(state.market.mood?.label || "—")}</p>
    <p>Next month focus: ${b.alerts[0] || "Keep SIPs and the budget on track, and stay on paper trading."}</p>
    <button class="btn no-print" onclick="window.print()" type="button">Print or save PDF</button>
  </section>`;
}

function statusPage() {
  const status = state.market.status || {};
  const quality = state.market.quality || {};
  const newsSources = state.market.news?.sources || {};
  return `<section class="card stack">
    <h2>Data status</h2>
    <p>Last market update: ${esc(status.asOf || "—")}</p>
    <table><thead><tr><th>Source</th><th>OK</th><th>As of</th><th>Detail</th></tr></thead>
    <tbody>${Object.entries(status.sources || {}).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.ok ? "Yes" : "No"}</td><td>${esc(v.asOf || v.checkedAt || "")}</td><td>${esc(v.detail || v.error || "")}</td></tr>`).join("")}</tbody></table>
    <h3>News sources</h3>
    <ul>${Object.values(newsSources).map((s) => `<li>${esc(s.source)}: ${s.ok ? "ok" : esc(s.error)}</li>`).join("")}</ul>
    <h3>Data quality</h3>
    <p>${quality.issueCount ?? "—"} warnings · ${esc(quality.asOf || "")}</p>
    <ul>${(quality.issues || []).map((i) => `<li>${esc(i.level)} · ${esc(i.detail)}</li>`).join("")}</ul>
  </section>`;
}

function settingsPage() {
  const p = state.user.profile;
  return `<section class="card stack">
    <h2>Settings</h2>
    <label>Age <input id="p-age" type="number" value="${esc(p.age)}"></label>
    <label>Horizon years <input id="p-horizon" type="number" value="${esc(p.horizon)}"></label>
    <label>Risk <select id="p-risk"><option ${p.risk === "low" ? "selected" : ""}>low</option><option ${p.risk === "moderate" ? "selected" : ""}>moderate</option><option ${p.risk === "high" ? "selected" : ""}>high</option></select></label>
    <button class="btn" id="save-profile" type="button">Save profile</button>
    <label>Set or change PIN <input id="p-pin" type="password" inputmode="numeric"></label>
    <button class="btn secondary" id="save-pin" type="button">Save PIN</button>
    <button class="btn secondary" id="clear-pin" type="button">Remove PIN</button>
    <button class="btn" id="backup" type="button">Backup JSON</button>
    <label>Restore JSON <input id="restore" type="file" accept="application/json"></label>
    <button class="btn secondary" id="replay-tour" type="button">Show the tour again</button>
    <p class="muted">Personal numbers stay in this browser. They are not uploaded to GitHub.</p>
  </section>`;
}

function render() {
  const raw = (location.hash || "#home").slice(1);
  const [route, extra] = raw.split("/");
  state.route = route || "home";
  navHtml();
  const view = $("#view");
  const pages = {
    home: homePage,
    budget: budgetPage,
    funds: fundsPage,
    research: () => researchPage(extra),
    news: () => newsPage(extra ? decodeURIComponent(extra) : ""),
    macro: macroPage,
    mood: moodPage,
    paper: paperPage,
    checklist: checklistPage,
    journal: journalPage,
    risk: riskPage,
    emi: emiPage,
    networth: networthPage,
    backtest: backtestPage,
    report: reportPage,
    status: statusPage,
    settings: settingsPage,
    more: morePage,
  };
  view.innerHTML = (pages[state.route] || homePage)();
  $("#banners").innerHTML = banners();
  const moodAsOf = state.market.mood?.asOf || state.market.status?.asOf;
  $("#asof").textContent = moodAsOf ? `Market data as of ${formatIst(moodAsOf)}` : "Using last saved market data";
  bind();
  paintCharts();
  if (!state.user.tourDone) showTour();
}

function paintCharts() {
  const macro = state.market.macro || {};
  document.querySelectorAll("canvas[data-series]").forEach((canvas) => {
    const block = Object.values(macro).find((b) => b && b.name === canvas.dataset.series);
    if (block?.points) drawChart(canvas, block.points.slice(-60));
  });
  const bt = $("#bt-chart");
  const curve = state.market.backtests?.benchmark?.equity;
  if (bt && curve) drawChart(bt, curve);
  const price = $("#price-chart");
  if (price) {
    const id = (location.hash.split("/")[1] || "");
    const fund = state.market["nav-history"]?.funds?.[id]?.points;
    const stock = state.user.prices[id];
    drawChart(price, (fund || stock || []).slice(-120));
  }
}

function bind() {
  document.querySelectorAll("[data-go]").forEach((el) => el.addEventListener("click", () => go(el.dataset.go)));
  $("#save-budget")?.addEventListener("click", () => {
    const month = currentBudget();
    month.income = $("#b-income").value;
    month.savingsTarget = $("#b-target").value;
    month.investments = $("#b-invest").value;
    document.querySelectorAll("[data-budget]").forEach((el) => { month.categories[el.dataset.budget].budget = el.value; });
    document.querySelectorAll("[data-actual]").forEach((el) => { month.categories[el.dataset.actual].actual = el.value; });
    saveUser();
    render();
  });
  $("#save-funds")?.addEventListener("click", () => {
    document.querySelectorAll("[data-fund]").forEach((el) => {
      state.user.funds[Number(el.dataset.fund)][el.dataset.k] = el.value;
      state.user.funds[Number(el.dataset.fund)].example = false;
    });
    saveUser();
    render();
  });
  $("#price-file")?.addEventListener("change", async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    const text = await file.text();
    for (const line of text.split(/\r?\n/).slice(1)) {
      const [symbol, date, close] = line.split(",").map((x) => x.trim());
      if (!symbol || !date || !close) continue;
      state.user.prices[symbol] ||= [];
      state.user.prices[symbol].push([date, Number(close)]);
    }
    for (const symbol of Object.keys(state.user.prices)) {
      state.user.prices[symbol].sort((a, b) => a[0].localeCompare(b[0]));
    }
    saveUser();
    render();
  });
  $("#reset-paper")?.addEventListener("click", () => {
    state.user.paper = { cash: PAPER_START, startCash: PAPER_START, positions: [], trades: [], startedAt: new Date().toISOString(), overrides: [] };
    saveUser();
    render();
  });
  $("#paper-go")?.addEventListener("click", placePaper);
  $("#save-check")?.addEventListener("click", () => {
    document.querySelectorAll("[data-check]").forEach((el) => { state.user.checklist.answers[el.dataset.check] = el.value; });
    state.user.checklist.done = CHECKS.every(([id]) => state.user.checklist.answers[id] === "yes");
    saveUser();
    render();
  });
  $("#save-journal")?.addEventListener("click", () => {
    state.user.journal.push({
      symbol: $("#j-symbol").value,
      pnl: Number($("#j-pnl").value || 0),
      reason: $("#j-reason").value,
      emotion: $("#j-emotion").value,
      note: $("#j-note").value,
      time: new Date().toISOString(),
    });
    saveUser();
    render();
  });
  $("#calc-risk")?.addEventListener("click", () => {
    const out = positionSize({ capital: $("#r-cap").value, riskPct: $("#r-risk").value, entry: $("#r-entry").value, stop: $("#r-stop").value });
    $("#risk-out").textContent = `${out.shares} shares · risk ${formatINR(out.riskAmount)}`;
  });
  document.querySelectorAll("[data-preset]").forEach((btn) => btn.addEventListener("click", () => {
    const presets = { home: [5000000, 8.5, 240], car: [800000, 9.5, 60], personal: [300000, 14, 36], edu: [1000000, 10, 84] };
    const [p, r, n] = presets[btn.dataset.preset];
    $("#emi-p").value = p; $("#emi-r").value = r; $("#emi-n").value = n;
  }));
  $("#calc-emi")?.addEventListener("click", showEmi);
  $("#add-asset")?.addEventListener("click", () => {
    state.user.assets.push({ name: $("#a-name").value, value: Number($("#a-value").value || 0) });
    saveUser(); render();
  });
  $("#add-liab")?.addEventListener("click", () => {
    state.user.liabilities.push({ name: $("#l-name").value, value: Number($("#l-value").value || 0) });
    saveUser(); render();
  });
  $("#snap-nw")?.addEventListener("click", () => {
    state.user.networthHistory.push({ month: monthKey(), value: netWorth() });
    saveUser(); render();
  });
  $("#run-local-bt")?.addEventListener("click", runLocalBacktest);
  $("#save-profile")?.addEventListener("click", () => {
    state.user.profile = { age: $("#p-age").value, horizon: $("#p-horizon").value, risk: $("#p-risk").value, savingsTarget: state.user.profile.savingsTarget };
    saveUser(); render();
  });
  $("#save-pin")?.addEventListener("click", async () => {
    const pin = $("#p-pin").value.trim();
    if (pin.length < 4) return alert("Use at least 4 digits.");
    state.user.pinHash = await sha256(pin);
    saveUser();
    $("#lock-now").hidden = false;
    alert("PIN saved on this browser.");
  });
  $("#clear-pin")?.addEventListener("click", () => {
    state.user.pinHash = "";
    saveUser();
    $("#lock-now").hidden = true;
  });
  $("#backup")?.addEventListener("click", () => {
    state.user.lastBackup = new Date().toISOString();
    saveUser();
    const blob = new Blob([JSON.stringify(state.user, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `finance-hq-backup-${monthKey()}.json`;
    a.click();
  });
  $("#restore")?.addEventListener("change", async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    state.user = { ...defaultUser(), ...JSON.parse(await file.text()) };
    saveUser();
    render();
  });
  $("#replay-tour")?.addEventListener("click", () => {
    state.user.tourDone = false;
    state.tourStep = 0;
    saveUser();
    showTour();
  });
}

function placePaper() {
  const ready = CHECKS.every(([id]) => state.user.checklist.answers[id] === "yes");
  if (!ready) {
    const ok = confirm("Checklist is not GO. Override and log it?");
    if (!ok) { go("checklist"); return; }
    state.user.paper.overrides.push({ time: new Date().toISOString(), answers: { ...state.user.checklist.answers } });
  }
  const [kind, symbol] = $("#paper-symbol").value.split(":");
  const side = $("#paper-side").value;
  const qty = Number($("#paper-qty").value || 0);
  const price = latestPrice(symbol, kind);
  if (!(qty > 0) || !(price > 0)) { alert("Need a quantity and a stored price."); return; }
  const paper = state.user.paper;
  if (side === "buy") {
    const cost = qty * price;
    if (cost > paper.cash) { alert("Not enough paper cash."); return; }
    paper.cash -= cost;
    const pos = paper.positions.find((p) => p.symbol === symbol && p.kind === kind);
    if (pos) pos.qty += qty;
    else paper.positions.push({ symbol, kind, qty });
  } else {
    const pos = paper.positions.find((p) => p.symbol === symbol && p.kind === kind);
    if (!pos || pos.qty < qty) { alert("Not enough paper units."); return; }
    pos.qty -= qty;
    paper.cash += qty * price;
    paper.positions = paper.positions.filter((p) => p.qty > 0);
  }
  paper.trades.push({ time: new Date().toISOString(), side, qty, symbol, kind, price });
  state.user.checklist = { answers: {}, done: false };
  saveUser();
  render();
}

function showEmi() {
  const mode = $("#emi-mode").value;
  const p = Number($("#emi-p").value);
  const r = Number($("#emi-r").value);
  const n = Number($("#emi-n").value);
  const e = Number($("#emi-e").value);
  let html = "";
  if (mode === "tenure") {
    const months = tenureFromEmi(p, r, e);
    html = months ? `<p>Tenure: ${months} months</p>` : `<p>EMI is too small to cover interest.</p>`;
  } else if (mode === "amount") {
    html = `<p>Affordable loan: ${formatINR(principalFromEmi(e, r, n))}</p>`;
  } else {
    const base = amortization(p, r, n);
    const prep = amortization(p, r, n, { extraMonthly: $("#emi-extra").value, lumpSum: $("#emi-lump").value, lumpMonth: $("#emi-lump-m").value, mode: $("#emi-effect").value });
    html = `<p>EMI ${tip("EMI")}: <strong>${formatINR(base.emi)}</strong></p>
      <p>Total interest ${formatINR(base.totalInterest)} · Months ${base.months}</p>
      <p>With prepayment: interest ${formatINR(prep.totalInterest)} · Months ${prep.months}</p>
      <div class="table-wrap"><table><thead><tr><th>Year</th><th>Interest</th><th>Principal</th><th>Balance</th></tr></thead>
      <tbody>${yearlySchedule(prep.rows).map((y) => `<tr><td>${y.year}</td><td>${formatINR(y.interest)}</td><td>${formatINR(y.principal + y.extra)}</td><td>${formatINR(y.balance)}</td></tr>`).join("")}</tbody></table></div>`;
  }
  $("#emi-out").innerHTML = html;
}

function runLocalBacktest() {
  const pts = state.market["nav-history"]?.funds?.["120716"]?.points || [];
  if (pts.length < 80) { $("#local-bt").textContent = "Not enough NAV history."; return; }
  let cash = 100000;
  let units = 0;
  const equity = [];
  for (let i = 50; i < pts.length; i += 1) {
    const window = pts.slice(i - 50, i).map((p) => p[1]);
    const ma = window.reduce((s, v) => s + v, 0) / window.length;
    const px = pts[i][1];
    if (!units && pts[i - 1][1] > ma) {
      units = cash / px;
      cash = 0;
    } else if (units && pts[i - 1][1] < ma) {
      cash = units * px;
      units = 0;
    }
    equity.push(cash + units * px);
  }
  const years = (pts.length - 50) / 252;
  const rate = cagr(100000, equity.at(-1), Math.max(years, 0.1));
  $("#local-bt").innerHTML = `<p>End value ${formatINR(equity.at(-1))} · CAGR ${fmtPct(rate)}</p>`;
}

const TOUR = [
  ["Home is the command center", "Mood, macro, news, funds, paper P&amp;L, budget and model health are all here. Tap a card to open the detail page."],
  ["Your numbers stay here", "Salary, holdings and trades stay in this browser. Use Settings to backup a JSON file every month."],
  ["Practice first", "Paper trading starts with ₹5,00,000. Finish the checklist before a paper trade."],
];

function showTour() {
  document.querySelector(".tour")?.remove();
  const [title, body] = TOUR[state.tourStep] || TOUR[0];
  const el = document.createElement("div");
  el.className = "tour";
  el.innerHTML = `<div class="card stack"><h2>${title}</h2><p>${body}</p><div class="row"><button class="btn" id="tour-next" type="button">${state.tourStep >= TOUR.length - 1 ? "Start" : "Next"}</button><button class="btn secondary" id="tour-skip" type="button">Skip</button></div></div>`;
  document.body.appendChild(el);
  $("#tour-next").onclick = () => {
    if (state.tourStep >= TOUR.length - 1) endTour();
    else { state.tourStep += 1; showTour(); }
  };
  $("#tour-skip").onclick = endTour;
}

function endTour() {
  state.user.tourDone = true;
  saveUser();
  document.querySelector(".tour")?.remove();
}

async function boot() {
  await loadMarket();
  seedFunds();
  const app = $("#app");
  const lock = $("#lock");
  const start = () => {
    lock.hidden = true;
    app.classList.add("ready");
    $("#lock-now").hidden = !state.user.pinHash;
    render();
  };
  if (state.user.pinHash) {
    lock.hidden = false;
    $("#lock-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const hash = await sha256($("#pin-input").value);
      if (hash === state.user.pinHash) start();
      else $("#pin-error").hidden = false;
    });
  } else start();
  $("#lock-now").addEventListener("click", () => location.reload());
  window.addEventListener("hashchange", render);
}

boot();
