(function () {
  const DATA_URL = "../../data/blackrock.json";

  function moneyMillions(value) {
    return Number(value).toLocaleString("en-US");
  }

  function sourceLink(sources, key) {
    const item = sources[key];
    if (!item) return "";
    return '<a class="cite" href="' + item.url + '" target="_blank" rel="noopener noreferrer">' + item.label + "</a>";
  }

  function observeReveals() {
    const nodes = Array.from(document.querySelectorAll(".reveal"));
    if (!("IntersectionObserver" in window)) {
      nodes.forEach(function (node) { node.classList.add("is-visible"); });
      return;
    }
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
    nodes.forEach(function (node) { observer.observe(node); });
  }

  function animateCounters() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelectorAll("[data-count]").forEach(function (node) {
      const target = Number(node.getAttribute("data-count"));
      const decimals = Number(node.getAttribute("data-decimals") || "0");
      const prefix = node.getAttribute("data-prefix") || "";
      const suffix = node.getAttribute("data-suffix") || "";
      function paint(value) {
        node.textContent = prefix + value.toFixed(decimals) + suffix;
      }
      if (reduce) {
        paint(target);
        return;
      }
      const start = performance.now();
      const duration = 1100;
      function tick(now) {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        paint(target * eased);
        if (t < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  function chartDefaults() {
    if (!window.Chart) return;
    Chart.defaults.color = "#a3a3a3";
    Chart.defaults.borderColor = "rgba(255,255,255,0.08)";
    Chart.defaults.font.family = "Inter, system-ui, sans-serif";
  }

  function makeChart(id, config) {
    const canvas = document.getElementById(id);
    if (!canvas || !window.Chart) return null;
    return new Chart(canvas, config);
  }

  function yoyText(metric) {
    const sign = metric.yoyPct > 0 ? "+" : "";
    if (metric.yoyKind === "percentage_points") return sign + metric.yoyPct.toFixed(1) + " pp vs 9M 2025";
    return sign + metric.yoyPct.toFixed(1) + "% vs 9M 2025";
  }

  function renderYtd(data) {
    const block = data.ytd2026;
    const grid = document.getElementById("ytd-grid");
    if (!block || !grid) return;
    grid.innerHTML = block.metrics.map(function (metric) {
      return '<article class="ytd-card reveal"><p class="stat-kicker">' + metric.label + '</p><p class="stat-value">' + metric.display2026 + '</p><p class="ytd-compare">9M 2025: ' + metric.display2025 + '</p><span class="ytd-change">' + yoyText(metric) + '</span><p class="stat-note">Nine months ended 30 Sep 2026</p></article>';
    }).join("");
  }

  function renderTakeaways(data) {
    const items = [
      ["Scale is the product", "AUM was $14.042 trillion at 31 Dec 2025 and $15.488 trillion at 30 Sep 2026.", "10k2025"],
      ["Clients kept adding", "Net inflows were $698 billion in 2025, after $641 billion in 2024.", "10k2025"],
      ["ETFs carry the franchise", "ETF AUM was $5.468 trillion at year-end 2025, 38.9% of total AUM.", "10k2025"],
      ["GAAP profit dipped", "FY2025 GAAP operating income was $7,045 million, with a 29.1% margin. As-adjusted operating income was $9,600 million.", "10k2025"],
      ["India is a foothold", "Jio BlackRock Mutual Fund AUM was ₹15,218.05 crore at 31 Mar 2026. AMFI industry AUM was ₹88,88,835 crore at 30 Nov 2026.", "jbrAr"]
    ];
    document.getElementById("takeaways-grid").innerHTML = items.map(function (item) {
      return '<article class="takeaway reveal"><p class="card-kicker">Takeaway</p><h3>' + item[0] + "</h3><p>" + item[1] + "</p>" + sourceLink(data.sources, item[2]) + "</article>";
    }).join("");
  }

  function renderFacts(data) {
    const facts = [
      ["Index assets, thin fees", "In 2025, non-ETF index was 29% of average AUM and 7% of base fees and securities lending revenue.", "10k2025"],
      ["Private markets punch above AUM", "Private markets were 2% of average AUM and 12% of base fees and securities lending revenue in 2025.", "10k2025"],
      ["A record inflow year", "BlackRock reported $698 billion of net inflows in 2025, described in the Form 10-K as a record.", "10k2025"],
      ["Two legal filers", "After the 2024 reorganisation, SEC filings for BlackRock, Inc. use CIK 0002012383. Earlier filings used CIK 0001364742.", "10k2025"]
    ];
    document.getElementById("fact-grid").innerHTML = facts.map(function (item) {
      return '<article class="fact-card reveal"><p class="card-kicker">Did you know?</p><h3>' + item[0] + "</h3><p>" + item[1] + "</p>" + sourceLink(data.sources, item[2]) + "</article>";
    }).join("");
  }

  function renderModel(data) {
    const mix = data.revenueMix[data.revenueMix.length - 1];
    const cards = [
      ["Base fees", "$19,179 million", "Investment advisory, administration fees and securities lending. 79.2% of FY2025 revenue, derived."],
      ["Performance fees", "$1,424 million", "5.9% of FY2025 revenue, derived. Paid when returns clear a hurdle."],
      ["Technology", "$1,981 million", "Aladdin, eFront, Preqin and related subscriptions. Form 10-K: up 24% from 2024."],
      ["Distribution and other", "$1,632 million", "Distribution fees $1,355 million plus advisory and other revenue $277 million."]
    ];
    document.getElementById("model-cards").innerHTML = cards.map(function (card) {
      return '<article class="stat-card"><p class="stat-kicker">' + card[0] + '</p><p class="stat-value" style="font-size:1.8rem">' + card[1] + '</p><p class="stat-note">' + card[2] + '</p></article>';
    }).join("");

    makeChart("chart-mix", {
      type: "doughnut",
      data: {
        labels: ["Base fees and securities lending", "Performance fees", "Technology services", "Distribution fees", "Advisory and other"],
        datasets: [{
          data: [mix.baseFees, mix.performanceFees, mix.technology, mix.distribution, mix.advisoryOther],
          backgroundColor: ["#7dd3fc", "#f5f5f5", "#38bdf8", "#525252", "#a3a3a3"],
          borderWidth: 0
        }]
      },
      options: { plugins: { legend: { position: "bottom" } }, maintainAspectRatio: false }
    });

    makeChart("chart-revenue-stack", {
      type: "bar",
      data: {
        labels: data.revenueMix.map(function (row) { return String(row.year); }),
        datasets: [
          { label: "Base fees", data: data.revenueMix.map(function (row) { return row.baseFees; }), backgroundColor: "#7dd3fc" },
          { label: "Performance", data: data.revenueMix.map(function (row) { return row.performanceFees; }), backgroundColor: "#f5f5f5" },
          { label: "Technology", data: data.revenueMix.map(function (row) { return row.technology; }), backgroundColor: "#38bdf8" },
          { label: "Distribution", data: data.revenueMix.map(function (row) { return row.distribution; }), backgroundColor: "#525252" },
          { label: "Advisory and other", data: data.revenueMix.map(function (row) { return row.advisoryOther; }), backgroundColor: "#a3a3a3" }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { x: { stacked: true }, y: { stacked: true, title: { display: true, text: "USD millions" } } }
      }
    });

    const rows = data.revenueMix.map(function (row) {
      return "<tr><td>" + row.year + "</td><td>" + moneyMillions(row.baseFees) + "</td><td>" + moneyMillions(row.performanceFees) + "</td><td>" + moneyMillions(row.technology) + "</td><td>" + moneyMillions(row.distribution) + "</td><td>" + moneyMillions(row.advisoryOther) + "</td><td>" + moneyMillions(row.total) + "</td><td>" + row.baseFeesMethod + "</td></tr>";
    }).join("");
    document.getElementById("revenue-table").innerHTML = "<table class='data'><thead><tr><th>Year</th><th>Base fees</th><th>Performance</th><th>Technology</th><th>Distribution</th><th>Advisory and other</th><th>Total</th><th>Base-fee method</th></tr></thead><tbody>" + rows + "</tbody></table><p class='source-line'>USD millions. Sources: Forms 10-K named in the dataset. 2016–2019 base fees are derived.</p>";
  }

  function renderAum(data) {
    makeChart("chart-aum", {
      type: "bar",
      data: {
        labels: data.aum.map(function (row) { return String(row.year); }),
        datasets: [
          { type: "line", label: "Year-end AUM ($ trillion)", data: data.aum.map(function (row) { return row.total / 1e6; }), borderColor: "#7dd3fc", backgroundColor: "#7dd3fc", yAxisID: "y", tension: 0.25 },
          { type: "bar", label: "Net flows ($ billion)", data: data.aum.map(function (row) { return row.netFlows / 1e3; }), backgroundColor: "rgba(255,255,255,0.28)", yAxisID: "y1" }
        ]
      },
      options: {
        maintainAspectRatio: false,
        scales: {
          y: { title: { display: true, text: "AUM, $ trillion" } },
          y1: { position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "Net flows, $ billion" } }
        }
      }
    });

    makeChart("chart-product", {
      type: "bar",
      data: {
        labels: data.aum.map(function (row) { return String(row.year); }),
        datasets: [
          { label: "ETFs", data: data.aum.map(function (row) { return row.etf / 1e6; }), backgroundColor: "#7dd3fc" },
          { label: "Active", data: data.aum.map(function (row) { return row.active / 1e6; }), backgroundColor: "#f5f5f5" },
          { label: "Non-ETF index", data: data.aum.map(function (row) { return row.nonEtfIndex / 1e6; }), backgroundColor: "#525252" },
          { label: "Cash", data: data.aum.map(function (row) { return row.cash / 1e6; }), backgroundColor: "#a3a3a3" }
        ]
      },
      options: {
        maintainAspectRatio: false,
        scales: { x: { stacked: true }, y: { stacked: true, title: { display: true, text: "AUM, $ trillion" } } }
      }
    });

    const latest = data.latest;
    document.getElementById("aum-snapshots").innerHTML = [
      ["Q3 2026 net flows", "$205 billion", "Quarter ended 30 Sep 2026. Form 10-Q."],
      ["Last twelve months", "$869 billion", "Net inflows for the twelve months ended 30 Sep 2026. Form 10-Q reports $868,601 million."],
      ["Private markets", "$336 billion", "AUM at 30 Sep 2026. Form 10-Q. Subset of alternatives."]
    ].map(function (item) {
      return '<article class="stat-card"><p class="stat-kicker">' + item[0] + '</p><p class="stat-value" style="font-size:1.8rem">' + item[1] + '</p><p class="stat-note">' + item[2] + '</p></article>';
    }).join("");

    const rows = data.aum.map(function (row) {
      const pm = row.privateMarkets == null ? "N/A" : moneyMillions(row.privateMarkets);
      return "<tr><td>" + row.year + "</td><td>" + moneyMillions(row.total) + "</td><td>" + moneyMillions(row.netFlows) + "</td><td>" + moneyMillions(row.etf) + "</td><td>" + moneyMillions(row.active) + "</td><td>" + moneyMillions(row.nonEtfIndex) + "</td><td>" + moneyMillions(row.cash) + "</td><td>" + pm + "</td></tr>";
    }).join("");
    document.getElementById("aum-table").innerHTML = "<table class='data'><thead><tr><th>Year</th><th>Total AUM</th><th>Net flows</th><th>ETFs</th><th>Active</th><th>Non-ETF index</th><th>Cash</th><th>Private markets</th></tr></thead><tbody>" + rows + "</tbody></table><p class='source-line'>USD millions. Private markets are shown only where the Form 10-K reports that line on a comparable basis. N/A means not presented on that basis.</p>";
  }

  function renderEtf(data) {
    makeChart("chart-etf-share", {
      type: "line",
      data: {
        labels: data.aum.map(function (row) { return String(row.year); }),
        datasets: [{
          label: "ETF share of AUM (%)",
          data: data.aum.map(function (row) { return Number(((row.etf / row.total) * 100).toFixed(1)); }),
          borderColor: "#7dd3fc",
          backgroundColor: "rgba(125,211,252,0.15)",
          fill: true,
          tension: 0.25
        }]
      },
      options: { maintainAspectRatio: false, scales: { y: { title: { display: true, text: "Percent" } } } }
    });

    makeChart("chart-fee-mix", {
      type: "bar",
      data: {
        labels: data.feeMix2025.rows.map(function (row) { return row.label; }),
        datasets: [
          { label: "Share of base fees (%)", data: data.feeMix2025.rows.map(function (row) { return row.feeShare; }), backgroundColor: "#7dd3fc" },
          { label: "Share of average AUM (%)", data: data.feeMix2025.rows.map(function (row) { return row.aumShare; }), backgroundColor: "#525252" }
        ]
      },
      options: { maintainAspectRatio: false, scales: { y: { title: { display: true, text: "Percent" } } } }
    });

    const ye = data.peers.filter(function (row) { return row.asOf === "2025-12-31"; });
    const q3 = data.peers.filter(function (row) { return row.asOf === "2026-09-30"; });
    makeChart("chart-peers", {
      type: "bar",
      data: {
        labels: ["BlackRock", "Vanguard", "State Street"],
        datasets: [
          { label: "31 Dec 2025", data: ye.map(function (row) { return row.aumTrillion; }), backgroundColor: "#7dd3fc" },
          { label: "30 Sep 2026", data: q3.map(function (row) { return row.aumTrillion; }), backgroundColor: "#f5f5f5" }
        ]
      },
      options: { maintainAspectRatio: false, scales: { y: { title: { display: true, text: "AUM, $ trillion" } } } }
    });

    document.getElementById("peer-table").innerHTML = "<table class='data'><thead><tr><th>Manager</th><th>As of</th><th>AUM $T</th><th>Basis</th></tr></thead><tbody>" + data.peers.map(function (row) {
      return "<tr><td>" + row.name + "</td><td>" + row.asOf + "</td><td>" + row.aumTrillion + "</td><td>" + row.basis + "</td></tr>";
    }).join("") + "</tbody></table><p class='source-line'>Vanguard figures are official published AUM, not SEC filings. State Street 30 Sep 2026 AUM is labelled unaudited by the firm. BlackRock ETF AUM was $6.358 trillion at 30 Sep 2026; State Street reported ETF AUM of $2.286 trillion on the same date.</p>";
  }

  function renderDeals(data) {
    document.getElementById("deal-rail").innerHTML = data.acquisitions.map(function (deal) {
      return '<article class="deal-card"><p class="card-kicker">' + deal.closed.slice(0, 4) + '</p><h3>' + deal.name + '</h3><div class="deal-meta"><span>Announced ' + deal.announced + '</span><span>Closed ' + deal.closed + '</span></div><p>' + deal.price + '</p><p>' + deal.closeDetail + '</p><p>' + deal.rationale + '</p><p>' + deal.aumAdded + "</p>" + sourceLink(data.sources, deal.sources[0]) + "</article>";
    }).join("");
  }

  function renderProfit(data) {
    let chart;
    function draw(mode) {
      const labels = data.financials.map(function (row) { return String(row.year); });
      let datasets;
      let title;
      let caption;
      let source;
      if (mode === "adj") {
        title = "As-adjusted operating income and margin";
        caption = "Definitions changed. 2016–2020 and 2021–2025 come from different Form 10-K vintages.";
        source = "Source: FY2020 Form 10-K for 2016–2020 as-adjusted figures; FY2025 Form 10-K for 2021–2025 as-adjusted figures.";
        datasets = [
          { type: "bar", label: "As-adjusted operating income", data: data.financials.map(function (row) { return row.adjOperatingIncome; }), backgroundColor: "#7dd3fc", yAxisID: "y" },
          { type: "line", label: "As-adjusted margin %", data: data.financials.map(function (row) { return row.adjOperatingMargin; }), borderColor: "#f5f5f5", yAxisID: "y1" }
        ];
      } else if (mode === "capital") {
        title = "Dividends per share and cash buybacks";
        caption = "Buybacks are cash paid for share repurchases, USD millions.";
        source = "Source: Forms 10-K cash-flow statements and dividend-per-share disclosures cited in the dataset.";
        datasets = [
          { type: "bar", label: "Buybacks, $ millions", data: data.financials.map(function (row) { return row.buybacks; }), backgroundColor: "#7dd3fc", yAxisID: "y" },
          { type: "line", label: "Dividend per share, $", data: data.financials.map(function (row) { return row.dividendPerShare; }), borderColor: "#f5f5f5", yAxisID: "y1" }
        ];
      } else {
        title = "Revenue and GAAP operating income";
        caption = "USD millions. Fiscal year equals calendar year.";
        source = "Source: Forms 10-K. GAAP figures for 2016–2020 from the FY2020 Form 10-K; 2021–2025 from the FY2025 Form 10-K.";
        datasets = [
          { type: "bar", label: "Revenue", data: data.financials.map(function (row) { return row.revenue; }), backgroundColor: "rgba(255,255,255,0.28)", yAxisID: "y" },
          { type: "line", label: "GAAP operating income", data: data.financials.map(function (row) { return row.operatingIncome; }), borderColor: "#7dd3fc", yAxisID: "y" }
        ];
      }
      document.getElementById("profit-title").textContent = title;
      document.getElementById("profit-caption").textContent = caption;
      document.getElementById("profit-source").textContent = source;
      if (chart) chart.destroy();
      chart = makeChart("chart-profit", {
        type: "bar",
        data: { labels: labels, datasets: datasets },
        options: {
          maintainAspectRatio: false,
          scales: {
            y: { title: { display: true, text: mode === "capital" ? "USD millions" : "USD millions" } },
            y1: { display: mode !== "gaap", position: "right", grid: { drawOnChartArea: false } }
          }
        }
      });
    }
    document.querySelectorAll("[data-profit]").forEach(function (button) {
      button.addEventListener("click", function () {
        document.querySelectorAll("[data-profit]").forEach(function (other) {
          other.classList.toggle("is-active", other === button);
          other.setAttribute("aria-selected", other === button ? "true" : "false");
        });
        draw(button.getAttribute("data-profit"));
      });
    });
    draw("gaap");

    document.getElementById("profit-table").innerHTML = "<table class='data'><thead><tr><th>Year</th><th>Revenue</th><th>GAAP OI</th><th>GAAP margin</th><th>Diluted EPS</th><th>Adj. EPS</th><th>DPS</th><th>Buybacks</th></tr></thead><tbody>" + data.financials.map(function (row) {
      return "<tr><td>" + row.year + "</td><td>" + moneyMillions(row.revenue) + "</td><td>" + moneyMillions(row.operatingIncome) + "</td><td>" + row.operatingMargin.toFixed(1) + "%</td><td>" + row.dilutedEps.toFixed(2) + "</td><td>" + row.adjDilutedEps.toFixed(2) + "</td><td>" + row.dividendPerShare.toFixed(2) + "</td><td>" + moneyMillions(row.buybacks) + "</td></tr>";
    }).join("") + "</tbody></table><p class='source-line'>USD millions except per-share data. Margins are as reported. As-adjusted EPS uses the Form 10-K vintage noted above.</p>";
  }

  function renderIndia(data) {
    const items = [
      ["26 Jul 2023", "Jio Financial Services and BlackRock announce a 50:50 joint venture. Each targets US$150 million of initial investment."],
      ["3 Oct 2024", "SEBI grants in-principle approval to act as co-sponsors, as disclosed by Jio Financial Services."],
      ["28 Oct 2024", "Jio BlackRock Asset Management and Jio BlackRock Trustee are incorporated."],
      ["26 May 2025", "SEBI registers Jio BlackRock Mutual Fund, code MF/085/25/11, and approves the AMC."],
      ["10 Jun 2025", "SEBI approval for Jio BlackRock Investment Advisers to operate as an investment adviser."],
      ["25 Jun 2025", "SEBI certificate of registration for Jio BlackRock Broking as a stock broker."],
      ["Jul 2025", "First mutual fund offers: overnight, liquid, and money market funds, per the JFS FY2025-26 milestone list."],
      ["31 Mar 2026", "Fund AUM ₹15,218.05 crore across 13 schemes."]
    ];
    document.getElementById("india-timeline").innerHTML = items.map(function (item) {
      return "<li><time>" + item[0] + "</time><p>" + item[1] + "</p></li>";
    }).join("");
  }

  function renderSwot() {
    const blocks = [
      ["Strengths", ["$15.488 trillion AUM at 30 Sep 2026.", "ETF platform with $6.358 trillion of AUM.", "Technology revenue of $1,981 million in 2025."]],
      ["Weaknesses", ["GAAP margin is exposed to deal costs. FY2025 GAAP operating margin was 29.1%.", "Revenue still depends on market levels and net flows.", "Performance fees were $1,424 million in 2025 and can swing."]],
      ["Opportunities", ["Private markets after GIP and HPS.", "Preqin data alongside Aladdin.", "Jio BlackRock as a digital entry in India."]],
      ["Risks", ["Fee pressure, visible in non-ETF index: 29% of average AUM and 7% of base fees in 2025.", "Market-linked AUM. 2022 year-end AUM fell to $8.594 trillion.", "Regulation, and political or ESG backlash, as described in the Form 10-K risk factors.", "Private-markets execution, including integration and contingent consideration."]]
    ];
    document.getElementById("swot-grid").innerHTML = blocks.map(function (block) {
      return '<article class="focus-card"><h3>' + block[0] + "</h3><ul>" + block[1].map(function (line) { return "<li>" + line + "</li>"; }).join("") + "</ul></article>";
    }).join("");
  }

  function renderSources(data) {
    document.getElementById("source-list").innerHTML = Object.keys(data.sources).map(function (key) {
      const item = data.sources[key];
      return '<li><a href="' + item.url + '" target="_blank" rel="noopener noreferrer">' + item.label + "</a></li>";
    }).join("");
  }

  function runAudit(data) {
    let checked = 0;
    let mismatches = 0;
    const notes = [];
    data.financials.forEach(function (row) {
      checked += 1;
      const margin = Math.round((row.operatingIncome / row.revenue) * 1000) / 10;
      if (margin !== row.operatingMargin) {
        mismatches += 1;
        notes.push(row.year + " GAAP margin");
      }
    });
    data.revenueMix.forEach(function (row) {
      checked += 1;
      const sum = row.baseFees + row.performanceFees + row.technology + row.distribution + row.advisoryOther;
      if (sum !== row.total) {
        mismatches += 1;
        notes.push(row.year + " revenue mix");
      }
    });
    data.aum.forEach(function (row) {
      checked += 1;
      const sum = row.etf + row.active + row.nonEtfIndex + row.cash + row.advisory;
      if (sum !== row.total) {
        mismatches += 1;
        notes.push(row.year + " AUM split");
      }
    });
    const latest = data.latest;
    checked += 1;
    if (latest.etfAum + latest.activeAum + latest.nonEtfIndexAum + latest.cashAum !== latest.aum) {
      mismatches += 1;
      notes.push("Q3 2026 AUM split");
    }
    (data.ytd2026 && data.ytd2026.metrics || []).forEach(function (metric) {
      checked += 1;
      let expected;
      if (metric.yoyKind === "percentage_points") expected = Math.round((metric.y2026 - metric.y2025) * 10) / 10;
      else expected = Math.round(((metric.y2026 / metric.y2025) - 1) * 1000) / 10;
      if (expected !== metric.yoyPct) {
        mismatches += 1;
        notes.push(metric.id + " YoY");
      }
    });
    const text = checked + " checks. " + mismatches + " mismatches remaining." + (notes.length ? " " + notes.join("; ") : " Revenue lines, AUM sleeves, and GAAP margins recomputed from the published dataset.");
    document.getElementById("audit-summary").textContent = text;
  }

  function boot(data) {
    chartDefaults();
    renderYtd(data);
    renderTakeaways(data);
    renderFacts(data);
    renderModel(data);
    renderAum(data);
    renderEtf(data);
    renderDeals(data);
    renderProfit(data);
    renderIndia(data);
    renderSwot();
    renderSources(data);
    runAudit(data);
    observeReveals();
  }

  observeReveals();
  animateCounters();

  fetch(DATA_URL, { cache: "no-cache" })
    .then(function (response) {
      if (!response.ok) throw new Error("Could not load dataset");
      return response.json();
    })
    .then(boot)
    .catch(function () {
      const main = document.getElementById("main");
      if (main) {
        const note = document.createElement("p");
        note.className = "wrap muted";
        note.textContent = "The case-study dataset could not be loaded.";
        main.prepend(note);
      }
    });
})();
