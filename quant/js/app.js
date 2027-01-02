(function () {
  const state = { snap: null, xray: {}, funds: [], universe: "nifty50" };

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmt(n, d) {
    if (n == null || Number.isNaN(Number(n))) return "N/A";
    return Number(n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(n) {
    if (n == null) return "N/A";
    return (n > 0 ? "+" : "") + Number(n).toFixed(2) + "%";
  }
  function cls(n) {
    if (n == null) return "";
    return n > 0 ? "up" : n < 0 ? "down" : "";
  }

  function renderPulse() {
    document.getElementById("pulse").innerHTML = (state.snap.pulse || []).map(function (q) {
      return '<article class="quote"><div class="muted">' + esc(q.exchange) + " · " + esc(q.name) + '</div><div class="price">' + fmt(q.price, 2) + '</div><div class="' + cls(q.changePct) + '">' + pct(q.changePct) + '</div><div class="muted" style="font-size:0.75rem;margin-top:6px">' + esc(q.source || "N/A") + " · as of " + esc(q.asOfIst || "N/A") + (q.stale ? " · previous print" : "") + "</div></article>";
    }).join("");
  }

  function renderScan() {
    const scan = ((state.snap.scans || {})[state.universe]) || { rows: [] };
    const rows = scan.rows || [];
    document.getElementById("scan").innerHTML =
      '<p class="muted">' + esc(scan.label || "") + " · " + esc(scan.source || "") + " · delayed</p>" +
      "<table class=\"scan-table\"><thead><tr><th>Symbol</th><th>Name<span class=\"scan-meta muted\">As of</span></th><th>Price<span class=\"scan-meta muted\">Change</span></th><th>Change</th><th>As of</th></tr></thead><tbody>" +
      rows.map(function (r) {
        return '<tr><td><button type="button" data-symbol="' + esc(r.symbol) + '">' + esc(r.symbol) + "</button></td><td>" + esc(r.name) + '<div class="scan-meta muted">' + esc(r.asOfIst || "N/A") + "</div></td><td>" + fmt(r.price, 2) + '<div class="scan-meta ' + cls(r.changePct) + '">' + pct(r.changePct) + "</div></td><td class=\"" + cls(r.changePct) + '">' + pct(r.changePct) + "</td><td>" + esc(r.asOfIst || "N/A") + "</td></tr>";
      }).join("") +
      "</tbody></table>";
    document.querySelectorAll("[data-symbol]").forEach(function (btn) {
      btn.addEventListener("click", function () { openXray(btn.getAttribute("data-symbol")); });
    });
  }

  function openXray(query) {
    const q = String(query || "").trim().toUpperCase();
    const hit = (state.snap.universe || []).find(function (row) {
      return row.symbol === q || String(row.name).toUpperCase().indexOf(q) >= 0;
    });
    const box = document.getElementById("xray");
    if (!hit) {
      box.innerHTML = '<p class="muted">No stored scorecard for "' + esc(query) + '". This static desk covers Nifty 50 and Nifty Next 50. Other tickers stay N/A.</p>';
      return;
    }
    const card = state.xray[hit.symbol];
    if (!card) {
      box.innerHTML = '<p class="muted">' + esc(hit.symbol) + " scorecard is N/A in the latest snapshot.</p>";
      return;
    }
    box.innerHTML =
      "<h3>" + esc(card.name) + " · " + esc(card.symbol) + "</h3>" +
      '<p class="price">' + fmt(card.price, 2) + ' <span class="' + cls(card.changePct) + '">' + pct(card.changePct) + "</span></p>" +
      '<p class="muted">' + esc(card.source) + " · as of " + esc(card.asOfIst) + " · delayed</p>" +
      "<p><strong>" + esc(card.verdict) + "</strong> · score " + (card.score == null ? "N/A" : card.score) + " · " + esc(card.coverage) + "</p>" +
      "<p class=\"muted\">" + esc(card.reason) + "</p>" +
      (card.metrics || []).map(function (m) {
        return '<div class="metric"><div>' + esc(m.pillar) + " · " + esc(m.metric) + "</div><div>" + esc(m.actual) + "</div><div>" + esc(m.status) + "</div></div>";
      }).join("");
  }

  function navDateNote(value) {
    const parsed = Date.parse(String(value || "").replace(/-/g, " "));
    if (!parsed) return "";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return parsed > today.getTime() ? " · date published by AMFI, later than today" : "";
  }

  function searchFunds(query) {
    const q = String(query || "").trim().toLowerCase();
    const box = document.getElementById("fund-results");
    if (!q) {
      box.innerHTML = '<p class="muted">Type a fund name or AMFI code.</p>';
      return;
    }
    const hits = state.funds.filter(function (f) {
      return String(f.code) === q || String(f.name).toLowerCase().indexOf(q) >= 0;
    }).slice(0, 20);
    if (!hits.length) {
      box.innerHTML = '<p class="muted">No AMFI scheme matched.</p>';
      return;
    }
    box.innerHTML = hits.map(function (f) {
      const scored = (state.snap.fundScores || {})[f.code];
      return '<article class="quote" style="margin-top:8px"><strong>' + esc(f.name) + "</strong><div class=\"muted\">" + esc(f.plan) + " " + esc(f.option) + " · code " + esc(f.code) + '</div><div class="price">' + fmt(f.nav, 4) + '</div><div class="muted">AMFI NAV · ' + esc(f.navDate || "N/A") + navDateNote(f.navDate) + "</div>" +
        (scored ? "<p>Screen score " + esc(scored.score) + " · 1Y " + (scored.return1y == null ? "N/A" : scored.return1y + "%") + " · drawdown " + esc(scored.maxDrawdown) + "% · " + esc(scored.source) + "</p>" : "<p class=\"muted\">NAV shown. A history score is stored only for the screened Direct Growth set; others stay unscored rather than estimated.</p>") +
        "</article>";
    }).join("");
  }

  document.getElementById("search-form").addEventListener("submit", function (event) {
    event.preventDefault();
    openXray(document.getElementById("q").value);
  });
  document.getElementById("fund-form").addEventListener("submit", function (event) {
    event.preventDefault();
    searchFunds(document.getElementById("fund-q").value);
  });
  document.querySelectorAll("[data-universe]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.universe = btn.getAttribute("data-universe");
      document.querySelectorAll("[data-universe]").forEach(function (other) { other.classList.toggle("on", other === btn); });
      renderScan();
    });
  });

  Promise.all([
    fetch("data/snapshot.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
    fetch("data/xray.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
    fetch("data/funds.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
  ]).then(function (pair) {
    state.snap = pair[0];
    state.xray = pair[1] || {};
    state.funds = (pair[2] && pair[2].funds) || [];
    document.getElementById("updated").textContent = "Last updated " + (state.snap.updatedAtIst || "N/A") + " · delayed data";
    document.getElementById("chips").innerHTML = ["RELIANCE", "TCS", "HDFCBANK", "HAL", "INFY"].map(function (s) {
      return '<button type="button" data-chip="' + s + '">' + s + "</button>";
    }).join("");
    document.querySelectorAll("[data-chip]").forEach(function (btn) {
      btn.addEventListener("click", function () { openXray(btn.getAttribute("data-chip")); });
    });
    renderPulse();
    renderScan();
  }).catch(function () {
    document.getElementById("updated").textContent = "Quant data could not be loaded.";
  });
})();
