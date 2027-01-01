import assert from "node:assert/strict";
import { affectedNames, tagHeadline } from "../js/news.js";

const oil = tagHeadline("Brent crude jumps after OPEC supply cut");
assert.ok(oil.themes.includes("oil"));
assert.ok(oil.sectors.includes("OMC"));
assert.ok(oil.sectors.includes("Aviation"));

const rates = tagHeadline("RBI keeps repo rate unchanged");
assert.ok(rates.themes.includes("rates"));
assert.ok(rates.sectors.includes("Bank"));

const hit = affectedNames(
  { headline: "Rupee falls as crude oil rises" },
  [{ name: "UTI Nifty 50 Index Fund", category: "Large Cap Index" }],
  [{ symbol: "INDIGO", sector: "Aviation" }, { symbol: "TCS", sector: "IT" }]
);
assert.ok(hit.stocks.some((s) => s.symbol === "INDIGO"));
assert.ok(hit.stocks.some((s) => s.symbol === "TCS"));

console.log("News tagging tests passed.");
