/** Keyword tags for stored headlines. Tagging runs in the browser from the headline text. */

export const THEMES = {
  oil: ["oil", "crude", "opec", "brent", "petrol", "diesel", "gas price", "natural gas"],
  rates: ["repo", "interest rate", "policy rate", "rate cut", "rate hike", "yield", "mpc", "federal reserve", "rbi"],
  rupee: ["rupee", "inr", "dollar", "forex", "usd"],
  inflation: ["inflation", "cpi", "wpi", "price rise"],
  geopolitics: ["war", "sanction", "conflict", "geopolit", "missile", "border"],
  realestate: ["housing", "realty", "real estate", "home loan", "property"],
  elections: ["election", "vote", "poll", "ballot"],
  markets: ["market", "nifty", "sensex", "stock", "share", "ipo", "sebi", "fed"],
};

export const THEME_SECTORS = {
  oil: ["OMC", "Paint", "Aviation", "Energy"],
  rates: ["Bank", "Realty", "Finance", "Auto"],
  rupee: ["IT", "Pharma", "OMC", "Aviation"],
  inflation: ["FMCG", "Bank", "Paint"],
  geopolitics: ["Energy", "Metal", "Aviation"],
  realestate: ["Realty", "Cement", "Bank"],
  elections: ["Bank", "Capital Goods", "FMCG"],
  markets: ["Bank", "IT", "Finance"],
};

export function tagHeadline(headline) {
  const text = String(headline || "").toLowerCase();
  const themes = Object.entries(THEMES)
    .filter(([, words]) => words.some((w) => text.includes(w)))
    .map(([theme]) => theme);
  const sectors = [...new Set(themes.flatMap((t) => THEME_SECTORS[t] || []))];
  return { themes, sectors };
}

export function affectedNames(item, holdings, watchlist) {
  const tagged = tagHeadline(item.headline);
  const funds = (holdings || []).filter((h) => {
    const cat = `${h.category || ""} ${h.name || ""}`.toLowerCase();
    if (tagged.themes.includes("markets") || tagged.themes.includes("rates")) return true;
    if (tagged.themes.includes("oil") && /flexi|large|index/.test(cat)) return true;
    if (tagged.sectors.some((s) => cat.includes(s.toLowerCase()))) return true;
    return tagged.themes.length === 0 ? false : /index|flexi|large|mid|small/.test(cat) && tagged.themes.includes("inflation");
  });
  const stocks = (watchlist || []).filter((s) => tagged.sectors.includes(s.sector));
  return { ...tagged, funds, stocks };
}
