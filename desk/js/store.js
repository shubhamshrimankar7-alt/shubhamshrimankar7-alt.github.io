import { DEFAULT_COSTS, DEFAULT_RISK, STARTING_CAPITAL } from "./math.js";

export const STORE_KEY = "paperdesk.v1";

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function todayISO(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

export function emptyState() {
  return {
    version: 1,
    onboarded: false,
    pinHash: "",
    sampleMode: false,
    createdAt: new Date().toISOString(),
    startCapital: STARTING_CAPITAL,
    cash: STARTING_CAPITAL,
    realisedPnl: 0,
    costs: { ...DEFAULT_COSTS },
    risk: { ...DEFAULT_RISK },
    positions: [],
    orders: [],
    closed: [],
    journal: [],
    watchlist: [
      { symbol: "RELIANCE", target: "", stop: "", note: "" },
      { symbol: "HDFCBANK", target: "", stop: "", note: "" },
      { symbol: "TCS", target: "", stop: "", note: "" },
    ],
    prices: {},
    prevPrices: {},
    curve: [],
    dayReports: [],
    violations: [],
    nifty: { start: null, last: null },
    lastBackupAt: "",
    lastCloseDate: "",
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    return { ...emptyState(), ...parsed, costs: { ...DEFAULT_COSTS, ...(parsed.costs || {}) }, risk: { ...DEFAULT_RISK, ...(parsed.risk || {}) } };
  } catch {
    return emptyState();
  }
}

export function saveState(state) {
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
