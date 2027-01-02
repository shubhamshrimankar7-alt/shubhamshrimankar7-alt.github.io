(function () {
  const page = document.body.dataset.page || "desk";

  function $(id) {
    return document.getElementById(id);
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function bandClass(band) {
    if (band === "High Alert") return "band-alert";
    if (band === "Elevated / Watch") return "band-watch";
    if (band === "Calm") return "band-calm";
    return "muted";
  }

  function bandColor(score) {
    if (score == null) return "rgba(163,163,163,0.35)";
    if (score < 30) return "#7dcea0";
    if (score < 60) return "#d4d4d4";
    return "#ff6b57";
  }

  function fmt(n, digits) {
    if (n == null || Number.isNaN(n)) return "N/A";
    return Number(n).toLocaleString("en-IN", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function fmtPrice(n, id) {
    return fmt(n, id === "USDINR" ? 4 : 2);
  }

  function fmtPct(n) {
    if (n == null || Number.isNaN(n)) return "N/A";
    return (n > 0 ? "+" : "") + Number(n).toFixed(2) + "%";
  }

  function formatIst(value) {
    if (!value) return "N/A";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "N/A";
    return (
      new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(d) + " IST"
    );
  }

  function changeLabel(change) {
    if (change == null) return "N/A";
    if (change > 0) return "▲ " + change.toFixed(1);
    if (change < 0) return "▼ " + Math.abs(change).toFixed(1);
    return "0.0";
  }

  function sparkline(values) {
    const nums = values.filter(function (v) { return v != null; });
    if (nums.length < 2) return '<div class="muted" style="font-size:0.75rem">Trend N/A</div>';
    const min = Math.min.apply(null, nums);
    const max = Math.max.apply(null, nums);
    const span = Math.max(1, max - min);
    const pts = values
      .map(function (v, i) {
        if (v == null) return null;
        const x = (i / Math.max(1, values.length - 1)) * 140;
        const y = 40 - ((v - min) / span) * 34 - 3;
        return x + "," + y;
      })
      .filter(Boolean)
      .join(" ");
    return '<svg class="spark" viewBox="0 0 140 40"><polyline fill="none" stroke="#7dd3fc" stroke-width="1.8" points="' + pts + '"></polyline></svg>';
  }

  function lineChart(seriesA, seriesB, height) {
    const a = seriesA.filter(function (p) { return p.score != null; }).map(function (p) { return p.score; });
    const bmap = {};
    (seriesB || []).forEach(function (p) { bmap[p.day] = p.close; });
    const b = seriesA.map(function (p) { return bmap[p.day]; }).filter(function (v) { return v != null; });
    if (a.length < 2) return '<p class="muted">History is still filling. The chart grows as daily scores are stored.</p>';
    const minA = Math.min.apply(null, a.concat([0]));
    const maxA = Math.max.apply(null, a.concat([100]));
    const minB = b.length ? Math.min.apply(null, b) : 0;
    const maxB = b.length ? Math.max.apply(null, b) : 1;
    function x(i, n) { return (i / Math.max(1, n - 1)) * 700 + 10; }
    const ptsA = seriesA
      .map(function (p, i) {
        if (p.score == null) return null;
        const y = height - 20 - ((p.score - minA) / Math.max(1, maxA - minA)) * (height - 40);
        return x(i, seriesA.length) + "," + y;
      })
      .filter(Boolean)
      .join(" ");
    const ptsB = seriesA
      .map(function (p, i) {
        const close = bmap[p.day];
        if (close == null) return null;
        const y = height - 20 - ((close - minB) / Math.max(1, maxB - minB)) * (height - 40);
        return x(i, seriesA.length) + "," + y;
      })
      .filter(Boolean)
      .join(" ");
    return (
      '<svg class="' + (height > 220 ? "chart" : "chart-sm") + '" viewBox="0 0 720 ' + height + '" preserveAspectRatio="none">' +
      '<polyline fill="none" stroke="#f5f5f5" stroke-width="2.2" points="' + ptsA + '"></polyline>' +
      (b.length > 1 ? '<polyline fill="none" stroke="#7ee0d6" stroke-width="1.6" points="' + ptsB + '"></polyline>' : "") +
      "</svg>"
    );
  }

  function gauge(score, band) {
    const value = score == null ? 0 : score;
    const color = band === "High Alert" ? "#ff6b57" : band === "Elevated / Watch" ? "#d4d4d4" : "#7dcea0";
    const ticks = [0, 30, 60, 100]
      .map(function (n) {
        const ang = ((-120 + (n / 100) * 240) * Math.PI) / 180;
        const x1 = (120 + 86 * Math.cos(ang)).toFixed(2);
        const y1 = (120 + 86 * Math.sin(ang)).toFixed(2);
        const x2 = (120 + 98 * Math.cos(ang)).toFixed(2);
        const y2 = (120 + 98 * Math.sin(ang)).toFixed(2);
        return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="#d4d4d4" stroke-opacity="0.5"></line>';
      })
      .join("");
    return (
      '<div class="gauge"><svg viewBox="0 0 240 240">' +
      '<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0%" stop-color="#7dcea0"></stop><stop offset="50%" stop-color="#d4d4d4"></stop><stop offset="100%" stop-color="#ff6b57"></stop></linearGradient></defs>' +
      '<circle cx="120" cy="120" r="104" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="18"></circle>' +
      '<path d="M46 186 A 104 104 0 1 1 194 186" fill="none" stroke="url(#g)" stroke-width="10" stroke-linecap="round"></path>' +
      ticks +
      '<g transform="rotate(' + (-120 + (value / 100) * 240) + ' 120 120)"><line x1="120" y1="120" x2="120" y2="42" stroke="' + color + '" stroke-width="2.4"></line><circle cx="120" cy="120" r="6" fill="' + color + '"></circle></g>' +
      "</svg><div class=\"gauge-readout\"><div class=\"gauge-score\" style=\"color:" + color + "\">" + (score == null ? "N/A" : score.toFixed(1)) + '</div><div class="gauge-label">India Risk Index</div></div></div>'
    );
  }

  function thermometer(score, themes) {
    const ranked = themes.filter(function (t) { return t.score != null; }).sort(function (a, b) { return b.score - a.score || b.weight - a.weight; });
    const driver = ranked[0];
    const pin = score == null ? null : Math.max(0, Math.min(100, score));
    const zone = score == null ? "Index N/A." : score.toFixed(1) + " = " + (score < 30 ? "Calm zone: tension is low" : score < 60 ? "Watch zone: tension slightly elevated" : "High Alert zone: tension is high") + ". Biggest driver today: " + (driver ? driver.short + " (" + driver.score.toFixed(1) + ")" : "N/A") + ".";
    return (
      '<div class="thermo"><div class="thermo-track">' +
      (pin == null ? "" : '<div class="thermo-pin" style="left:' + Math.max(6, Math.min(94, pin)) + '%">' + pin.toFixed(1) + '<div style="width:8px;height:8px;margin:2px auto 0;transform:rotate(45deg);background:#7dd3fc"></div></div>') +
      '<div class="thermo-bar"><span style="width:30%;background:#7dcea0"></span><span style="width:30%;background:#d4d4d4"></span><span style="width:40%;background:#ff6b57"></span></div>' +
      (pin == null ? "" : '<div class="thermo-mark" style="left:' + pin + '%"></div>') +
      '</div><div class="thermo-legend"><span class="band-calm">0–30 Calm</span><span class="band-watch" style="text-align:center">30–60 Elevated / Watch</span><span class="band-alert" style="text-align:right">60–100 High Alert</span></div><p class="muted" style="margin:0.7rem 0 0;font-size:0.9rem">' + esc(zone) + "</p></div>"
    );
  }

  function driverBlock(item) {
    const drivers = item.drivers || [];
    return (
      '<div class="why"><p class="kicker">Why today</p><p style="margin:0.35rem 0 0;font-size:0.92rem;line-height:1.45">' +
      esc(item.why || "N/A") +
      "</p><div class=\"driver-list\" style=\"margin-top:0.55rem\">" +
      (drivers.length
        ? drivers
            .map(function (d) {
              return (
                '<a class="headline" href="' + esc(d.url) + '" target="_blank" rel="noopener noreferrer" style="padding:0">' +
                esc(d.title) +
                '<span class="muted" style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-top:0.25rem;font-size:0.72rem"><span class="tag">' +
                esc(d.tag || "headline") +
                "</span><span>" +
                esc(d.source || "Source") +
                " · " +
                esc(d.publishedAt ? formatIst(d.publishedAt) : "time not in source") +
                "</span></span></a>"
              );
            })
            .join("")
        : '<p class="muted">Headlines N/A</p>') +
      "</div></div>"
    );
  }

  function themePanel(theme) {
    const id = "theme-" + theme.id;
    return (
      '<article class="card pad theme-card" id="' + id + '">' +
      '<div class="theme-top"><div><p class="kicker">Theatre</p><h3>' + esc(theme.name) + "</h3></div>" +
      '<div class="theme-score">' + (theme.score == null ? "N/A" : theme.score.toFixed(1)) +
      '<div class="' + bandClass(theme.band) + '" style="font-size:0.72rem;letter-spacing:0.14em;text-transform:uppercase">' + esc(theme.band || "N/A") + "</div></div></div>" +
      '<p class="muted" style="margin:0.55rem 0 0;font-size:0.92rem">' + esc(theme.blurb) + "</p>" +
      driverBlock(theme) +
      '<div style="display:flex;justify-content:space-between;gap:0.8rem;align-items:center;margin-top:0.8rem">' +
      sparkline((theme.spark || []).map(function (p) { return p.score; })) +
      '<div class="muted" style="font-size:0.75rem">' +
      (theme.id === "usiranisrael" ? "Via Middle East · 16%" : Math.round((theme.weight || 0) * 100) + "% weight") +
      " · " + (theme.events == null ? "N/A" : theme.events) + " events</div></div>" +
      '<div class="tabs" data-tabs="' + id + '"><button class="chip is-on" type="button" data-tab="pulse">Pulse</button><button class="chip" type="button" data-tab="headlines">Headlines</button><button class="chip" type="button" data-tab="markets">Markets</button></div>' +
      '<div data-panel="' + id + '-pulse" style="margin-top:0.8rem">' +
      (theme.components || [])
        .map(function (c) {
          return (
            '<div class="bar-row"><div class="comp-meta"><span>' + esc(c.label) + '</span><span class="' + bandClass(c.band) + '">' + esc(c.rawLabel) + "</span></div>" +
            '<div class="bar"><i style="width:' + (c.score == null ? 0 : Math.max(2, c.score)) + '%;background:#7dd3fc"></i></div>' +
            "<details class=\"muted\" style=\"margin-top:0.25rem;font-size:0.72rem\"><summary>Benchmark</summary><p>" + esc(c.benchmark) + "</p><p>" + esc(c.status) + " · score " + (c.score == null ? "N/A" : c.score.toFixed(1)) + "</p></details></div>"
          );
        })
        .join("") +
      "</div>" +
      '<div data-panel="' + id + '-headlines" hidden style="margin-top:0.8rem">' +
      ((theme.headlines || []).length
        ? theme.headlines
            .map(function (h) {
              return '<a class="headline" href="' + esc(h.url) + '" target="_blank" rel="noopener noreferrer" style="padding:0.35rem 0">' + esc(h.title) + '<span class="muted" style="display:block;font-size:0.75rem">' + esc(h.source || "Source") + " · " + esc(h.publishedAt ? formatIst(h.publishedAt) : "time not in source") + "</span></a>";
            })
            .join("")
        : '<p class="muted">Headlines N/A</p>') +
      "</div>" +
      '<div data-panel="' + id + '-markets" hidden class="market-mini" style="margin-top:0.8rem">' +
      (theme.markets || [])
        .map(function (m) {
          return (
            '<div class="country"><div class="muted" style="font-size:0.75rem">' + esc(m.label) + '</div><div class="quote-price">' + fmtPrice(m.price, m.id) +
            '</div><div class="' + (m.changePct == null ? "muted" : m.changePct >= 0 ? "band-calm" : "band-alert") + '">' + fmtPct(m.changePct) +
            '</div><div class="muted" style="font-size:0.72rem">' + esc(m.source || "Source N/A") + " · " + esc(formatIst(m.asOf)) + "</div></div>"
          );
        })
        .join("") +
      "</div>" +
      (theme.subtheme ? '<div class="subtheme">' + themePanel(theme.subtheme).replace('class="card pad theme-card"', 'class="theme-card"') + "</div>" : "") +
      (theme.countries && theme.countries.length
        ? '<div style="margin-top:1rem"><p class="kicker">Neighbourhood countries</p>' +
          theme.countries
            .map(function (c) {
              return (
                '<div class="country"><div style="display:flex;justify-content:space-between;gap:0.7rem"><div>' + esc(c.name) + '</div><div class="quote-price" style="font-size:1.1rem">' +
                (c.score == null ? "N/A" : c.score.toFixed(1)) +
                '</div></div><div class="muted" style="font-size:0.72rem">' +
                (c.events == null ? "N/A" : c.events) +
                " events · " +
                esc(c.band || "N/A") +
                "</div>" +
                driverBlock(c) +
                "</div>"
              );
            })
            .join("") +
          "</div>"
        : "") +
      "</article>"
    );
  }

  function bindTabs(root) {
    root.querySelectorAll("[data-tabs]").forEach(function (tabs) {
      const id = tabs.getAttribute("data-tabs");
      tabs.querySelectorAll("[data-tab]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          tabs.querySelectorAll("[data-tab]").forEach(function (other) { other.classList.remove("is-on"); });
          btn.classList.add("is-on");
          ["pulse", "headlines", "markets"].forEach(function (name) {
            const panel = root.querySelector('[data-panel="' + id + "-" + name + '"]');
            if (panel) panel.hidden = name !== btn.getAttribute("data-tab");
          });
        });
      });
    });
  }

  function renderDesk(data) {
    const takeaway = data.takeaway || {};
    $("takeaway").innerHTML =
      '<p class="kicker">Today\'s Takeaway</p><p style="margin:0.7rem 0 0;line-height:1.5">' +
      esc(takeaway.verdict || "Takeaway N/A") +
      '</p><p class="muted" style="margin:0.45rem 0 0;font-size:0.92rem">' +
      esc(takeaway.impact || "") +
      "</p>" +
      (takeaway.history
        ? '<p style="margin:0.45rem 0 0;font-size:0.92rem">' + esc(takeaway.history) + ' <a href="' + esc(takeaway.shockUrl || "../shock-study/") + '" style="color:var(--accent)">Shock Study</a></p>'
        : "") +
      '<p class="muted" style="margin:0.7rem 0 0;font-size:0.75rem">Research only. Not investment advice.</p>';

    const index = data.index || {};
    $("index-card").innerHTML =
      '<p class="kicker">India Risk Index</p><div class="gauge-wrap" style="margin-top:0.6rem">' +
      gauge(index.score, index.band) +
      "<div><div class=\"" + bandClass(index.band) + '" style="letter-spacing:0.16em;text-transform:uppercase;font-size:0.85rem">' +
      esc(index.band || "N/A") +
      '</div><p style="font-family:var(--serif);font-size:1.7rem;margin:0.7rem 0 0">Seven theatres. One reading.</p>' +
      '<div class="stats"><div><div class="stat-label">Vs yesterday</div><div class="stat-value">' +
      (index.change == null ? "N/A" : (index.change > 0 ? "+" : "") + index.change.toFixed(1)) +
      '</div></div><div><div class="stat-label">High Alert</div><div class="stat-value">' +
      esc(data.highAlertCount == null ? "N/A" : data.highAlertCount) +
      '</div></div><div><div class="stat-label">Quotes matched</div><div class="stat-value">' +
      esc(data.matchedQuotes == null ? "N/A" : data.matchedQuotes) +
      '</div></div></div><p class="muted" style="margin:0.9rem 0 0;font-size:0.78rem">Score day ' +
      esc(index.day || "N/A") +
      " · Last updated " +
      esc(data.updatedAtIst || formatIst(data.updatedAt)) +
      '</p><p class="muted" style="margin:0.2rem 0 0;font-size:0.78rem">' +
      esc(data.eventsSource || "Event source N/A") +
      "</p>" +
      (data.eventsError ? '<p class="status-banner">Live events stale: ' + esc(data.eventsError) + "</p>" : "") +
      "</div></div>" +
      thermometer(index.score, data.themes || []);

    const ranked = (data.themes || []).slice().sort(function (a, b) { return (b.score || -1) - (a.score || -1); });
    $("drivers").innerHTML =
      '<p class="kicker">Today</p><h2 style="font-size:1.8rem;margin-top:0.3rem">What\'s driving today\'s reading</h2><p class="muted" style="font-size:0.88rem">Each bar is one theatre\'s risk score (0–100). Weighted together they make the India Risk Index.</p>' +
      ranked
        .map(function (theme) {
          const sub = theme.subtheme;
          return (
            '<div class="bar-row"><div class="bar-meta"><span>' + esc(theme.short) + "</span><span>" + (theme.score == null ? "N/A" : theme.score.toFixed(1)) +
            '</span></div><div class="bar"><i style="width:' + (theme.score || 0) + "%;background:" + bandColor(theme.score) + '"></i><span class="tick" style="left:30%"></span><span class="tick" style="left:60%"></span></div>' +
            '<div class="muted" style="font-size:0.72rem;margin-top:0.2rem">' + esc(theme.band || "N/A") + " · " + changeLabel(theme.change) + " · " + Math.round((theme.weight || 0) * 100) + "% weight" +
            (theme.score == null ? "" : " · " + theme.score.toFixed(1) + " × " + Math.round((theme.weight || 0) * 100) + "% = " + ((theme.score * theme.weight) || 0).toFixed(2) + " pts") +
            "</div>" +
            (sub
              ? '<div class="muted" style="font-size:0.72rem;margin-top:0.25rem">US–Iran–Israel ' + (sub.score == null ? "N/A" : sub.score.toFixed(1)) + " · " + esc(sub.band || "N/A") + " · tracked inside Middle East. Not added to the index again.</div>"
              : "") +
            ((theme.countries || [])
              .map(function (c) {
                return '<div class="muted" style="font-size:0.72rem">' + esc(c.name) + " " + (c.score == null ? "N/A" : c.score.toFixed(1)) + " · " + (c.events == null ? "N/A" : c.events) + " events</div>";
              })
              .join("")) +
            "</div>"
          );
        })
        .join("");

    $("ticker").innerHTML = (data.timeline || [])
      .slice(0, 4)
      .map(function (item) {
        return '<a class="card headline" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer">' + esc(item.title) + '<span class="muted" style="display:block;margin-top:0.3rem;font-size:0.75rem">' + esc(item.source || "Source") + " · " + esc(item.publishedAt ? formatIst(item.publishedAt) : "time not in source") + "</span></a>";
      })
      .join("");

    $("facts").innerHTML = (data.facts || [])
      .map(function (fact) {
        const value = (fact.prefix || "") + fmt(fact.value, fact.digits || 0) + (fact.suffix || "");
        return '<article class="card pad"><p class="kicker">' + esc(fact.kicker) + '</p><div class="fact-value">' + esc(value) + '</div><p style="margin:0.45rem 0 0;font-size:0.92rem">' + esc(fact.title) + '</p><a class="cite" href="' + esc(fact.href) + '" target="_blank" rel="noopener noreferrer">' + esc(fact.cite) + "</a></article>";
      })
      .join("");

    $("heat-bars").innerHTML = (data.themes || [])
      .map(function (theme) {
        return '<div class="bar-row"><div class="bar-meta"><span>' + esc(theme.short) + '</span><span class="' + bandClass(theme.band) + '">' + (theme.score == null ? "N/A" : theme.score.toFixed(1)) + '</span></div><div class="bar"><i style="width:' + (theme.score || 0) + '%;background:#7dd3fc"></i></div></div>';
      })
      .join("");

    $("theme-grid").innerHTML = (data.themes || []).map(themePanel).join("");
    bindTabs($("theme-grid"));

    const histState = { days: 90 };
    function drawHistory() {
      const slice = (data.indexHistory || []).slice(-histState.days);
      $("history-chart").innerHTML =
        '<div class="toolbar"><div><p class="kicker">Risk versus market</p><h2 style="font-size:1.8rem">Index and Nifty 50</h2></div><div class="tabs"><button class="chip' + (histState.days === 30 ? " is-on" : "") + '" data-days="30" type="button">30d</button><button class="chip' + (histState.days === 90 ? " is-on" : "") + '" data-days="90" type="button">90d</button></div></div>' +
        lineChart(slice, data.niftyHistory || [], 240) +
        '<div class="muted" style="display:flex;justify-content:space-between;font-size:0.75rem;margin-top:0.4rem"><span>' + esc((slice[0] || {}).day || "") + "</span><span>" + esc((slice[slice.length - 1] || {}).day || "") + "</span></div>" +
        '<p class="muted" style="font-size:0.75rem">White: India Risk Index, from ' + fmt(Math.min.apply(null, slice.map(function (p) { return p.score; }).filter(function (v) { return v != null; })), 1) + " to " + fmt(Math.max.apply(null, slice.map(function (p) { return p.score; }).filter(function (v) { return v != null; })), 1) + ". Cyan: Nifty 50 close, scaled independently.</p>";
      $("history-chart").querySelectorAll("[data-days]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          histState.days = Number(btn.getAttribute("data-days"));
          drawHistory();
        });
      });
    }
    drawHistory();

    const themeState = { id: ((data.themeCharts || [])[0] || {}).id, days: 90 };
    function drawTheme() {
      const chart = (data.themeCharts || []).find(function (item) { return item.id === themeState.id; }) || (data.themeCharts || [])[0];
      if (!chart) {
        $("theme-chart").innerHTML = '<p class="muted">Theme history is not ready yet.</p>';
        return;
      }
      const slice = (chart.history || []).slice(-themeState.days);
      $("theme-chart").innerHTML =
        '<div class="toolbar"><div><p class="kicker">Theme versus market</p><h2 style="font-size:1.8rem">' + esc(chart.name) + '</h2></div><div class="tabs"><select id="theme-select">' +
        (data.themeCharts || []).map(function (item) { return '<option value="' + esc(item.id) + '"' + (item.id === chart.id ? " selected" : "") + ">" + esc(item.name) + "</option>"; }).join("") +
        '</select><button class="chip' + (themeState.days === 30 ? " is-on" : "") + '" data-days="30" type="button">30d</button><button class="chip' + (themeState.days === 90 ? " is-on" : "") + '" data-days="90" type="button">90d</button></div></div>' +
        lineChart(slice, chart.market || [], 220) +
        '<div class="muted" style="display:flex;justify-content:space-between;font-size:0.75rem;margin-top:0.4rem"><span>' + esc((slice[0] || {}).day || "") + "</span><span>" + esc((slice[slice.length - 1] || {}).day || "") + "</span></div>" +
        '<p class="muted" style="font-size:0.75rem">White: theme risk score. Cyan: ' + esc(chart.marketLabel) + " close, scaled independently. Co-movement is not causation.</p>";
      $("theme-select").addEventListener("change", function (event) {
        themeState.id = event.target.value;
        drawTheme();
      });
      $("theme-chart").querySelectorAll("[data-days]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          themeState.days = Number(btn.getAttribute("data-days"));
          drawTheme();
        });
      });
    }
    drawTheme();

    $("markets").innerHTML = (data.quotes || [])
      .map(function (q) {
        return (
          '<article class="card pad"><div class="muted" style="font-size:0.75rem">' + esc(q.label) + '</div><div class="quote-price">' + fmtPrice(q.price, q.id) +
          '</div><div class="' + (q.changePct == null ? "muted" : q.changePct >= 0 ? "band-calm" : "band-alert") + '">' +
          (q.changePct == null && q.id === "USDINR" ? "Once-a-day fixing" : fmtPct(q.changePct)) +
          '</div><div class="muted" style="margin-top:0.4rem;font-size:0.72rem">' + esc(q.source || "Source N/A") + " · " + esc(formatIst(q.asOf)) +
          '</div><div class="' + (q.verifyStatus === "gap" ? "band-alert" : q.verifyStatus === "matched" ? "band-calm" : "muted") + '" style="font-size:0.72rem">Check ' +
          fmtPrice(q.checkPrice, q.id) + (q.gapPct == null ? "" : " · " + Number(q.gapPct).toFixed(3) + "%") +
          "</div>" +
          (q.note ? "<details class=\"muted\" style=\"margin-top:0.4rem;font-size:0.72rem\"><summary style=\"color:var(--accent);cursor:pointer\">Note</summary><p>" + esc(q.note) + "</p></details>" : "") +
          "</article>"
        );
      })
      .join("");

    const brief = data.brief || {};
    $("brief").innerHTML =
      '<p class="kicker">Evening note</p><h2 style="font-size:1.7rem">' + esc(brief.title || "Daily brief N/A") + "</h2>" +
      ((brief.bullets || []).length
        ? (brief.bullets || []).map(function (line) { return '<p class="brief-line">' + esc(line) + "</p>"; }).join("")
        : '<p class="muted">Brief N/A</p>') +
      '<a href="brief.html" style="color:var(--accent);font-size:0.9rem">Archive</a>';

    $("timeline").innerHTML =
      '<p class="kicker">Latest feed</p><h2 style="font-size:1.7rem">Timeline</h2><div style="margin-top:0.7rem">' +
      (data.timeline || [])
        .slice(0, 5)
        .map(function (item) {
          return '<a class="headline" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer" style="padding:0.35rem 0">' + esc(item.title) + '<span class="muted" style="display:block;font-size:0.75rem">' + esc(item.themeId) + " · " + esc(item.publishedAt ? formatIst(item.publishedAt) : "time not in source") + "</span></a>";
        })
        .join("") +
      '</div><a href="timeline.html" style="color:var(--accent);font-size:0.9rem">Full feed</a>';
  }

  function renderTimeline(data) {
    const themes = [{ id: "all", name: "All" }].concat((data.themes || []).map(function (t) { return { id: t.id, name: t.short }; })).concat([{ id: "usiranisrael", name: "US–Iran–Israel" }]);
    let current = "all";
    function draw() {
      $("timeline-filters").innerHTML = themes
        .map(function (t) {
          return '<button class="chip' + (current === t.id ? " is-on" : "") + '" type="button" data-theme="' + esc(t.id) + '">' + esc(t.name) + "</button>";
        })
        .join("");
      const rows = (data.timeline || []).filter(function (item) { return current === "all" || item.themeId === current; });
      $("timeline-list").innerHTML = rows.length
        ? rows
            .map(function (item) {
              return '<a class="card headline" href="' + esc(item.url) + '" target="_blank" rel="noopener noreferrer"><span class="kicker">' + esc(item.themeId) + "</span><div style=\"margin-top:0.35rem\">" + esc(item.title) + '</div><span class="muted" style="display:block;margin-top:0.3rem;font-size:0.75rem">' + esc(item.source || "Source") + " · " + esc(item.publishedAt ? formatIst(item.publishedAt) : "time not in source") + "</span></a>";
            })
            .join("")
        : '<p class="muted">No headlines stored for this filter.</p>';
      $("timeline-filters").querySelectorAll("[data-theme]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          current = btn.getAttribute("data-theme");
          draw();
        });
      });
    }
    draw();
  }

  function renderBrief(briefs) {
    const items = briefs.items || [];
    $("brief-list").innerHTML = items.length
      ? items
          .map(function (item) {
            return '<article class="card pad" style="margin-bottom:0.8rem"><p class="kicker">' + esc(item.day) + "</p><h2 style=\"font-size:1.6rem\">" + esc(item.title) + "</h2>" + (item.bullets || []).map(function (line) { return '<p class="brief-line">' + esc(line) + "</p>"; }).join("") + "</article>";
          })
          .join("")
      : '<p class="muted">Brief archive N/A</p>';
  }

  function renderSources(data) {
    $("sources-list").innerHTML = (data.quotes || [])
      .map(function (q) {
        return (
          '<article class="card pad" style="margin-bottom:0.7rem"><div class="toolbar"><strong>' + esc(q.label) + "</strong><span class=\"" + (q.verifyStatus === "gap" ? "band-alert" : q.verifyStatus === "matched" ? "band-calm" : "muted") + '">' +
          fmtPrice(q.price, q.id) +
          " · " +
          esc(q.verifyStatus || "na") +
          '</span></div><p class="muted" style="font-size:0.82rem">' +
          esc(q.source || "N/A") +
          " · " +
          esc(formatIst(q.asOf)) +
          "</p><p class=\"muted\" style=\"font-size:0.82rem\">Cross-check: " +
          fmtPrice(q.checkPrice, q.id) +
          " · " +
          esc(q.checkSource || "N/A") +
          " · gap " +
          (q.gapPct == null ? "N/A" : Number(q.gapPct).toFixed(3) + "%") +
          "</p>" +
          (q.note ? "<p style=\"font-size:0.82rem\">" + esc(q.note) + "</p>" : "") +
          "</article>"
        );
      })
      .join("");
  }

  function fail(message) {
    const main = document.querySelector("main");
    if (main) {
      const note = document.createElement("p");
      note.className = "shell status-banner";
      note.textContent = message;
      main.prepend(note);
    }
  }

  function renderSnapshot(data) {
    const index = data.index || {};
    const themes = (data.themes || []).slice().sort(function (a, b) { return (b.score || -1) - (a.score || -1); });
    const driver = themes[0] || {};
    const headline = ((driver.drivers || [])[0] || (driver.headlines || [])[0] || {}).title || "Driving headline N/A";
    const lines = [
      "India Risk Index is " + (index.score == null ? "N/A" : index.score.toFixed(1)) + " (" + (index.band || "N/A") + ") on " + (index.day || "N/A") + ".",
      "Biggest driver today: " + (driver.short || "N/A") + (driver.score == null ? "" : " at " + driver.score.toFixed(1)) + ". " + headline,
      (data.takeaway && data.takeaway.impact) || "Market channel N/A.",
    ];
    $("snapshot").innerHTML =
      '<p class="kicker">Today\'s risk snapshot</p>' +
      '<h2 style="font-size:1.8rem;margin-top:0.35rem">' + esc(index.band || "N/A") + " · " + (index.score == null ? "N/A" : index.score.toFixed(1)) + "</h2>" +
      lines.map(function (line) { return '<p style="margin:0.45rem 0 0;line-height:1.45">' + esc(line) + "</p>"; }).join("") +
      '<p class="muted" style="margin:0.7rem 0 0;font-size:0.78rem">Last updated ' + esc(data.updatedAtIst || formatIst(data.updatedAt)) + ". Educational reading, not investment advice.</p>";
  }

  function cardHtml(item) {
    if (!item) return "";
    return '<article class="card pad"><div class="muted" style="font-size:0.75rem">' + esc(item.label) + '</div><div class="quote-price">' + (item.price == null ? "N/A" : Number(item.price).toLocaleString("en-IN", { maximumFractionDigits: 2 })) + '</div><div class="muted" style="font-size:0.75rem">' + esc(item.unit || "") + "</div><div class=\"muted\" style=\"margin-top:0.35rem;font-size:0.72rem\">" + esc(item.source || "N/A") + " · as of " + esc(item.asOfIst || "N/A") + '</div><p class="muted" style="font-size:0.72rem">' + esc(item.note || "") + "</p></article>";
  }

  function renderMarket(panel, history) {
    const ids = ["gold24k", "gold22k", "silver", "brent", "wti", "brentInr", "nifty", "banknifty", "vix", "usdinr", "gsec10y"];
    $("market-panel").innerHTML = ids.map(function (id) { return cardHtml(panel[id]); }).join("");
    const fii = panel.fii || {};
    if (!fii.ok) {
      $("fii-panel").innerHTML = '<p class="kicker">FII / DII</p><p>' + esc(fii.note || "FII/DII data is unavailable.") + "</p>";
    } else {
      const latest = fii.latest || {};
      $("fii-panel").innerHTML =
        '<p class="kicker">FII / DII cash market</p><h2 style="font-size:1.6rem">Daily net flows</h2>' +
        '<p class="muted">' + esc(fii.source) + " · as of " + esc(fii.asOfIst) + " · " + esc(fii.unit) + (fii.stale ? " · previous print" : "") + "</p>" +
        '<div class="markets" style="margin-top:0.7rem">' +
        cardHtml({ label: "FII/FPI buy", price: latest.fiiBuy, unit: "INR crore", source: fii.source, asOfIst: fii.asOfIst, note: "Gross buy" }) +
        cardHtml({ label: "FII/FPI sell", price: latest.fiiSell, unit: "INR crore", source: fii.source, asOfIst: fii.asOfIst, note: "Gross sell" }) +
        cardHtml({ label: "FII/FPI net", price: latest.fiiNet, unit: "INR crore", source: fii.source, asOfIst: fii.asOfIst, note: "Net buy/sell" }) +
        cardHtml({ label: "DII buy", price: latest.diiBuy, unit: "INR crore", source: fii.source, asOfIst: fii.asOfIst, note: "Gross buy" }) +
        cardHtml({ label: "DII sell", price: latest.diiSell, unit: "INR crore", source: fii.source, asOfIst: fii.asOfIst, note: "Gross sell" }) +
        cardHtml({ label: "DII net", price: latest.diiNet, unit: "INR crore", source: fii.source, asOfIst: fii.asOfIst, note: "Net buy/sell" }) +
        "</div>" +
        "<p>FII month-to-date net: " + (fii.fii && fii.fii.mtd != null ? fii.fii.mtd : "N/A") + " · year-to-date net: " + (fii.fii && fii.fii.ytd != null ? fii.fii.ytd : "N/A") + "</p>" +
        "<p>DII month-to-date net: " + (fii.dii && fii.dii.mtd != null ? fii.dii.mtd : "N/A") + " · year-to-date net: " + (fii.dii && fii.dii.ytd != null ? fii.dii.ytd : "N/A") + "</p>" +
        '<p class="muted">' + esc((fii.fii && fii.fii.note) || fii.note || "") + "</p>";
    }
    const series = (history && history.nifty) || [];
    const gold = (history && history.gold24k) || [];
    $("market-chart").innerHTML =
      '<p class="kicker">History</p><h2 style="font-size:1.6rem">Nifty 50 and IBJA gold</h2>' +
      lineChart(series.map(function (p) { return { day: p.day, score: p.value }; }), gold.map(function (p) { return { day: p.day, close: p.value }; }), 220) +
      '<p class="muted" style="font-size:0.75rem">White: Nifty 50. Cyan: IBJA 999 gold per 10g. Scaled independently. History keeps growing as daily prints are stored.</p>';
    const fiiHist = (history && history.fiiDaily) || [];
    if (fiiHist.length) {
      $("market-chart").innerHTML +=
        '<p class="muted" style="margin-top:0.7rem;font-size:0.8rem">FII net history, INR crore: ' +
        fiiHist.map(function (row) { return esc(row.day) + " " + (row.fiiNet == null ? "N/A" : row.fiiNet); }).join(" · ") +
        (fiiHist.length < 2 ? ". The chart fills as later sessions are stored." : "") +
        "</p>";
    }
  }

  function signed(n) {
    if (n == null || Number.isNaN(n)) return "N/A";
    return (n > 0 ? "+" : "") + n.toFixed(2) + "%";
  }

  function renderCalculator(calc) {
    const box = $("calculator");
    if (!calc) {
      box.innerHTML = '<p class="muted">Calculator basis is not available yet.</p>';
      return;
    }
    const themeMap = {
      mideast: "Middle East/oil",
      pakistan: "Pakistan/terror",
      china: "China",
      tariffs: "US trade",
    };
    box.innerHTML =
      '<div class="calc-grid">' +
      '<label>Event type<select id="calc-event"><option value="">No event overlay</option><option value="mideast">Middle East war / oil shock</option><option value="pakistan">Pakistan conflict</option><option value="china">China border</option><option value="tariffs">US tariffs</option></select></label>' +
      '<label>Oil price change %<input id="calc-oil" type="number" step="0.5" value="0"></label>' +
      '<label>USD/INR change %<input id="calc-fx" type="number" step="0.1" value="0"></label>' +
      '<label>FII net outflow, INR crore<input id="calc-fii" type="number" step="100" value="0"></label>' +
      "</div>" +
      '<p class="muted" id="calc-method" style="margin-top:0.8rem"></p>' +
      '<div id="calc-out"></div>' +
      '<p class="muted">Educational estimate, not investment advice.</p>';

    function run() {
      const eventKey = $("calc-event").value;
      const oil = Number($("calc-oil").value || 0);
      const fx = Number($("calc-fx").value || 0);
      const fii = Number($("calc-fii").value || 0);
      const theme = themeMap[eventKey];
      const shock = ((calc.shock || {}).themes || {})[theme] || {};
      const regs = calc.regressions || {};
      const rows = [
        ["Nifty 50", "nifty"],
        ["OMCs", "omc"],
        ["Aviation", "aviation"],
        ["Paints", "paints"],
        ["IT", "it"],
        ["Defence", "defence"],
        ["Upstream oil", "upstream"],
        ["Metals", "metals"],
        ["Gold", "gold"],
        ["Silver", "silver"],
        ["USD/INR", "fx"],
      ];
      const fiiRule = calc.fiiRule || {};
      const html = rows.map(function (pair) {
        const label = pair[0];
        const key = pair[1];
        let bear = 0, base = 0, bull = 0;
        const hist = shock[key === "fx" ? "usdinr" : key === "gold" ? "goldinr" : key];
        if (hist) {
          bear += hist.bear || 0;
          base += hist.base || 0;
          bull += hist.bull || 0;
        }
        const reg = regs[key] || {};
        if (key === "fx") {
          bear += fx; base += fx; bull += fx;
        } else {
          if (reg.brentBeta != null) {
            bear += reg.brentBeta * oil;
            base += reg.brentBeta * oil;
            bull += reg.brentBeta * oil;
          }
          if (reg.fxBeta != null) {
            bear += reg.fxBeta * fx;
            base += reg.fxBeta * fx;
            bull += reg.fxBeta * fx;
          }
        }
        if (key === "nifty" && fii) {
          const units = fii / 1000;
          bear += (fiiRule.perThousandCroreBear || 0) * units;
          base += (fiiRule.perThousandCroreBase || 0) * units;
          bull += (fiiRule.perThousandCroreBull || 0) * units;
        }
        const missing = !hist && reg.brentBeta == null && key !== "fx";
        return "<tr><td>" + esc(label) + "</td><td>" + (missing && !oil && !fx && !fii ? "N/A" : signed(bear)) + "</td><td>" + (missing && !oil && !fx && !fii ? "N/A" : signed(base)) + "</td><td>" + (missing && !oil && !fx && !fii ? "N/A" : signed(bull)) + "</td></tr>";
      }).join("");
      $("calc-method").textContent = (calc.method || "") + " " + ((calc.shock || {}).note || "");
      $("calc-out").innerHTML = '<table class="range-table"><thead><tr><th>Market</th><th>Bear</th><th>Base</th><th>Bull</th></tr></thead><tbody>' + html + "</tbody></table>";
    }
    ["calc-event", "calc-oil", "calc-fx", "calc-fii"].forEach(function (id) {
      $(id).addEventListener("input", run);
      $(id).addEventListener("change", run);
    });
    run();
  }

  Promise.all([
    fetch("data/snapshot.json", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("snapshot missing");
      return r.json();
    }),
    fetch("data/market-panel.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
    fetch("data/market-history.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
    fetch("data/calculator.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
    page === "brief"
      ? fetch("data/briefs.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : { items: [] }; })
      : Promise.resolve(null),
  ])
    .then(function (pair) {
      const data = pair[0];
      const stamp = document.getElementById("updated");
      if (stamp) stamp.textContent = "Last updated " + (data.updatedAtIst || formatIst(data.updatedAt));
      if (page === "desk") {
        renderSnapshot(data);
        renderDesk(data);
        if (pair[1]) renderMarket(pair[1], pair[2] || {});
        else if ($("market-panel")) $("market-panel").innerHTML = '<p class="muted">Market panel data is not available yet.</p>';
        renderCalculator(pair[3]);
      }
      if (page === "timeline") renderTimeline(data);
      if (page === "sources") renderSources(data);
      if (page === "brief") renderBrief(pair[4] || { items: data.brief ? [data.brief] : [] });
    })
    .catch(function () {
      fail("Risk data could not be loaded. The last published snapshot is unavailable.");
    });
})();
