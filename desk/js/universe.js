let cache = null;

export async function loadUniverse() {
  if (cache) return cache;
  const res = await fetch("./data/nifty500.json");
  cache = await res.json();
  return cache;
}

export function lookup(universe, symbol) {
  const s = String(symbol || "").trim().toUpperCase();
  return (universe || []).find((r) => r.s === s) || null;
}

export function searchUniverse(universe, query, limit = 8) {
  const q = String(query || "").trim().toUpperCase();
  if (!q) return (universe || []).slice(0, limit);
  const starts = [];
  const rest = [];
  for (const row of universe || []) {
    const hay = `${row.s} ${row.n}`.toUpperCase();
    if (row.s.startsWith(q) || row.n.toUpperCase().startsWith(q)) starts.push(row);
    else if (hay.includes(q)) rest.push(row);
    if (starts.length >= limit) break;
  }
  return starts.concat(rest).slice(0, limit);
}

export function sectorOf(universe, symbol) {
  return lookup(universe, symbol)?.i || "Unlisted";
}

export function nameOf(universe, symbol) {
  return lookup(universe, symbol)?.n || symbol;
}
