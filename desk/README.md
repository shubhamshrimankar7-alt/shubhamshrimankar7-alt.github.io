# Paper Trading Desk

Personal paper-trading desk for Indian stocks. Virtual capital starts at ₹10,00,000. Education only. Not investment advice.

Live path after merge: [https://shubhamshrimankar7-alt.github.io/desk/](https://shubhamshrimankar7-alt.github.io/desk/)

This folder is separate from `/finance/`. It needs no backend and no paid data feed. Trades stay in the browser (`localStorage`). Use Settings → Export backup.

## Daily routine

1. **Morning.** Open Desk. Read the ticker tape and the live chart. Scan the watchlist. Note market mood: Nifty trend and India VIX. NSE prices cannot appear inside an embedded chart, so the in-app chart uses BSE listings and Sensex. Use the TradingView links for the NSE chart.
2. **Before a trade.** Open Trade. Enter the price you see. Finish every mandatory checkpoint. BUY stays locked until the checks pass.
3. **Evening.** Open Close Day. Type each close, or upload the NSE bhavcopy. Save the day-end report.

## How to download the bhavcopy

1. Open [NSE All Reports](https://www.nseindia.com/all-reports).
2. Choose the equity / capital market reports.
3. Download **CM-UDiFF Common Bhavcopy Final** (ZIP or CSV).
4. On Close Day, upload that file. The desk reads `TckrSymb` + `ClsPric`, or the older `SYMBOL` + `CLOSE` headers.

The desk does not scrape NSE. You download the file yourself.

## Sample files

- `tests/fixtures/udiff-sample.csv` — current UDiFF layout
- `tests/fixtures/legacy-sample.csv` — older `cmDDMMMYYYYbhav.csv` layout

Load **sample book** on Desk or Performance to see the dashboard with demo trades. Those prices are samples, not live quotes.

## Tests

```bash
node desk/tests/test_math.mjs
node desk/tests/test_bhavcopy.mjs
```

## Local preview

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/desk/`.
