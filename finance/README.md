# Finance HQ

Personal finance and market-research desk for Shubham Shrimankar.

Live path after merge: [https://shubhamshrimankar7-alt.github.io/finance/](https://shubhamshrimankar7-alt.github.io/finance/)

This folder is separate from the portfolio site. It is marked `noindex` and is not listed in the sitemap.

## What it does

Home is the command center. It shows market mood, key macro, a news strip, a plain-English impact box, fund health and the suggested split, paper-trading P&L, budget alerts, top research scores, and model health. Each card opens its detail page.

| Page | What it is for |
| --- | --- |
| Budget | Monthly income, spending, savings rate, alerts and history |
| Funds | Manual Groww holdings, health score, suggested split, latest NAVs |
| Research | Scores and Strong / Watch / Avoid verdicts. Research aid, not advice |
| News | Headlines tagged to themes, sectors, funds and the watchlist |
| Macro | Crude, gas, gold, USD/INR, and sector links |
| Mood | Risk-On / Neutral / Risk-Off and the parts behind it |
| Paper | Virtual book starting at ₹5,00,000, with reset |
| Checklist | GO / WAIT questions before a paper trade |
| Journal | Reasons, emotions and monthly stats |
| Position size | Shares from capital, risk %, entry and stop |
| EMI | EMI, tenure, loan amount, schedule and prepayment |
| Net worth | Assets minus liabilities, with a monthly snapshot |
| Backtest | Walk-forward checks of the score and simple rules |
| Report card | One-page month summary, printable to PDF |
| Data status | Last successful update and quality warnings |
| Settings | Profile, PIN, backup and restore |

Left out on purpose: emergency-fund meter, goal planner, tax planner, SIP calculator, and loan-prepay versus invest.

## Personal data

Salary, budget, holdings, trades and the journal stay in the browser. They are never committed to this repo.

- **Backup** downloads a JSON file.
- **Restore** loads that file back.
- A banner asks for a backup if the last one is older than 30 days.
- An optional PIN lock keeps casual eyes off this browser. It is not bank-grade security.

## Data sources

Only sources that can be fetched without a paid key are used. If a fetch fails, the last good file stays and the app shows its as-of date.

| Data | Source | Notes |
| --- | --- | --- |
| Mutual fund NAVs | [AMFI NAVAll.txt](https://portal.amfiindia.com/spages/NAVAll.txt) | Official daily NAV file |
| Fund NAV history | [mfapi.in](https://www.mfapi.in/), which republishes AMFI NAVs | Latest AMFI NAV is written on top when it is newer |
| Brent, US natural gas, gold | [World Bank Pink Sheet](https://www.worldbank.org/en/research/commodity-markets) | Monthly averages, CC BY 4.0 |
| USD/INR | [Frankfurter](https://www.frankfurter.app/), ECB reference rates | Daily |
| Delayed Nifty 50, India VIX, Brent, gold, USD/INR | Yahoo Finance chart prints in `data/quotes.json` | Source and as-of IST on every value. Delayed, not live ticks |
| News | SEBI RSS, PIB RSS, RBI RSS, Federal Reserve RSS, BBC News RSS | Headline, link, source and time only. BBC items are credited to BBC News and link back |
| Stock prices, Nifty, Bank Nifty, Realty, India VIX, FII/DII, fundamentals, India 10Y | Not stored | Exchange and vendor terms do not allow this public site to republish those prices. Import a price CSV you are allowed to use. India 10Y had no reachable permitted feed when this was built |

UTI Nifty 50 Index Fund NAV is used as a Nifty proxy for mood and the buy-and-hold benchmark. It is a fund NAV, not the index level.

## How updates run

GitHub Actions, on the free public-repo allowance:

- **Shared site refresh, 07:00 IST daily and 16:30 IST on weekdays:** NAVs, macro, delayed quotes, mood, news, data-quality checks
- **Weekly, Sunday 08:30 IST:** verdict and strategy backtests, model health
- **Daily 09:00 IST:** reminders, only after secrets are added
- **Every push:** calculator and news tests

See [SETUP.md](SETUP.md) for reminder secrets.

## Backtests

The weekly job tests the research score and simple rules on stored fund NAV history:

- 50/200-day trend follow
- RSI mean reversion
- monthly momentum across the tracked funds
- buy-and-hold of the Nifty 50 index fund

Signals use data through day *t* and trade on the next available NAV. The first 70% is in-sample and the last 30% is out of sample. Costs include slippage and equity-fund redemption STT. If recent out-of-sample results look weaker than the check thresholds, Research shows a warning.

Stock-level backtests need a price history you import in the browser. Those prices stay on the device.

## Local preview

From the repository root:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/finance/`.

```bash
node finance/tests/test_calc.mjs
node finance/tests/test_news.mjs
```

A ₹10,00,000 loan at 9% for 20 years has an EMI of about ₹8,997.
