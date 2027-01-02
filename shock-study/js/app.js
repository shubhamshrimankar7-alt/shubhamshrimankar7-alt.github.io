const THEME_COLORS = {
  "Pakistan/terror": "#7dd3fc",
  China: "#8fb7d8",
  "Middle East/oil": "#e0a36a",
  Russia: "#d98989",
  "US trade": "#b7a6e0",
};

const state = {
  study: null,
  verification: null,
  audit: null,
  stocks: null,
  theme: "All",
  selected: null,
  hidden: new Set(),
  conflictRole: "shock",
  eventTab: "path",
};

const fmtPct = (x) => (x == null ? "N/A" : `${(x * 100).toFixed(2)}%`);
const fmtNum = (x, d = 2) => (x == null ? "N/A" : Number(x).toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d }));
const cls = (x) => (x == null ? "" : x < 0 ? "neg" : x > 0 ? "pos" : "");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (iso) => {
  if (!iso) return "N/A";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

function nifty(event) {
  return event.assets.nifty;
}

function byId(id) {
  return state.study.events.find((e) => e.id === id);
}

function recoveryLabel(asset) {
  if (!asset) return "N/A";
  if (asset.daysToRecover == null) return asset.recoveryStatus;
  if (asset.daysToRecover === 0) {
    const later = asset.maxDrawdown20 != null && asset.maxDrawdown20 < 0;
    return later ? "Back on day 1, then fell below" : "First session closed through the base";
  }
  return `${asset.daysToRecover} trading day${asset.daysToRecover === 1 ? "" : "s"}`;
}

function drawdownLabel(asset) {
  if (!asset || asset.maxDrawdown20 == null) return "N/A";
  if (asset.maxDrawdown20 >= 0) return "No close below the base";
  return `${fmtPct(asset.maxDrawdown20)} on ${fmtDate(asset.maxDrawdownDate)}`;
}

function sourceLink(event) {
  const s = event.sources[0];
  return `<a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.label)}</a>`;
}

async function boot() {
  const [study, verification, audit, stocks] = await Promise.all([
    fetch("data/study.json").then((r) => r.json()),
    fetch("data/verification.json").then((r) => r.json()),
    fetch("data/audit.json").then((r) => r.json()),
    fetch("data/stock-crosscheck.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  state.study = study;
  state.verification = verification;
  state.audit = audit;
  state.stocks = stocks;
  state.selected = study.events[0].id;
  renderHero();
  renderFacts();
  renderConflict();
  renderFilters();
  renderTimeline();
  renderEvent();
  renderChart();
  renderHeatmap();
  renderThemes();
  renderData();
  renderCaveats();
  renderMethod();
  observeReveals();
  animateCounters();
}

function renderHero() {
  const events = state.study.events;
  const worst = [...events].sort((a, b) => nifty(a).horizons.t0.return - nifty(b).horizons.t0.return)[0];
  const deepest = [...events].sort((a, b) => nifty(a).maxDrawdown20 - nifty(b).maxDrawdown20)[0];
  const down = events.filter((e) => nifty(e).horizons.t0.return < 0).length;
  document.getElementById("hero-stats").innerHTML = `
    <div class="stat"><b data-count="${events.length}" data-kind="int">0</b><span>Verified events</span></div>
    <div class="stat"><b class="neg" data-count="${nifty(worst).horizons.t0.return}" data-kind="pct">0</b><span>Largest event-day fall · ${esc(worst.short)}</span></div>
    <div class="stat"><b class="neg" data-count="${nifty(deepest).maxDrawdown20}" data-kind="pct">0</b><span>Deepest 20-session drawdown · ${esc(deepest.short)}</span></div>
    <div class="stat"><b data-count="${down}" data-kind="int">0</b><span>First sessions that closed lower, of ${events.length}</span></div>
  `;
  document.getElementById("asof").textContent = `Market series as of ${fmtDate(state.study.asOf)}. USD/INR and Brent official prints run through 22 Dec 2026.`;
}

function renderFacts() {
  const uk = byId("ukraine-2022");
  const cease = byId("us-iran-ceasefire-2026");
  const feb = byId("us-israel-iran-2026");
  const oct = byId("iran-missiles-2024");
  const ss = byId("surgical-strikes-2016");
  const uri = byId("uri-2016");
  const cards = [
    {
      tag: "Ukraine, 24 Feb 2022",
      value: fmtPct(nifty(uk).horizons.t0.return),
      tone: "neg",
      line: `Nifty closed at ${fmtNum(nifty(uk).horizons.t0.close)}. VIX rose ${fmtNum(uk.assets.indiavix.vixChange.points)} points.`,
      cite: uk,
      market: { label: "NSE index history", url: "https://www.nseindia.in/reports-indices-historical-index-data" },
    },
    {
      tag: "Ceasefire, 8 Apr 2026",
      value: fmtPct(cease.assets.brent.horizons.t0.return),
      tone: "neg",
      line: `Brent’s event-day drop. Nifty rose ${fmtPct(nifty(cease).horizons.t0.return)}. VIX fell ${fmtNum(Math.abs(cease.assets.indiavix.vixChange.points))} points.`,
      cite: cease,
      market: { label: "EIA Brent spot", url: "https://www.eia.gov/dnav/pet/hist/RBRTEd.htm" },
    },
    {
      tag: "After the Feb 2026 attack",
      value: fmtPct(nifty(feb).maxDrawdown20),
      tone: "neg",
      line: `Worst Nifty close by ${fmtDate(nifty(feb).maxDrawdownDate)}. Not back to the base within 120 sessions.`,
      cite: feb,
      market: { label: "NSE index history", url: "https://www.nseindia.in/reports-indices-historical-index-data" },
    },
    {
      tag: "Iran missiles, 3 Oct 2024",
      value: fmtPct(oct.assets.hpcl.horizons.t0.return),
      tone: "neg",
      line: `HPCL on the first session. Nifty closed ${fmtPct(Math.abs(nifty(oct).horizons.t0.return))} lower and stayed below the base past 120 sessions.`,
      cite: oct,
      market: { label: "NSE bhavcopy, HPCL", url: "https://www.nseindia.in/all-reports" },
    },
    {
      tag: "Surgical strikes, 29 Sep 2016",
      value: `+${fmtNum(ss.assets.indiavix.vixChange.points)}`,
      tone: "",
      line: `India VIX points. Uri’s first session had closed ${fmtPct(nifty(uri).horizons.t0.return)} higher.`,
      cite: ss,
      market: { label: "NSE India VIX history", url: "https://www.nseindia.in/reports-indices-historical-index-data" },
    },
    {
      tag: "June 2025 ceasefire",
      value: fmtPct(byId("iran-israel-ceasefire-2025").assets.brent.horizons.t0.return),
      tone: "neg",
      line: `Brent on 24 Jun 2025. The US-strike session the day before is the base, so the two windows overlap.`,
      cite: byId("iran-israel-ceasefire-2025"),
      market: { label: "EIA Brent spot", url: "https://www.eia.gov/dnav/pet/hist/RBRTEd.htm" },
    },
  ];
  document.getElementById("fact-grid").innerHTML = cards.map((card) => `
    <article class="fact reveal">
      <div class="tag">Did you know?</div>
      <b class="${card.tone}">${card.value}</b>
      <p>${esc(card.tag)}. ${esc(card.line)}</p>
      <p class="cite">${sourceLink(card.cite)} · <a href="${esc(card.market.url)}" rel="noopener noreferrer">${esc(card.market.label)}</a></p>
    </article>
  `).join("");
}

function conflictEvents() {
  return state.study.events.filter((e) => e.conflictRole === state.conflictRole);
}

function renderConflict() {
  document.getElementById("conflict-tabs").onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    state.conflictRole = btn.dataset.role;
    [...document.querySelectorAll("#conflict-tabs button")].forEach((b) => b.classList.toggle("on", b === btn));
    renderConflictChart();
    renderConflictTable();
  };
  renderConflictChart();
  renderConflictTable();
}

function renderConflictChart() {
  const events = conflictEvents();
  const svg = document.getElementById("conflict-chart");
  const w = 920, h = 300, pad = { l: 52, r: 12, t: 16, b: 28 };
  const series = [
    ["nifty", "Nifty", "#7dd3fc"],
    ["brent", "Brent", "#e0a36a"],
    ["indiavix", "VIX", "#d98989"],
  ];
  const vals = [];
  events.forEach((e) => series.forEach(([key]) => {
    const v = e.assets[key]?.horizons.t0.return;
    if (v != null) vals.push(v);
  }));
  const max = Math.max(0.04, ...vals.map(Math.abs)) * 1.15;
  const groupW = (w - pad.l - pad.r) / events.length;
  const barW = Math.min(16, groupW / 4);
  const y0 = pad.t + (max / (max * 2)) * (h - pad.t - pad.b);
  const y = (v) => pad.t + ((max - v) / (max * 2)) * (h - pad.t - pad.b);
  const bars = events.map((e, i) => {
    const x = pad.l + i * groupW + groupW / 2;
    const rects = series.map(([key, , color], s) => {
      const v = e.assets[key]?.horizons.t0.return;
      if (v == null) return "";
      const top = v >= 0 ? y(v) : y0;
      const height = Math.max(1, Math.abs(y(v) - y0));
      return `<rect x="${(x + (s - 1) * (barW + 2) - barW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${barW}" height="${height.toFixed(1)}" fill="${color}"></rect>`;
    }).join("");
    return rects;
  }).join("");
  svg.innerHTML = `
    <line x1="${pad.l}" x2="${w - pad.r}" y1="${y0}" y2="${y0}" stroke="rgba(243,239,230,0.25)" />
    <text x="8" y="${y(max) + 4}" fill="#a39e94" font-size="13">${fmtPct(max)}</text>
    <text x="8" y="${y(-max) + 4}" fill="#a39e94" font-size="13">${fmtPct(-max)}</text>
    ${bars}
  `;
  const label = state.conflictRole === "shock" ? "shock" : "ceasefire";
  document.getElementById("conflict-caption").textContent = `Event-day return for each ${label}. Gold Nifty, amber Brent, rose India VIX. Scale ${fmtPct(-max)} to ${fmtPct(max)}.`;
  const legend = document.getElementById("conflict-legend");
  if (legend) {
    legend.innerHTML = events.map((e) => {
      const bits = series.map(([key, name]) => {
        const v = e.assets[key]?.horizons.t0.return;
        return `<span class="${cls(v)}">${name} ${fmtPct(v)}</span>`;
      }).join("");
      return `<div class="chart-key"><strong>${esc(e.short)}</strong>${bits}</div>`;
    }).join("");
  }
}

function cell(asset) {
  const v = asset?.horizons?.t0?.return;
  return `<td class="${cls(v)}">${fmtPct(v)}</td>`;
}

function renderConflictTable() {
  const head = `<thead><tr><th>Event</th><th>Role</th><th>Nifty</th><th>Brent</th><th>USD/INR</th><th>VIX</th><th>IOC</th><th>BPCL</th><th>HPCL</th><th>ONGC</th></tr></thead>`;
  const body = conflictEvents().map((e) => `<tr>
    <td>${esc(e.short)}</td>
    <td>${esc(e.conflictRole)}</td>
    ${cell(e.assets.nifty)}${cell(e.assets.brent)}${cell(e.assets.usdinr)}${cell(e.assets.indiavix)}
    ${cell(e.assets.ioc)}${cell(e.assets.bpcl)}${cell(e.assets.hpcl)}${cell(e.assets.ongc)}
  </tr>`).join("");
  document.getElementById("conflict-table").innerHTML = `${head}<tbody>${body}</tbody>`;
}

function renderFilters() {
  const themes = ["All", ...new Set(state.study.events.map((e) => e.theme))];
  document.getElementById("theme-filters").innerHTML = themes
    .map((theme) => `<button data-theme="${theme}" class="${theme === state.theme ? "on" : ""}">${theme}</button>`)
    .join("");
  document.getElementById("theme-filters").onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    state.theme = btn.dataset.theme;
    const visible = visibleEvents();
    if (!visible.some((e) => e.id === state.selected)) state.selected = visible[0].id;
    renderFilters();
    renderTimeline();
    renderEvent();
    renderChart();
  };
}

function visibleEvents() {
  return state.study.events.filter((e) => state.theme === "All" || e.theme === state.theme);
}

function renderTimeline() {
  document.getElementById("timeline-rail").innerHTML = visibleEvents()
    .map((e) => {
      const ret = nifty(e).horizons.t0.return;
      return `<button class="tick ${e.id === state.selected ? "on" : ""}" data-id="${e.id}">
        <small>${fmtDate(e.reactionDate)}</small>
        <strong>${esc(e.short)}</strong>
        <em class="${cls(ret)}">${fmtPct(ret)}</em>
      </button>`;
    })
    .join("");
  document.getElementById("timeline-rail").onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    state.selected = btn.dataset.id;
    renderTimeline();
    renderEvent();
  };
}

function assetRow(label, asset) {
  if (!asset) return `<tr><td>${label}</td><td colspan="6">N/A</td></tr>`;
  const h = asset.horizons;
  return `<tr>
    <td>${label}</td>
    <td class="${cls(h.t0.return)}">${fmtPct(h.t0.return)}</td>
    <td class="${cls(h.t1.return)}">${fmtPct(h.t1.return)}</td>
    <td class="${cls(h.t5.return)}">${fmtPct(h.t5.return)}</td>
    <td class="${cls(h.t20.return)}">${fmtPct(h.t20.return)}</td>
    <td class="${cls(h.t60.return)}">${fmtPct(h.t60.return)}</td>
    <td>${drawdownLabel(asset)}</td>
  </tr>`;
}

function renderEvent() {
  const e = state.study.events.find((x) => x.id === state.selected);
  const n = nifty(e);
  const v = e.assets.indiavix;
  const rows = [
    ["Nifty 50", e.assets.nifty],
    ["Bank Nifty", e.assets.banknifty],
    ["USD/INR", e.assets.usdinr],
    ["Brent crude", e.assets.brent],
    ["Gold, USD", e.assets.gold],
    ["Gold, INR", e.assets.goldinr],
    ["IOC", e.assets.ioc],
    ["BPCL", e.assets.bpcl],
    ["HPCL", e.assets.hpcl],
    ["ONGC", e.assets.ongc],
    ["HAL", e.assets.hal],
    ["BEL", e.assets.bel],
    ["Defence ETF", e.assets.modefence],
  ];
  const tabs = [["path", "Path"], ["assets", "All assets"], ["sources", "Sources"]];
  let panel = "";
  if (state.eventTab === "path") {
    const chips = [["t0", "Event day"], ["t1", "T+1"], ["t5", "T+5"], ["t20", "T+20"], ["t60", "T+60"]]
      .map(([key, label]) => `<div class="metric"><span>${label}</span><b class="${cls(n.horizons[key].return)}">${fmtPct(n.horizons[key].return)}</b></div>`)
      .join("");
    panel = `<div class="metrics horizon-metrics">${chips}</div>
      <div class="chart-wrap mini"><svg id="event-path" viewBox="0 0 640 180" role="img" aria-label="Nifty path for ${esc(e.short)}"></svg></div>
      <p class="caption">Nifty indexed to 100 at the base close. Abnormal event-day return versus the prior 60 sessions: ${fmtPct(n.abnormalVsBaseline.t0)}.</p>`;
  } else if (state.eventTab === "assets") {
    panel = `<div class="table-scroll"><table class="plain">
      <thead><tr><th>Asset</th><th>Event day</th><th>T+1</th><th>T+5</th><th>T+20</th><th>T+60</th><th>Worst close, 20 sessions</th></tr></thead>
      <tbody>${rows.map(([label, asset]) => assetRow(label, asset)).join("")}</tbody>
    </table></div>`;
  } else {
    panel = `<ul class="sources">${e.sources.map((s) => `<li><a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.label)}</a></li>`).join("")}</ul>`;
  }
  document.getElementById("event-card").innerHTML = `
    <div class="chips"><span class="chip">${esc(e.theme)}</span><span class="chip">Event ${fmtDate(e.eventDate)}</span><span class="chip">First session ${fmtDate(e.reactionDate)}</span></div>
    <h3>${esc(e.name)}</h3>
    <p class="meta">Base close ${fmtDate(e.baseDate)}.</p>
    <div class="metrics">
      <div class="metric"><span>Nifty event day</span><b class="${cls(n.horizons.t0.return)}">${fmtPct(n.horizons.t0.return)}</b></div>
      <div class="metric"><span>20-session drawdown</span><b>${drawdownLabel(n)}</b></div>
      <div class="metric"><span>Time back to base</span><b>${recoveryLabel(n)}</b></div>
      <div class="metric"><span>India VIX event day</span><b>${v?.vixChange ? `${fmtNum(v.vixChange.points)} pts` : "N/A"}</b></div>
    </div>
    <div class="inner-tabs">${tabs.map(([id, label]) => `<button data-tab="${id}" class="${state.eventTab === id ? "on" : ""}">${label}</button>`).join("")}</div>
    ${panel}
    ${state.eventTab === "assets" ? `<p class="caption">N/A means that series has no print on that NSE session. The previous close is not carried forward.</p>` : ""}
    <details class="fold">
      <summary>Timing, holiday and context</summary>
      <div class="pad"><p>${esc(e.timingNote)}</p><p>${esc(e.context)}</p></div>
    </details>
  `;
  document.querySelector("#event-card .inner-tabs").onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    state.eventTab = btn.dataset.tab;
    renderEvent();
  };
  if (state.eventTab === "path") drawEventPath(n);
}

function drawEventPath(asset) {
  const svg = document.getElementById("event-path");
  if (!svg || !asset) return;
  const pts = asset.chart.filter((p) => p.index != null);
  if (!pts.length) return;
  const w = 640, h = 180, pad = { l: 36, r: 12, t: 12, b: 24 };
  const min = Math.min(96, ...pts.map((p) => p.index)) - 1;
  const max = Math.max(104, ...pts.map((p) => p.index)) + 1;
  const xs = (step) => pad.l + (step / 61) * (w - pad.l - pad.r);
  const ys = (v) => pad.t + ((max - v) / (max - min)) * (h - pad.t - pad.b);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${xs(p.step).toFixed(1)},${ys(p.index).toFixed(1)}`).join(" ");
  svg.innerHTML = `
    <line x1="${pad.l}" x2="${w - pad.r}" y1="${ys(100)}" y2="${ys(100)}" stroke="rgba(243,239,230,0.2)" />
    <path d="${d}" fill="none" stroke="#7dd3fc" stroke-width="2.4"></path>
    <text x="4" y="${ys(100) + 4}" fill="#a39e94" font-size="12">100</text>
    <text x="${pad.l}" y="${h - 6}" fill="#a39e94" font-size="12">Base</text>
    <text x="${xs(61) - 28}" y="${h - 6}" fill="#a39e94" font-size="12">T+60</text>`;
}

function renderChart() {
  const svg = document.getElementById("recovery-chart");
  const events = visibleEvents();
  const w = 920, h = 420, pad = { l: 48, r: 16, t: 18, b: 36 };
  const xs = (step) => pad.l + (step / 61) * (w - pad.l - pad.r);
  const values = [];
  events.forEach((e) => nifty(e).chart.forEach((p) => { if (p.index != null) values.push(p.index); }));
  const min = Math.min(92, ...values) - 1;
  const max = Math.max(108, ...values) + 1;
  const ys = (v) => pad.t + ((max - v) / (max - min)) * (h - pad.t - pad.b);
  const grid = [min, 100, max].map((v) => `<line x1="${pad.l}" x2="${w - pad.r}" y1="${ys(v)}" y2="${ys(v)}" stroke="rgba(243,239,230,0.12)" /><text x="8" y="${ys(v) + 4}" fill="#a39e94" font-size="11">${v.toFixed(0)}</text>`).join("");
  const paths = events.map((e) => {
    if (state.hidden.has(e.id)) return "";
    const d = nifty(e).chart.filter((p) => p.index != null).map((p, i) => `${i ? "L" : "M"}${xs(p.step).toFixed(1)},${ys(p.index).toFixed(1)}`).join(" ");
    const active = e.id === state.selected;
    return `<path d="${d}" fill="none" stroke="${THEME_COLORS[e.theme]}" stroke-width="${active ? 2.6 : 1.2}" opacity="${active ? 1 : 0.45}"></path>`;
  }).join("");
  svg.innerHTML = `${grid}<line x1="${xs(0)}" x2="${xs(0)}" y1="${pad.t}" y2="${h - pad.b}" stroke="rgba(212,180,131,0.5)" stroke-dasharray="3 4" />${paths}
    <text x="${pad.l}" y="${h - 10}" fill="#a39e94" font-size="11">Base</text>
    <text x="${xs(21)}" y="${h - 10}" fill="#a39e94" font-size="11">T+20</text>
    <text x="${xs(61) - 28}" y="${h - 10}" fill="#a39e94" font-size="11">T+60</text>`;
  document.getElementById("path-legend").innerHTML = events.map((e) => `<button data-id="${e.id}" class="${state.hidden.has(e.id) ? "" : "on"}">${esc(e.short)}</button>`).join("");
  document.getElementById("path-legend").onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (state.hidden.has(btn.dataset.id)) state.hidden.delete(btn.dataset.id);
    else state.hidden.add(btn.dataset.id);
    renderChart();
  };
}

function heatColor(x) {
  if (x == null) return "transparent";
  const mag = Math.min(Math.abs(x) / 0.05, 1);
  if (x < 0) return `rgba(255,109,94,${0.12 + mag * 0.55})`;
  if (x > 0) return `rgba(141,206,168,${0.12 + mag * 0.45})`;
  return "transparent";
}

function renderHeatmap() {
  const cols = [["t0", "Event day"], ["t1", "T+1"], ["t5", "T+5"], ["t20", "T+20"], ["t60", "T+60"]];
  const head = `<thead><tr><th>Event</th>${cols.map((c) => `<th>${c[1]}</th>`).join("")}<th>Drawdown</th><th>Recovery</th></tr></thead>`;
  const body = state.study.events.map((e) => {
    const n = nifty(e);
    const cells = cols.map(([k]) => {
      const v = n.horizons[k].return;
      return `<td class="cell" style="background:${heatColor(v)}">${fmtPct(v)}</td>`;
    }).join("");
    const rec = n.daysToRecover == null ? "120+" : n.daysToRecover === 0 ? "0*" : String(n.daysToRecover);
    return `<tr><td>${esc(e.short)}</td>${cells}<td>${n.maxDrawdown20 >= 0 ? "No dip" : fmtPct(n.maxDrawdown20)}</td><td>${rec}</td></tr>`;
  }).join("");
  document.getElementById("heatmap").innerHTML = `${head}<tbody>${body}</tbody>`;
  const note = document.getElementById("heat-note");
  if (note) note.textContent = "0* means the first session closed back through the base. A later close can still fall below it.";
}

function renderThemes() {
  const maxAbs = Math.max(...state.study.themes.map((t) => Math.abs(t.avgMaxDrawdown20 || 0)), 0.01);
  document.getElementById("theme-grid").innerHTML = state.study.themes.map((t) => {
    const width = Math.min(100, (Math.abs(t.avgMaxDrawdown20 || 0) / maxAbs) * 100);
    return `<article class="theme reveal">
      <h3>${esc(t.theme)}</h3>
      <p>${t.n} event${t.n === 1 ? "" : "s"}</p>
      <div class="bar down"><i style="width:${width}%"></i></div>
      <p>Event day <span class="${cls(t.avgEventDayReturn)}">${fmtPct(t.avgEventDayReturn)}</span> · Drawdown <span class="${cls(t.avgMaxDrawdown20)}">${fmtPct(t.avgMaxDrawdown20)}</span></p>
      <p>Sessions back to base: ${t.avgDaysToRecover == null ? "N/A" : t.avgDaysToRecover.toFixed(1)}</p>
    </article>`;
  }).join("");
}

function checkFor(label) {
  return state.verification.checks.find((c) => c.series.startsWith(label));
}

function renderData() {
  const audit = state.audit;
  const stock = state.stocks;
  document.getElementById("audit-strip").innerHTML = `
    <div><b>${audit.rowsChecked.toLocaleString("en-IN")}</b><span>Table cells recomputed from raw closes</span></div>
    <div><b>${audit.mismatchesFixed}</b><span>Data defects found and fixed before the audit</span></div>
    <div><b>${stock ? stock.flagged : "Pending"}</b><span>Stock sessions still flagged versus NSE, above 0.5%</span></div>
  `;
  const cards = state.verification.series.map((s) => {
    const check = state.verification.checks.find((c) => c.series.startsWith(s.series.split(" ")[0]) || c.series.includes(s.series));
    const result = s.series === "Gold"
      ? "Single source. Not cross-checked."
      : check
        ? `${check.overlap.toLocaleString("en-IN")} overlapping dates · ${check.flagged} flagged · max ${check.maxAbsPct}%`
        : "See the checks below";
    return `<article class="source-card reveal">
      <div class="tag">${esc(s.series)}</div>
      <b>${esc(s.asOf)}</b>
      <p>${esc(s.primary)}</p>
      <p class="cite">Cross-check: ${esc(s.crossCheck)}</p>
      <p class="cite">${esc(s.range)}</p>
      <p class="cite">${esc(result)}</p>
      <p class="cite"><a href="${esc(s.primaryUrl)}" rel="noopener noreferrer">Primary source</a></p>
    </article>`;
  }).join("");
  const stockCard = stock
    ? `<article class="source-card reveal">
        <div class="tag">Stocks</div>
        <b>${esc(stock.asOf)}</b>
        <p>Yahoo split-adjusted closes, with NSE bhavcopy closes where Yahoo volume was zero or the session was missing.</p>
        <p class="cite">Cross-check: NSE CM bhavcopy, ${stock.sessionsWithBhavcopy} sessions</p>
        <p class="cite">${stock.closesCompared.toLocaleString("en-IN")} sessions compared · ${stock.flagged} flagged · ${stock.splitDays} split-ratio changes</p>
        <p class="cite"><a href="https://www.nseindia.in/all-reports" rel="noopener noreferrer">Primary source</a></p>
      </article>`
    : "";
  document.getElementById("source-grid").innerHTML = cards + stockCard;

  const flagBits = state.verification.checks.map((c) => {
    const dates = (c.flags || []).slice(0, 8).map((f) => `${f.date} (${f.absPct}%)`).join(", ");
    const extra = (c.flags || []).length > 8 ? ` and ${(c.flags || []).length - 8} more` : "";
    return `<p><strong>${esc(c.series)}.</strong> Overlap ${c.overlap}. Flagged ${c.flagged}. Max ${c.maxAbsPct}%. ${dates ? `Dates: ${esc(dates)}${extra}.` : "No date above 0.5%."} ${c.note ? esc(c.note) : ""} ${c.fillNote ? esc(c.fillNote) + ` Filled dates: ${c.filledFromSecondCompilation}.` : ""}</p>`;
  }).join("");
  const stockNote = stock
    ? `<p>Stock cross-check, as of ${esc(stock.asOf)}: ${stock.closesCompared} sessions compared after scaling NSE closes for Yahoo split adjustment, ${stock.flagged} flagged, ${stock.splitDays ?? 0} split-ratio changes, ${stock.missingBhavcopyDates.length} sessions without a bhavcopy.</p>`
    : `<p>Stock cross-check file is not loaded yet.</p>`;
  document.getElementById("flag-body").innerHTML = `<div class="pad">${flagBits}${stockNote}<p>${esc(state.verification.rule)}</p><p>${esc(state.verification.calendarNote)}</p></div>`;

  const rows = state.study.spotChecks.map((s) => `<tr>
    <td>${esc(s.event)}</td>
    <td>${esc(s.check)}</td>
    <td>${fmtNum(s.study)}</td>
    <td>${fmtNum(s.independent)}</td>
    <td><a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.source)}</a></td>
  </tr>`).join("");
  document.getElementById("spot-table").innerHTML = `<thead><tr><th>Event</th><th>Check</th><th>Study close</th><th>Published close</th><th>Source</th></tr></thead><tbody>${rows}</tbody>`;
}

function renderCaveats() {
  const items = [
    ["Small sample", "Twenty-five events. Theme averages, especially China, Russia and US trade, rest on one or two episodes."],
    ["Not proof of cause", "Budgets, elections, earnings and crude swings land in the same windows."],
    ["2016 and demonetisation", "Uri and surgical-strikes T+60 dates fall in December 2016, after the 8 November announcement."],
    ["Overlapping windows", "The 23 Jun 2025 US-strike session is the base for the 24 Jun ceasefire. Later 2026 windows also overlap."],
    ["June 2026 exchange", "The 8 Jun close mixes the overnight exchange and reports that both sides had halted strikes."],
    ["Missing prints are N/A", "Pahalgam has no EIA Brent print on the 21 Apr 2025 base date, so that Brent return is N/A."],
    ["Gold is single-source", "Gold uses Yahoo Finance GC=F. No second daily series was available."],
    ["VIX before Jul 2010", "India VIX before 19 Jul 2010 is Yahoo Finance. The NSE download returned no earlier rows."],
    ["USD/INR is a fixing", "The RBI or FBIL reference rate is usually set around 1:00 pm IST, not at the NSE close."],
    ["Recovery can fail later", "A zero-day reading means the first session closed through the base. It does not mean the index stayed there."],
  ];
  document.getElementById("caveats").innerHTML = items.map(([title, text]) => `
    <details class="fold reveal"><summary>${esc(title)}</summary><div class="pad"><p class="caveat-line">${esc(text)}</p></div></details>
  `).join("");
}

function renderMethod() {
  const m = state.study.method;
  const blocks = [
    ["T0 rule", "T0 is the first NSE cash session that could trade the news. If the news arrived after the close, on a weekend, or on a holiday, T0 is the next session. The base is the last close before T0."],
    ["Event dates", m.eventDate],
    ["Returns", `${m.base} ${m.eventDay} ${m.horizons} Event-day return = reaction close / base close − 1.`],
    ["Drawdown and recovery", `${m.drawdown} ${m.recovery}`],
    ["Missing prints", m.missingPrint],
    ["Abnormal return", `${m.baseline} ${m.marketModel}`],
    ["Prices", `${state.study.priceSource} ${state.study.gapNote} Brent is the EIA spot price, not the Yahoo futures price, so a 2016 Brent move can differ from an older futures study.`],
    ["Audit", `${state.audit.note} Rows checked: ${state.audit.rowsChecked}. Mismatches found and fixed before this audit: missing-print carry-forwards, and 63 USD/INR dates absent from the first RBI compilation. Mismatches remaining: ${state.audit.mismatchesFound}.`],
  ];
  document.getElementById("method-body").innerHTML = blocks.map(([title, text]) => `
    <details class="fold reveal"><summary>${esc(title)}</summary><div class="pad"><p>${esc(text)}</p></div></details>
  `).join("");
}

function observeReveals() {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) entry.target.classList.add("in");
    });
  }, { threshold: 0.15 });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
}

function animateCounters() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelectorAll("[data-count]").forEach((el) => {
    const target = Number(el.dataset.count);
    const kind = el.dataset.kind;
    const format = (v) => (kind === "pct" ? fmtPct(v) : String(Math.round(v)));
    if (reduce) {
      el.textContent = format(target);
      return;
    }
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / 900));
      const eased = 1 - (1 - t) ** 3;
      el.textContent = format(target * eased);
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

boot().catch((err) => {
  document.body.insertAdjacentHTML("beforeend", `<p style="padding:24px">The study data could not be loaded. ${esc(err.message)}</p>`);
});
