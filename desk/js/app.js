import { parseBhavcopyFile } from "./bhavcopy.js";
import { drawDonut, drawHeatmap, drawLine } from "./charts.js";
import { CHECKS, autoChecks } from "./checklist.js";
import {
  bookSummary,
  closedTradeStats,
  concentrationWarnings,
  consecutiveLosses,
  dailySharpe,
  drawdownSeries,
  exposureBy,
  maxDrawdown,
  positionSize,
  realisedPnl,
  rewardRisk,
  scoreChecklist,
  tradeCosts,
} from "./math.js";
import { sampleState } from "./sample.js";
import { downloadJson, emptyState, loadState, saveState, sha256, todayISO, uid } from "./store.js";
import { loadUniverse, nameOf, searchUniverse, sectorOf } from "./universe.js";

const TABS = [
  ["desk", "Desk"],
  ["trade", "Trade"],
  ["close", "Close Day"],
  ["perf", "Performance"],
  ["learn", "Learn"],
  ["news", "News"],
];

const NEWS = [
  { cat: "Indian markets", items: [
    ["NSE announcements", "https://www.nseindia.com/companies-listing/corporate-filings-announcements"],
    ["NSE All Reports (bhavcopy)", "https://www.nseindia.com/all-reports"],
    ["BSE corporate filings", "https://www.bseindia.com/corporates/ann.html"],
    ["SEBI", "https://www.sebi.gov.in/"],
    ["RBI", "https://www.rbi.org.in/"],
    ["Moneycontrol Markets", "https://www.moneycontrol.com/news/business/markets/"],
    ["Economic Times Markets", "https://economictimes.indiatimes.com/markets"],
    ["Business Standard Markets", "https://www.business-standard.com/markets"],
    ["Mint", "https://www.livemint.com/"],
    ["LiveMint Markets", "https://www.livemint.com/market"],
    ["CNBC-TV18 Market", "https://www.cnbctv18.com/market/"],
  ]},
  { cat: "Data and research", items: [
    ["Screener.in", "https://www.screener.in/"],
    ["Tickertape", "https://www.tickertape.in/"],
    ["Trendlyne", "https://trendlyne.com/"],
    ["NSE FII/DII data", "https://www.nseindia.com/reports/fii-dii"],
    ["Moneycontrol results calendar", "https://www.moneycontrol.com/markets/earnings/results-calendar/"],
    ["Investing.com economic calendar", "https://www.investing.com/economic-calendar/"],
  ]},
  { cat: "Global", items: [
    ["Reuters Markets", "https://www.reuters.com/markets/"],
    ["Bloomberg Markets", "https://www.bloomberg.com/markets"],
    ["Financial Times Markets", "https://www.ft.com/markets"],
    ["CNBC Markets", "https://www.cnbc.com/markets/"],
    ["WSJ Markets", "https://www.wsj.com/news/markets"],
    ["US Federal Reserve", "https://www.federalreserve.gov/"],
    ["Bloomberg Commodities", "https://www.bloomberg.com/markets/commodities"],
    ["OilPrice", "https://oilprice.com/"],
  ]},
  { cat: "Geopolitics and macro", items: [
    ["IMF", "https://www.imf.org/"],
    ["World Bank", "https://www.worldbank.org/"],
    ["MOSPI", "https://www.mospi.gov.in/"],
    ["PIB", "https://www.pib.gov.in/"],
  ]},
];

const $ = (sel, root = document) => root.querySelector(sel);
const app = $("#app");

let state = loadState();
let universe = [];
let tab = "desk";
let qtyTouched = false;
let ticket = defaultTicket();
let closeDraft = {};
let closeNifty = "";
let lastReport = null;
let unlocked = !state.pinHash;
let tvLoaded = { tape: false, chart: false };

function defaultTicket() {
  qtyTouched = false;
  return {
    symbol: "",
    side: "BUY",
    type: "market",
    price: "",
    qty: "",
    stop: "",
    target: "",
    tradeType: "swing",
    thesis: "",
    emotion: "Calm",
    checks: {},
    limitPrice: "",
  };
}

function persist() {
  saveState(state);
}

function fmt(n, d = 2) {
  const x = Number(n);
  if (!Number.isFinite(x)) return "—";
  return x.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d });
}

function inr(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return "—";
  const sign = x < 0 ? "−" : "";
  return `${sign}₹${Math.abs(x).toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
}

function clsPnl(n) {
  if (n > 0) return "up";
  if (n < 0) return "down";
  return "";
}

function book() {
  const positions = state.positions.map((p) => ({
    ...p,
    lastPrice: state.prices[p.symbol] ?? p.lastPrice ?? p.avgPrice,
  }));
  return { ...bookSummary({ cash: state.cash, positions, realisedPnl: state.realisedPnl, startCapital: state.startCapital }), positions };
}

function lastPrice(symbol) {
  return state.prices[symbol] ?? "";
}

function logViolation(text) {
  state.violations.unshift({ id: uid("v"), at: new Date().toISOString(), text });
}

function alerts() {
  const out = [];
  for (const w of state.watchlist) {
    const px = Number(state.prices[w.symbol]);
    if (!(px > 0)) continue;
    if (w.target && px >= Number(w.target)) out.push(`${w.symbol} hit watch target ${w.target} (last ${px}).`);
    if (w.stop && px <= Number(w.stop)) out.push(`${w.symbol} hit watch stop ${w.stop} (last ${px}).`);
  }
  for (const p of state.positions) {
    const px = Number(state.prices[p.symbol] ?? p.lastPrice);
    if (p.stop && px <= Number(p.stop)) out.push(`${p.symbol} is at or below stop ${p.stop}.`);
    if (p.target && px >= Number(p.target)) out.push(`${p.symbol} is at or above target ${p.target}.`);
  }
  return out;
}

function dayLossPct() {
  const b = book();
  if (!state.curve.length) return 0;
  const prev = state.curve[state.curve.length - 1].equity;
  return prev ? ((b.equity - prev) / prev) * 100 : 0;
}

function tradingViewScript(src, config, mount) {
  mount.innerHTML = `<div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div></div>`;
  const s = document.createElement("script");
  s.src = src;
  s.async = true;
  s.type = "text/javascript";
  s.text = JSON.stringify(config);
  mount.querySelector(".tradingview-widget-container").appendChild(s);
}

function tapeSymbols() {
  const base = [
    { proName: "NSE:NIFTY", title: "Nifty 50" },
    { proName: "BSE:SENSEX", title: "Sensex" },
    { proName: "NSE:BANKNIFTY", title: "Bank Nifty" },
    { proName: "NSE:INDIAVIX", title: "India VIX" },
    { proName: "FX_IDC:USDINR", title: "USDINR" },
    { proName: "FX:UKOIL", title: "Brent" },
    { proName: "TVC:GOLD", title: "Gold" },
  ];
  const extra = [...state.watchlist.map((w) => w.symbol), ...state.positions.map((p) => p.symbol)]
    .filter((s, i, a) => s && a.indexOf(s) === i)
    .slice(0, 8)
    .flatMap((s) => [{ proName: `NSE:${s}`, title: s }, { proName: `BSE:${s}`, title: `${s} BSE` }]);
  return base.concat(extra);
}

function mountTape() {
  const el = $("#tape");
  if (!el) return;
  tradingViewScript("https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js", {
    symbols: tapeSymbols(),
    showSymbolLogo: false,
    colorTheme: "dark",
    isTransparent: false,
    displayMode: "adaptive",
    locale: "en",
  }, el);
}

function mountChart(symbol = "NIFTY") {
  const el = $("#tv-chart");
  if (!el) return;
  const tv = symbol === "NIFTY" ? "BSE:SENSEX" : `BSE:${symbol}`;
  const width = Math.max(280, Math.floor(el.clientWidth || 360));
  tradingViewScript("https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js", {
    autosize: false,
    width,
    height: 360,
    symbol: tv,
    interval: "D",
    timezone: "Asia/Kolkata",
    theme: "dark",
    style: "1",
    locale: "en",
    allow_symbol_change: true,
    hide_side_toolbar: true,
    support_host: "https://www.tradingview.com",
  }, el);
}

function mountOverview() {
  const el = $("#tv-overview");
  if (!el) return;
  tradingViewScript("https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js", {
    symbols: [["Sensex", "BSE:SENSEX|1D"], ["USDINR", "FX_IDC:USDINR|1D"], ["Brent", "FX:UKOIL|1D"]],
    chartOnly: false,
    width: "100%",
    height: 280,
    locale: "en",
    colorTheme: "dark",
    isTransparent: true,
    autosize: false,
  }, el);
}

function quickLinks(symbol) {
  const s = encodeURIComponent(symbol || "");
  if (!symbol) return "";
  return `<div class="quick">
    <a target="_blank" rel="noopener noreferrer" href="https://www.screener.in/company/${s}/">Screener</a>
    <a target="_blank" rel="noopener noreferrer" href="https://www.tradingview.com/chart/?symbol=NSE%3A${s}">TradingView</a>
    <a target="_blank" rel="noopener noreferrer" href="https://www.nseindia.com/get-quotes/equity?symbol=${s}">NSE quote</a>
    <a target="_blank" rel="noopener noreferrer" href="https://www.tickertape.in/stocks?q=${s}">Tickertape</a>
    <a target="_blank" rel="noopener noreferrer" href="https://news.google.com/search?q=${s}%20NSE&hl=en-IN&gl=IN&ceid=IN:en">Google News</a>
  </div>`;
}

function summaryBar() {
  const b = book();
  return `<section class="summary" aria-label="Account summary">
    <div><span>Equity</span><strong>${inr(b.equity)}</strong></div>
    <div><span>Cash</span><strong>${inr(b.cash)}</strong></div>
    <div><span>Invested</span><strong>${inr(b.invested)}</strong></div>
    <div><span>Open P&amp;L</span><strong class="${clsPnl(b.openPnl)}">${inr(b.openPnl)}</strong></div>
    <div><span>Realised</span><strong class="${clsPnl(b.realisedPnl)}">${inr(b.realisedPnl)}</strong></div>
    <div><span>Return</span><strong class="${clsPnl(b.returnPct)}">${fmt(b.returnPct, Math.abs(b.returnPct) < 0.01 && b.returnPct !== 0 ? 4 : 2)}%</strong></div>
  </section>`;
}

function renderDesk() {
  const b = book();
  const warns = concentrationWarnings(b.positions, b.equity, state.risk);
  const al = alerts();
  return `
    ${al.length ? `<div class="banner">${al.map((a) => `<p>${a}</p>`).join("")}</div>` : ""}
    <div id="tape" class="tape" aria-label="Live ticker tape"></div>
    <div class="chart-box" id="tv-chart"></div>
    <div class="chart-box short" id="tv-overview"></div>
    <p class="hint">Live charts use TradingView's free widgets. NSE blocks its prices inside embedded charts, so the in-app chart uses the BSE listing of the same stock, and Sensex for the index. Open the NSE chart from the TradingView link. Type the price you see when you trade. This desk does not scrape NSE.</p>
    <p class="quick"><a target="_blank" rel="noopener noreferrer" href="https://www.tradingview.com/chart/?symbol=NSE%3ANIFTY">Open Nifty on TradingView</a> <a target="_blank" rel="noopener noreferrer" href="https://www.tradingview.com/chart/?symbol=NSE%3ABANKNIFTY">Open Bank Nifty</a> <a target="_blank" rel="noopener noreferrer" href="https://www.tradingview.com/chart/?symbol=NSE%3AINDIAVIX">Open India VIX</a></p>
    <div class="row-actions">
      <label>Chart symbol
        <select id="chart-sym">
          <option value="NIFTY">NIFTY</option>
          ${[...new Set([...state.positions.map((p) => p.symbol), ...state.watchlist.map((w) => w.symbol)])].map((s) => `<option value="${s}">${s}</option>`).join("")}
        </select>
      </label>
      <button type="button" class="btn" id="load-sample">Load sample book</button>
    </div>
    <h2>Open positions</h2>
    ${b.positions.length ? b.positions.map(posCard).join("") : `<p class="empty">No open positions. Use Trade after the checklist.</p>`}
    <h2>Watchlist</h2>
    <form id="watch-form" class="card stack">
      <label>Symbol <input id="watch-sym" list="sym-list" autocomplete="off" placeholder="INFY"></label>
      <div class="two">
        <label>Target <input id="watch-tgt" inputmode="decimal"></label>
        <label>Stop <input id="watch-stp" inputmode="decimal"></label>
      </div>
      <button class="btn" type="submit">Add to watchlist</button>
    </form>
    <datalist id="sym-list">${universe.slice(0, 500).map((r) => `<option value="${r.s}">${r.n}</option>`).join("")}</datalist>
    ${state.watchlist.map((w) => `<article class="card slim"><strong>${w.symbol}</strong> <span class="muted">${nameOf(universe, w.symbol)}</span>
      <p>Last ${fmt(state.prices[w.symbol] || 0)} · Target ${w.target || "—"} · Stop ${w.stop || "—"}</p>
      ${quickLinks(w.symbol)}
      <button class="linkish" data-unwatch="${w.symbol}" type="button">Remove</button></article>`).join("")}
    ${warns.length ? `<div class="banner warn">${warns.map((w) => `<p>${w}</p>`).join("")}</div>` : ""}
    <p class="disclaimer">Education and paper trading only. Not investment advice. No profit is promised.</p>
  `;
}

function posCard(p) {
  const last = state.prices[p.symbol] ?? p.lastPrice ?? p.avgPrice;
  const pnl = (last - p.avgPrice) * p.qty;
  const chg = p.avgPrice ? ((last - p.avgPrice) / p.avgPrice) * 100 : 0;
  return `<article class="card">
    <div class="card-top"><strong>${p.symbol}</strong><span class="pill">${p.tradeType} · ${p.grade || "—"}</span></div>
    <p class="muted">${p.name || nameOf(universe, p.symbol)}</p>
    <div class="nums">
      <div><span>Qty</span><b>${p.qty}</b></div>
      <div><span>Avg</span><b>${fmt(p.avgPrice)}</b></div>
      <div><span>Last</span><b>${fmt(last)}</b></div>
      <div><span>P&amp;L</span><b class="${clsPnl(pnl)}">${inr(pnl)}</b></div>
    </div>
    <p class="muted">Stop ${fmt(p.stop)} · Target ${fmt(p.target)} · ${fmt(chg)}%</p>
    ${quickLinks(p.symbol)}
  </article>`;
}

function ticketSector() {
  return ticket.symbol ? sectorOf(universe, ticket.symbol) : "";
}

function suggestedQty() {
  const b = book();
  return positionSize({
    equity: b.equity,
    entry: Number(ticket.price),
    stop: Number(ticket.stop),
    riskPct: state.risk.riskPct,
    maxStockPct: state.risk.maxStockPct,
  });
}

function evaluatedChecks() {
  if ($("#t-symbol")) readTicketFromDom();
  const b = book();
  const auto = autoChecks({
    ticket: { ...ticket, sector: ticketSector() },
    book: b,
    risk: state.risk,
    consecutiveLosses: consecutiveLosses(state.closed),
    dayLossPct: dayLossPct(),
  });
  return CHECKS.map((c) => {
    let pass = Boolean(ticket.checks[c.id]);
    if (c.id in auto && typeof auto[c.id] === "boolean") pass = auto[c.id] && (c.id === "stop" || c.id === "rr" || c.id === "risk1" || c.id === "cap20" || c.id === "sec30" || c.id === "maxpos" || c.id === "cool" || c.id === "thesis" || c.id === "emotion" ? true : pass || auto[c.id]);
    if (["stop", "rr", "risk1", "cap20", "sec30", "maxpos", "cool", "thesis", "emotion"].includes(c.id)) pass = Boolean(auto[c.id]);
    return { ...c, pass };
  });
}

function renderTrade() {
  const sug = suggestedQty();
  const checks = evaluatedChecks();
  const scored = scoreChecklist(checks);
  const costs = ticket.price && ticket.qty ? tradeCosts({ side: ticket.side, qty: Number(ticket.qty), price: Number(ticket.price), tradeType: ticket.tradeType, costs: state.costs }) : null;
  const buyLocked = ticket.side === "BUY" && scored.locked;
  const matches = searchUniverse(universe, ticket.symbol, 6);
  return `
    <form id="ticket" class="stack">
      <label>Symbol
        <input id="t-symbol" value="${ticket.symbol}" autocomplete="off" placeholder="Type RELIANCE or a name">
      </label>
      <div class="suggest">${matches.map((m) => `<button type="button" data-pick="${m.s}">${m.s} · ${m.n}</button>`).join("")}</div>
      ${ticket.symbol ? `<p class="muted">${nameOf(universe, ticket.symbol)} · ${ticketSector()}</p>${quickLinks(ticket.symbol)}` : ""}
      <div class="seg" role="group" aria-label="Side">
        <button type="button" data-side="BUY" class="${ticket.side === "BUY" ? "on" : ""}">Buy</button>
        <button type="button" data-side="SELL" class="${ticket.side === "SELL" ? "on" : ""}">Sell</button>
      </div>
      <div class="two">
        <label>Order type
          <select id="t-type"><option value="market" ${ticket.type === "market" ? "selected" : ""}>Market at entered price</option><option value="limit" ${ticket.type === "limit" ? "selected" : ""}>Limit</option></select>
        </label>
        <label>Trade type
          <select id="t-tt"><option ${ticket.tradeType === "intraday" ? "selected" : ""}>intraday</option><option ${ticket.tradeType === "swing" ? "selected" : ""}>swing</option><option ${ticket.tradeType === "positional" ? "selected" : ""}>positional</option></select>
        </label>
      </div>
      <label>Price you see now
        <div class="step"><button type="button" data-step="price:-1">−</button><input id="t-price" inputmode="decimal" value="${ticket.price}"><button type="button" data-step="price:1">+</button></div>
      </label>
      ${ticket.type === "limit" ? `<label>Limit price <input id="t-limit" inputmode="decimal" value="${ticket.limitPrice}"></label>` : ""}
      <div class="two">
        <label>Stop <input id="t-stop" inputmode="decimal" value="${ticket.stop}"></label>
        <label>Target <input id="t-target" inputmode="decimal" value="${ticket.target}"></label>
      </div>
      <p class="hint">Suggested qty from ${state.risk.riskPct}% risk: <b>${sug.qty}</b> ${sug.cappedBy === "capital" ? "(capped by 20% stock limit)" : ""} · R:R ${fmt(rewardRisk(ticket.price, ticket.stop, ticket.target))}</p>
      <label>Quantity
        <div class="step"><button type="button" data-step="qty:-1">−</button><input id="t-qty" inputmode="numeric" value="${ticket.qty || sug.qty || ""}"><button type="button" data-step="qty:1">+</button></div>
      </label>
      <label>Trade thesis <textarea id="t-thesis" rows="3" placeholder="Why this stock, why now, where you are wrong.">${ticket.thesis}</textarea></label>
      <label>Emotion
        <select id="t-emotion">${["Calm", "Focused", "Anxious", "FOMO", "Revenge", "Bored"].map((e) => `<option ${ticket.emotion === e ? "selected" : ""}>${e}</option>`).join("")}</select>
      </label>
      ${costs ? `<div class="card slim"><p>Estimated costs ${inr(costs.total)}</p><p class="muted">Brokerage ${fmt(costs.brokerage)} · STT ${fmt(costs.stt)} · Exchange ${fmt(costs.exchange)} · SEBI ${fmt(costs.sebi)} · Stamp ${fmt(costs.stamp)} · GST ${fmt(costs.gst)} · DP ${fmt(costs.dp)}</p></div>` : ""}
      ${ticket.side === "BUY" ? `<section class="card"><h2>Pre-trade checkpoint</h2>
        <p>Score ${scored.score} · Grade ${scored.grade} · ${scored.locked ? "WAIT / NO-TRADE" : "Checks passed"}</p>
        ${checks.map((c) => `<label class="check"><input type="checkbox" data-check="${c.id}" ${c.pass ? "checked" : ""} ${["stop","rr","risk1","cap20","sec30","maxpos","cool","thesis","emotion"].includes(c.id) ? "disabled" : ""}> <span><b>${c.group}</b> ${c.label}${c.mandatory ? " *" : ""}</span></label>`).join("")}
      </section>` : ""}
      <button class="btn primary" id="place" type="submit" ${buyLocked ? "disabled" : ""}>${ticket.side === "BUY" ? (buyLocked ? "WAIT / NO-TRADE" : "Place paper buy") : "Place paper sell"}</button>
    </form>
    <h2>Orders</h2>
    ${state.orders.length ? state.orders.map((o) => `<article class="card slim"><b>${o.side} ${o.symbol}</b> ${o.qty} @ ${fmt(o.price)} · ${o.status}</article>`).join("") : `<p class="empty">No orders yet.</p>`}
  `;
}

function closeSymbols() {
  const set = new Set([...state.positions.map((p) => p.symbol), ...state.watchlist.map((w) => w.symbol)]);
  return [...set];
}

function renderClose() {
  const syms = closeSymbols();
  return `
    <p>Enter today's closing price for open positions and watchlist names. Or upload the NSE bhavcopy.</p>
    <label class="file">Upload bhavcopy CSV or ZIP
      <input id="bhav" type="file" accept=".csv,.zip,text/csv,application/zip">
    </label>
    <p class="hint">From nseindia.com → All Reports → CM-UDiFF Common Bhavcopy. Older cmDDMMMYYYYbhav.csv files also work. Sample files are in desk/tests/fixtures.</p>
    <form id="close-form" class="stack">
      ${syms.length ? syms.map((s) => `<label>${s} close <input data-close="${s}" inputmode="decimal" value="${closeDraft[s] ?? lastPrice(s) ?? ""}"></label>`).join("") : `<p class="empty">Nothing to mark. Add a watchlist name or open a trade.</p>`}
      <label>Nifty close (optional) <input id="nifty-close" inputmode="decimal" value="${closeNifty}"></label>
      <button class="btn primary" type="submit">Save day-end report</button>
    </form>
    ${lastReport ? renderReport(lastReport) : state.dayReports[0] ? renderReport(state.dayReports[0]) : ""}
  `;
}

function renderReport(r) {
  return `<section class="card">
    <h2>Day-end report · ${r.date}</h2>
    <p class="big ${clsPnl(r.pnl)}">${inr(r.pnl)} · ${fmt(r.pct, Math.abs(r.pct) < 0.01 && r.pct !== 0 ? 4 : 2)}%</p>
    <p>${r.summary}</p>
    ${(r.rows || []).map((row) => `<p>${row.symbol}: ${fmt(row.prev)} → ${fmt(row.close)} · <span class="${clsPnl(row.chg)}">${inr(row.chg)}</span></p>`).join("")}
    ${r.niftyPct != null ? `<p>Nifty day: ${fmt(r.niftyPct)}%</p>` : ""}
  </section>`;
}

function coachLines() {
  const stats = closedTradeStats(state.closed);
  const lines = [];
  const byGrade = { A: [], B: [], C: [] };
  for (const t of state.closed) (byGrade[t.grade] || (byGrade[t.grade] = [])).push(t);
  const cStats = closedTradeStats(byGrade.C || []);
  if ((byGrade.C || []).length >= 2 && cStats.expectancy < 0) lines.push("Your C-grade trades lose money. Stop taking them.");
  if (stats.trades >= 5 && stats.winRate < 40) lines.push("Win rate is low. Tighten entries and skip weak setups.");
  if (stats.trades >= 5 && stats.avgLoss > stats.avgWin) lines.push("Average loss is larger than average win. Honour the stop.");
  const dd = maxDrawdown(state.curve.map((c) => c.equity));
  if (dd.maxDdPct > 10) lines.push("Drawdown is above 10%. Cut size until the curve repairs.");
  if (consecutiveLosses(state.closed) >= 3) lines.push("Three losses in a row. Cool off. No new buys.");
  if (!lines.length) lines.push("Keep the routine: mood, checklist, close the day. Process first.");
  return lines;
}

function progressCard() {
  const stats = closedTradeStats(state.closed);
  const dd = maxDrawdown((state.curve.length ? state.curve.map((c) => c.equity) : [state.startCapital]));
  const start = state.createdAt ? new Date(state.createdAt) : new Date();
  const months = (Date.now() - start.getTime()) / (1000 * 60 * 60 * 24 * 30);
  const buys = state.journal.length + state.positions.length;
  const checks = state.journal.length;
  const compliance = checks ? Math.max(0, 100 - (state.violations.length / Math.max(checks, 1)) * 100) : 100;
  const items = [
    ["Paper trades", stats.trades, 50],
    ["Months on desk", Math.min(months, 3), 3],
    ["Positive expectancy", stats.expectancy > 0 ? 1 : 0, 1],
    ["Max drawdown under 10%", dd.maxDdPct < 10 ? 1 : 0, 1],
    ["Rule compliance over 90%", compliance >= 90 ? 1 : 0, 1],
  ];
  const ready = stats.trades >= 50 && months >= 3 && stats.expectancy > 0 && dd.maxDdPct < 10 && compliance >= 90;
  return `<section class="card">
    <h2>Pro Progress</h2>
    <p>${ready ? "Paper record meets the practice bar. Real money is still your decision, and this is not advice." : "Stay on paper until the bars below are met. This is training, not a profit promise."}</p>
    ${items.map(([label, val, need]) => `<p>${label}: <b>${typeof val === "number" && val < 10 && need <= 3 ? fmt(val, 1) : Math.round(val)}</b> / ${need}</p>`).join("")}
    <p class="muted">Buys logged: ${buys}. Rule hits: ${state.violations.length}.</p>
  </section>`;
}

function renderPerf() {
  const stats = closedTradeStats(state.closed);
  const eq = state.curve.map((c) => c.equity);
  const dd = maxDrawdown(eq.length ? eq : [book().equity]);
  const b = book();
  const byStock = exposureBy(b.positions, (p) => p.symbol, b.equity);
  const bySector = exposureBy(b.positions, (p) => p.sector, b.equity);
  const sharpe = dailySharpe(eq);
  const nifty = state.nifty.start && state.nifty.last ? ((state.nifty.last - state.nifty.start) / state.nifty.start) * 100 : null;
  return `
    <div class="row-actions"><button class="btn" id="load-sample-2" type="button">Load sample book</button></div>
    <div class="kpis">
      <div><span>Win rate</span><b>${fmt(stats.winRate)}%</b></div>
      <div><span>Expectancy</span><b>${inr(stats.expectancy)}</b></div>
      <div><span>Profit factor</span><b>${stats.profitFactor === Infinity ? "∞" : fmt(stats.profitFactor)}</b></div>
      <div><span>Max DD</span><b>${fmt(dd.maxDdPct)}%</b></div>
      <div><span>Avg win</span><b>${inr(stats.avgWin)}</b></div>
      <div><span>Avg loss</span><b>${inr(stats.avgLoss)}</b></div>
      <div><span>Sharpe-style</span><b>${sharpe == null ? "—" : fmt(sharpe)}</b></div>
      <div><span>Vs Nifty</span><b>${nifty == null ? "—" : `${fmt(b.returnPct - nifty)} pts`}</b></div>
    </div>
    <h2>Equity curve</h2>
    <canvas id="eq-chart" class="canvas"></canvas>
    <h2>Drawdown</h2>
    <canvas id="dd-chart" class="canvas"></canvas>
    <h2>Exposure by stock</h2>
    <canvas id="donut-stock" class="canvas donut"></canvas>
    <ul class="legend">${byStock.map((r) => `<li>${r.name} ${fmt(r.pct)}%</li>`).join("")}</ul>
    <h2>Exposure by sector</h2>
    <canvas id="donut-sec" class="canvas donut"></canvas>
    <ul class="legend">${bySector.map((r) => `<li>${r.name} ${fmt(r.pct)}%</li>`).join("")}</ul>
    <h2>Daily P&amp;L calendar</h2>
    <canvas id="heat" class="canvas"></canvas>
    <h2>Coach</h2>
    <div class="card">${coachLines().map((l) => `<p>${l}</p>`).join("")}</div>
    ${progressCard()}
    <h2>By setup grade</h2>
    ${["A", "B", "C"].map((g) => {
      const s = closedTradeStats(state.closed.filter((t) => t.grade === g));
      return `<p>Grade ${g}: ${s.trades} trades · expectancy ${inr(s.expectancy)} · win ${fmt(s.winRate)}%</p>`;
    }).join("")}
    <h2>By trade type</h2>
    ${["intraday", "swing", "positional"].map((g) => {
      const s = closedTradeStats(state.closed.filter((t) => t.tradeType === g));
      return `<p>${g}: ${s.trades} trades · net ${inr(s.netPnl)}</p>`;
    }).join("")}
    <h2>By weekday</h2>
    ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => {
      const s = closedTradeStats(state.closed.filter((t) => Number(t.weekday) === i));
      return s.trades ? `<p>${d}: ${s.trades} · ${inr(s.netPnl)}</p>` : "";
    }).join("")}
    <h2>Rule log</h2>
    ${state.violations.length ? state.violations.slice(0, 12).map((v) => `<p class="muted">${v.text}</p>`).join("") : `<p class="empty">No rule breaks logged.</p>`}
    <h2>Journal</h2>
    ${state.journal.length ? state.journal.map((j) => `<article class="card slim"><b>${j.symbol}</b> · ${j.grade || ""} · ${j.emotion || ""}<p>${j.thesis || ""}</p>
      <label>Screenshot link <input data-shot="${j.id}" value="${j.screenshot || ""}" placeholder="https://"></label>
      <label>What went right / wrong <textarea data-review="${j.id}" rows="2">${j.review || ""}</textarea></label>
    </article>`).join("") : `<p class="empty">Journal fills when you trade.</p>`}
    <h2>Closed trades</h2>
    ${state.closed.length ? state.closed.map((t) => `<p>${t.symbol} ${t.qty} · ${inr(t.pnl)} · ${t.grade || ""} · ${t.closedAt}</p>`).join("") : `<p class="empty">No closed trades.</p>`}
  `;
}

function renderLearn() {
  return `<article class="prose">
    <h2>Stock buying standard</h2>
    <p>Use this page before every paper buy. The Trade checklist uses the same rules. Free sources are linked. None of this is investment advice.</p>
    <h3>1. Business quality</h3>
    <p>Know how the firm makes money, who the customers are, and what can break the model. Prefer simple businesses you can explain in five lines.</p>
    <p>Where: <a href="https://www.screener.in/" target="_blank" rel="noopener noreferrer">Screener.in</a>, company annual report, <a href="https://www.nseindia.com/companies-listing/corporate-filings-announcements" target="_blank" rel="noopener noreferrer">NSE filings</a>.</p>
    <h3>2. Financials</h3>
    <p>Check revenue and profit growth over 3–5 years, operating margin, ROE and ROCE, debt, cash flow from operations, and working capital. Rising sales with falling cash flow is a warning.</p>
    <p>Where: Screener.in profit and loss, balance sheet and cash flow; <a href="https://www.tickertape.in/" target="_blank" rel="noopener noreferrer">Tickertape</a> scorecard.</p>
    <h3>3. Valuation</h3>
    <p>Compare P/E, P/B, PEG and EV/EBITDA with peers and with the stock's own history. A great business can still be a poor buy if the price already assumes perfection.</p>
    <h3>4. Management and governance</h3>
    <p>Look at promoter holding, pledge, related-party deals, auditor changes and qualified opinions. High pledge or frequent auditor exits are red flags.</p>
    <p>Where: NSE/BSE shareholding pattern, annual report, Screener documents.</p>
    <h3>5. Shareholding trend</h3>
    <p>Watch FII, DII and mutual-fund holding over several quarters. A slow rise is more useful than one noisy quarter.</p>
    <h3>6. Technical checklist</h3>
    <p>Price above the 50-day and 200-day averages, higher highs and higher lows, relative strength versus Nifty, volume on the up-move, and a clear support or breakout zone. RSI is a helper, not a trigger. Prefer a planned pullback or a clean breakout. Do not chase a vertical spike.</p>
    <p>Where: <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a> free charts, already on the Desk tab.</p>
    <h3>7. Position size and stop</h3>
    <p>Risk at most 1% of equity on one idea. Keep one stock within 20% of capital and one sector within 30%. Define the stop before entry. Reward to risk should be at least 2. Max 8 open names unless you change the limit on purpose.</p>
    <h3>8. Event risk</h3>
    <p>Check the results date, dividends, splits, buybacks and any open offer. If a binary event is close, size down or wait.</p>
    <p>Where: <a href="https://www.moneycontrol.com/markets/earnings/results-calendar/" target="_blank" rel="noopener noreferrer">results calendar</a>, NSE announcements.</p>
    <h3>9. Exit rules</h3>
    <p>Exit if the stop hits, the thesis breaks, or the target is reached and you planned to take profit. Do not widen a stop to avoid a loss. Review every closed trade in the journal.</p>
    <h3>10. Beginner mistakes</h3>
    <ul>
      <li>Buying because a tip or a green candle appeared.</li>
      <li>No stop, or a stop moved after entry.</li>
      <li>Oversized bets after a win, or revenge trades after a loss.</li>
      <li>Ignoring costs, tax drag of overtrading, and liquidity.</li>
      <li>Averaging down without a new thesis.</li>
    </ul>
    <h3>Daily routine</h3>
    <p>Morning: read market mood and the watchlist. Before a trade: finish the checklist. Evening: Close the Day.</p>
  </article>`;
}

function renderNews() {
  return `
    <form id="news-sym" class="card stack">
      <label>Symbol quick links <input id="news-q" value="${ticket.symbol}" placeholder="RELIANCE"></label>
      <div id="news-links">${quickLinks(ticket.symbol || "RELIANCE")}</div>
    </form>
    ${NEWS.map((g) => `<h2>${g.cat}</h2><div class="link-grid">${g.items.map(([n, u]) => `<a class="card slim" target="_blank" rel="noopener noreferrer" href="${u}">${n}</a>`).join("")}</div>`).join("")}
  `;
}

function renderSettings() {
  const c = state.costs;
  const r = state.risk;
  return `<dialog id="settings">
    <form method="dialog" class="stack">
      <h2>Settings</h2>
      <p class="muted">${c.sourceNote}</p>
      <label>Brokerage flat ₹ <input id="c-flat" type="number" step="0.01" value="${c.brokerageFlat}"></label>
      <label>Brokerage % <input id="c-pct" type="number" step="0.001" value="${c.brokeragePct}"></label>
      <label>STT delivery % <input id="c-sttd" type="number" step="0.001" value="${c.sttDeliveryPct}"></label>
      <label>STT intraday sell % <input id="c-stti" type="number" step="0.001" value="${c.sttIntradaySellPct}"></label>
      <label>Exchange % <input id="c-ex" type="number" step="0.00001" value="${c.exchangePct}"></label>
      <label>SEBI ₹ / crore <input id="c-sebi" type="number" step="0.1" value="${c.sebiPerCrore}"></label>
      <label>Stamp delivery buy % <input id="c-std" type="number" step="0.001" value="${c.stampDeliveryBuyPct}"></label>
      <label>Stamp intraday buy % <input id="c-sti" type="number" step="0.001" value="${c.stampIntradayBuyPct}"></label>
      <label>GST % <input id="c-gst" type="number" step="0.1" value="${c.gstPct}"></label>
      <label>DP charge ₹ <input id="c-dp" type="number" step="0.01" value="${c.dpCharge}"></label>
      <label>Risk % per trade <input id="r-risk" type="number" step="0.1" value="${r.riskPct}"></label>
      <label>Max stock % <input id="r-stk" type="number" value="${r.maxStockPct}"></label>
      <label>Max sector % <input id="r-sec" type="number" value="${r.maxSectorPct}"></label>
      <label>Max positions <input id="r-pos" type="number" value="${r.maxPositions}"></label>
      <label>Starting capital <input id="r-cap" type="number" value="${state.startCapital}"></label>
      <label>Set PIN (optional) <input id="pin-set" inputmode="numeric" maxlength="8" placeholder="Leave blank to keep"></label>
      <div class="row-actions">
        <button class="btn" id="save-set" type="button">Save settings</button>
        <button class="btn" id="export" type="button">Export backup</button>
        <label class="btn">Import backup <input id="import" type="file" accept="application/json" hidden></label>
        <button class="btn danger" id="reset" type="button">Reset ₹10,00,000</button>
        <button class="btn" value="close">Close</button>
      </div>
    </form>
  </dialog>`;
}

function renderOnboard() {
  if (state.onboarded) return "";
  return `<div class="modal" id="onboard">
    <div class="card stack">
      <h2>60-second start</h2>
      <p>This is a paper desk with ₹10,00,000 virtual cash. No real orders are sent.</p>
      <p>1. Desk shows live TradingView charts. You still type the price you see.</p>
      <p>2. Trade stays locked until the buy checklist passes.</p>
      <p>3. After the close, open Close Day and enter prices or upload the NSE bhavcopy.</p>
      <p>4. Performance shows whether the process is working. Learn holds the buying standard.</p>
      <button class="btn primary" id="onboard-ok" type="button">Start the desk</button>
    </div>
  </div>`;
}

function renderLock() {
  if (unlocked) return "";
  return `<div class="modal" id="lock"><form class="card stack" id="lock-form">
    <h2>Desk locked</h2>
    <label>PIN <input id="pin-in" inputmode="numeric" autocomplete="off"></label>
    <button class="btn primary" type="submit">Unlock</button>
  </form></div>`;
}

function render() {
  const body = { desk: renderDesk, trade: renderTrade, close: renderClose, perf: renderPerf, learn: renderLearn, news: renderNews }[tab]();
  app.innerHTML = `
    <header class="top">
      <div>
        <p class="kicker">Paper trading · education only</p>
        <h1>Shubham Shrimankar — Paper Trading Desk</h1>
      </div>
      <button class="btn" id="open-set" type="button">Settings</button>
    </header>
    ${summaryBar()}
    ${state.sampleMode ? `<p class="banner">Sample book is on. Reset or import your own backup to clear it.</p>` : ""}
    <main id="view">${body}</main>
    <nav class="tabs" aria-label="Desk">${TABS.map(([id, label]) => `<button type="button" data-tab="${id}" class="${tab === id ? "on" : ""}">${label}</button>`).join("")}</nav>
    ${renderSettings()}
    ${renderOnboard()}
    ${renderLock()}
  `;
  bind();
  if (tab === "desk") {
    mountTape();
    mountChart($("#chart-sym")?.value || "NIFTY");
    mountOverview();
  }
  if (tab === "perf") paintPerf();
}

function paintPerf() {
  const eq = state.curve.map((c) => c.equity);
  drawLine($("#eq-chart"), eq, { color: "#4da3ff" });
  drawLine($("#dd-chart"), drawdownSeries(eq.length ? eq : [0, 0]), { color: "#f87171" });
  const b = book();
  drawDonut($("#donut-stock"), exposureBy(b.positions, (p) => p.symbol, b.equity));
  drawDonut($("#donut-sec"), exposureBy(b.positions, (p) => p.sector, b.equity));
  const days = [];
  for (let i = 1; i < state.curve.length; i += 1) {
    days.push({ date: state.curve[i].date, pnl: state.curve[i].equity - state.curve[i - 1].equity });
  }
  drawHeatmap($("#heat"), days);
}

function refreshTradeLocks() {
  if (!$("#place") || ticket.side !== "BUY") return;
  const checks = evaluatedChecks();
  const scored = scoreChecklist(checks);
  for (const c of checks) {
    const box = document.querySelector(`[data-check="${c.id}"]`);
    if (box && box.disabled) box.checked = c.pass;
  }
  const btn = $("#place");
  btn.disabled = scored.locked;
  btn.textContent = scored.locked ? "WAIT / NO-TRADE" : "Place paper buy";
  const scoreLine = document.querySelector("#ticket .card > p");
  if (scoreLine) scoreLine.textContent = `Score ${scored.score} · Grade ${scored.grade} · ${scored.locked ? "WAIT / NO-TRADE" : "Checks passed"}`;
}

function readTicketFromDom() {
  ticket.symbol = ($("#t-symbol")?.value || ticket.symbol).trim().toUpperCase();
  ticket.price = $("#t-price")?.value ?? ticket.price;
  ticket.qty = $("#t-qty")?.value ?? ticket.qty;
  ticket.stop = $("#t-stop")?.value ?? ticket.stop;
  ticket.target = $("#t-target")?.value ?? ticket.target;
  ticket.thesis = $("#t-thesis")?.value ?? ticket.thesis;
  ticket.emotion = $("#t-emotion")?.value ?? ticket.emotion;
  ticket.type = $("#t-type")?.value ?? ticket.type;
  ticket.tradeType = $("#t-tt")?.value ?? ticket.tradeType;
  ticket.limitPrice = $("#t-limit")?.value ?? ticket.limitPrice;
}

function fillPriceIfEmpty() {
  if (ticket.symbol && !ticket.price && state.prices[ticket.symbol]) ticket.price = String(state.prices[ticket.symbol]);
}

function placeOrder() {
  readTicketFromDom();
  const symbol = ticket.symbol;
  const qty = Math.floor(Number(ticket.qty));
  const price = Number(ticket.type === "limit" && ticket.limitPrice ? ticket.limitPrice : ticket.price);
  if (!symbol || !(qty > 0) || !(price > 0)) {
    alert("Enter symbol, quantity and price.");
    return;
  }
  if (ticket.side === "BUY") {
    const scored = scoreChecklist(evaluatedChecks());
    if (scored.locked) {
      logViolation(`Blocked buy ${symbol}: checklist incomplete.`);
      persist();
      alert("WAIT / NO-TRADE. Finish every mandatory check.");
      return;
    }
  }
  const costs = tradeCosts({ side: ticket.side, qty, price, tradeType: ticket.tradeType, costs: state.costs });
  if (ticket.type === "limit") {
    const last = Number(ticket.price);
    const canFill = ticket.side === "BUY" ? last <= price : last >= price;
    if (!canFill) {
      state.orders.unshift({ id: uid("o"), symbol, side: ticket.side, qty, price, status: "pending", tradeType: ticket.tradeType, stop: ticket.stop, target: ticket.target, thesis: ticket.thesis, emotion: ticket.emotion, grade: scoreChecklist(evaluatedChecks()).grade });
      persist();
      render();
      return;
    }
  }
  if (ticket.side === "BUY") fillBuy(symbol, qty, price, costs);
  else fillSell(symbol, qty, price, costs);
  persist();
  ticket = defaultTicket();
  tab = "desk";
  render();
}

function fillBuy(symbol, qty, price, costs) {
  const need = qty * price + costs.total;
  if (need > state.cash) {
    alert("Not enough paper cash.");
    return;
  }
  state.cash = Math.round((state.cash - need) * 100) / 100;
  state.prices[symbol] = price;
  const existing = state.positions.find((p) => p.symbol === symbol && p.tradeType === ticket.tradeType);
  const grade = scoreChecklist(evaluatedChecks()).grade;
  if (existing) {
    const newQty = existing.qty + qty;
    existing.avgPrice = (existing.avgPrice * existing.qty + price * qty) / newQty;
    existing.qty = newQty;
    existing.lastPrice = price;
  } else {
    state.positions.push({
      id: uid("p"),
      symbol,
      name: nameOf(universe, symbol),
      sector: sectorOf(universe, symbol),
      qty,
      avgPrice: price,
      lastPrice: price,
      stop: Number(ticket.stop) || "",
      target: Number(ticket.target) || "",
      tradeType: ticket.tradeType,
      openedAt: new Date().toISOString(),
      grade,
      thesis: ticket.thesis,
      emotion: ticket.emotion,
      entryCosts: costs.total,
    });
  }
  state.orders.unshift({ id: uid("o"), symbol, side: "BUY", qty, price, status: "filled", costs: costs.total });
  state.journal.unshift({ id: uid("j"), symbol, thesis: ticket.thesis, emotion: ticket.emotion, grade, screenshot: "", review: "", at: new Date().toISOString() });
}

function fillSell(symbol, qty, price, costs) {
  const pos = state.positions.find((p) => p.symbol === symbol);
  if (!pos || pos.qty < qty) {
    alert("No matching position to sell.");
    return;
  }
  const pnl = realisedPnl({ qty, entryPrice: pos.avgPrice, exitPrice: price, entryCosts: (pos.entryCosts || 0) * (qty / pos.qty), exitCosts: costs.total });
  state.cash = Math.round((state.cash + qty * price - costs.total) * 100) / 100;
  state.realisedPnl = Math.round((state.realisedPnl + pnl) * 100) / 100;
  pos.qty -= qty;
  state.prices[symbol] = price;
  const risk = pos.avgPrice - (Number(pos.stop) || pos.avgPrice);
  const rr = risk > 0 ? (price - pos.avgPrice) / risk : 0;
  state.closed.unshift({
    id: uid("c"),
    symbol,
    qty,
    entryPrice: pos.avgPrice,
    exitPrice: price,
    pnl,
    grade: pos.grade,
    tradeType: pos.tradeType,
    closedAt: todayISO(),
    weekday: new Date().getDay(),
    rewardRiskAchieved: Math.round(rr * 100) / 100,
    costs: costs.total,
  });
  state.orders.unshift({ id: uid("o"), symbol, side: "SELL", qty, price, status: "filled", costs: costs.total });
  if (pos.qty <= 0) state.positions = state.positions.filter((p) => p.id !== pos.id);
}

function applyCloses(map, niftyClose) {
  const date = todayISO();
  const before = book().equity;
  const rows = [];
  for (const [sym, px] of Object.entries(map)) {
    const close = Number(px);
    if (!(close > 0)) continue;
    const prev = Number(state.prices[sym] ?? state.positions.find((p) => p.symbol === sym)?.avgPrice ?? close);
    state.prevPrices[sym] = prev;
    state.prices[sym] = close;
    const pos = state.positions.find((p) => p.symbol === sym);
    if (pos) {
      pos.lastPrice = close;
      rows.push({ symbol: sym, prev, close, chg: (close - prev) * pos.qty });
    }
  }
  for (const pos of [...state.positions]) {
    if (pos.tradeType === "intraday") {
      const px = Number(state.prices[pos.symbol] ?? pos.lastPrice);
      const costs = tradeCosts({ side: "SELL", qty: pos.qty, price: px, tradeType: "intraday", costs: state.costs });
      fillSell(pos.symbol, pos.qty, px, costs);
    }
  }
  for (const o of state.orders.filter((x) => x.status === "pending")) {
    const px = Number(state.prices[o.symbol]);
    if (!(px > 0)) continue;
    const hit = o.side === "BUY" ? px <= o.price : px >= o.price;
    if (hit) {
      ticket = { ...defaultTicket(), symbol: o.symbol, side: o.side, tradeType: o.tradeType, stop: o.stop, target: o.target, thesis: o.thesis, emotion: o.emotion, checks: Object.fromEntries(CHECKS.map((c) => [c.id, true])) };
      const costs = tradeCosts({ side: o.side, qty: o.qty, price: o.price, tradeType: o.tradeType, costs: state.costs });
      if (o.side === "BUY") fillBuy(o.symbol, o.qty, o.price, costs);
      else fillSell(o.symbol, o.qty, o.price, costs);
      o.status = "filled";
    }
  }
  const after = book().equity;
  const pnl = Math.round((after - before) * 100) / 100;
  const pct = before ? Math.round((pnl / before) * 10000) / 100 : 0;
  if (niftyClose) {
    const n = Number(niftyClose);
    if (!state.nifty.start) state.nifty.start = n;
    const prevN = state.nifty.last;
    state.nifty.last = n;
    var niftyPct = prevN ? Math.round(((n - prevN) / prevN) * 10000) / 100 : 0;
  }
  const up = rows.filter((r) => r.chg > 0).length;
  const mover = [...rows].sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg))[0];
  const tone = pnl > 0 ? "Good day" : pnl < 0 ? "Tough day" : "Flat day";
  const summary = `${tone}: ${up} of ${rows.length} positions up${mover ? `; biggest mover ${mover.symbol}` : ""}.`;
  lastReport = { date, pnl, pct, summary, rows, niftyPct: typeof niftyPct === "number" ? niftyPct : null };
  state.dayReports.unshift(lastReport);
  state.curve.push({ date, equity: after, nifty: state.nifty.last });
  state.lastCloseDate = date;
}

function bind() {
  app.querySelectorAll("[data-tab]").forEach((btn) => btn.addEventListener("click", () => {
    tab = btn.dataset.tab;
    render();
  }));
  $("#open-set")?.addEventListener("click", () => $("#settings").showModal());
  $("#onboard-ok")?.addEventListener("click", () => {
    state.onboarded = true;
    persist();
    render();
  });
  $("#lock-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const hash = await sha256($("#pin-in").value);
    if (hash === state.pinHash) {
      unlocked = true;
      render();
    } else alert("Wrong PIN.");
  });
  $("#chart-sym")?.addEventListener("change", (e) => mountChart(e.target.value));
  $("#load-sample")?.addEventListener("click", loadSample);
  $("#load-sample-2")?.addEventListener("click", loadSample);
  $("#watch-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const symbol = $("#watch-sym").value.trim().toUpperCase();
    if (!symbol) return;
    state.watchlist = state.watchlist.filter((w) => w.symbol !== symbol);
    state.watchlist.push({ symbol, target: $("#watch-tgt").value, stop: $("#watch-stp").value, note: "" });
    persist();
    render();
  });
  app.querySelectorAll("[data-unwatch]").forEach((btn) => btn.addEventListener("click", () => {
    state.watchlist = state.watchlist.filter((w) => w.symbol !== btn.dataset.unwatch);
    persist();
    render();
  }));
  $("#t-symbol")?.addEventListener("input", (e) => {
    ticket.symbol = e.target.value.trim().toUpperCase();
    fillPriceIfEmpty();
    const box = $(".suggest");
    if (box) {
      box.innerHTML = searchUniverse(universe, ticket.symbol, 6)
        .map((m) => `<button type="button" data-pick="${m.s}">${m.s} · ${m.n}</button>`)
        .join("");
      box.querySelectorAll("[data-pick]").forEach((btn) => btn.addEventListener("click", () => {
        ticket.symbol = btn.dataset.pick;
        fillPriceIfEmpty();
        render();
      }));
    }
  });
  $("#t-symbol")?.addEventListener("change", () => {
    fillPriceIfEmpty();
    render();
  });
  app.querySelectorAll("[data-pick]").forEach((btn) => btn.addEventListener("click", () => {
    ticket.symbol = btn.dataset.pick;
    fillPriceIfEmpty();
    render();
  }));
  app.querySelectorAll("[data-side]").forEach((btn) => btn.addEventListener("click", () => {
    readTicketFromDom();
    ticket.side = btn.dataset.side;
    render();
  }));
  ["t-price", "t-qty", "t-stop", "t-target", "t-thesis", "t-emotion", "t-type", "t-tt", "t-limit"].forEach((id) => {
    const sync = () => {
      readTicketFromDom();
      if (id === "t-qty") qtyTouched = true;
      if ((id === "t-stop" || id === "t-price" || id === "t-target") && $("#t-qty") && !qtyTouched) {
        const sug = suggestedQty();
        if (sug.qty) {
          ticket.qty = String(sug.qty);
          $("#t-qty").value = ticket.qty;
        }
      }
      refreshTradeLocks();
    };
    $(`#${id}`)?.addEventListener("input", sync);
    $(`#${id}`)?.addEventListener("change", () => {
      sync();
      if (id === "t-type" || id === "t-tt" || id === "t-emotion") render();
    });
  });
  app.querySelectorAll("[data-step]").forEach((btn) => btn.addEventListener("click", () => {
    readTicketFromDom();
    const [field, dir] = btn.dataset.step.split(":");
    const cur = Number(ticket[field] || 0);
    const step = field === "qty" ? 1 : 0.5;
    ticket[field] = String(Math.max(0, cur + Number(dir) * step));
    render();
  }));
  app.querySelectorAll("[data-check]").forEach((box) => box.addEventListener("change", () => {
    ticket.checks[box.dataset.check] = box.checked;
    const scored = scoreChecklist(evaluatedChecks());
    const btn = $("#place");
    if (btn && ticket.side === "BUY") {
      btn.disabled = scored.locked;
      btn.textContent = scored.locked ? "WAIT / NO-TRADE" : "Place paper buy";
    }
    const scoreLine = $(".card h2")?.parentElement?.querySelector("p");
    if (scoreLine && scoreLine.textContent.includes("Score")) {
      scoreLine.textContent = `Score ${scored.score} · Grade ${scored.grade} · ${scored.locked ? "WAIT / NO-TRADE" : "Checks passed"}`;
    }
  }));
  $("#ticket")?.addEventListener("submit", (e) => {
    e.preventDefault();
    placeOrder();
  });
  $("#bhav")?.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const parsed = await parseBhavcopyFile(file);
      for (const s of closeSymbols()) {
        if (parsed.prices[s]) closeDraft[s] = String(parsed.prices[s].close);
      }
      alert(`Filled ${Object.keys(closeDraft).length} closes from ${parsed.format} file (${parsed.count} symbols).`);
      render();
    } catch (err) {
      alert(err.message || "Could not read that file.");
    }
  });
  $("#close-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const map = {};
    app.querySelectorAll("[data-close]").forEach((inp) => {
      closeDraft[inp.dataset.close] = inp.value;
      map[inp.dataset.close] = inp.value;
    });
    closeNifty = $("#nifty-close").value;
    applyCloses(map, closeNifty);
    persist();
    render();
  });
  app.querySelectorAll("[data-review]").forEach((el) => el.addEventListener("change", () => {
    const j = state.journal.find((x) => x.id === el.dataset.review);
    if (j) j.review = el.value;
    persist();
  }));
  app.querySelectorAll("[data-shot]").forEach((el) => el.addEventListener("change", () => {
    const j = state.journal.find((x) => x.id === el.dataset.shot);
    if (j) j.screenshot = el.value;
    persist();
  }));
  $("#news-q")?.addEventListener("change", (e) => {
    ticket.symbol = e.target.value.trim().toUpperCase();
    $("#news-links").innerHTML = quickLinks(ticket.symbol);
  });
  $("#save-set")?.addEventListener("click", async () => {
    state.costs.brokerageFlat = Number($("#c-flat").value);
    state.costs.brokeragePct = Number($("#c-pct").value);
    state.costs.sttDeliveryPct = Number($("#c-sttd").value);
    state.costs.sttIntradaySellPct = Number($("#c-stti").value);
    state.costs.exchangePct = Number($("#c-ex").value);
    state.costs.sebiPerCrore = Number($("#c-sebi").value);
    state.costs.stampDeliveryBuyPct = Number($("#c-std").value);
    state.costs.stampIntradayBuyPct = Number($("#c-sti").value);
    state.costs.gstPct = Number($("#c-gst").value);
    state.costs.dpCharge = Number($("#c-dp").value);
    state.risk.riskPct = Number($("#r-risk").value);
    state.risk.maxStockPct = Number($("#r-stk").value);
    state.risk.maxSectorPct = Number($("#r-sec").value);
    state.risk.maxPositions = Number($("#r-pos").value);
    const cap = Number($("#r-cap").value);
    if (cap > 0) state.startCapital = cap;
    const pin = $("#pin-set").value.trim();
    if (pin) state.pinHash = await sha256(pin);
    persist();
    $("#settings").close();
    render();
  });
  $("#export")?.addEventListener("click", () => {
    state.lastBackupAt = new Date().toISOString();
    persist();
    downloadJson(`paper-desk-backup-${todayISO()}.json`, state);
  });
  $("#import")?.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const data = JSON.parse(await file.text());
    state = { ...emptyState(), ...data };
    persist();
    render();
  });
  $("#reset")?.addEventListener("click", () => {
    if (!confirm("Reset the paper desk to ₹10,00,000 and clear trades?")) return;
    const pin = state.pinHash;
    state = emptyState();
    state.pinHash = pin;
    state.onboarded = true;
    persist();
    lastReport = null;
    render();
  });
}

function loadSample() {
  if (!confirm("Load the sample book? This replaces the current paper desk on this browser.")) return;
  state = sampleState(emptyState());
  persist();
  lastReport = state.dayReports[0];
  tab = "perf";
  render();
}

async function boot() {
  try {
    universe = await loadUniverse();
  } catch {
    universe = [];
  }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  render();
}

boot();
