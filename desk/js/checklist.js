export const CHECKS = [
  { id: "trend", group: "Technical", mandatory: true, weight: 2, label: "Trend: price above 50 and 200 DMA, with higher highs and higher lows." },
  { id: "rs", group: "Technical", mandatory: true, weight: 2, label: "Relative strength: the stock is holding up better than Nifty." },
  { id: "volume", group: "Technical", mandatory: true, weight: 1, label: "Volume: the latest up-move has volume confirmation." },
  { id: "zone", group: "Technical", mandatory: true, weight: 2, label: "Entry zone: support, resistance and a planned entry are marked." },
  { id: "stop", group: "Risk", mandatory: true, weight: 2, label: "Stop-loss is defined before the order." },
  { id: "rr", group: "Risk", mandatory: true, weight: 2, label: "Reward to risk is at least 2." },
  { id: "risk1", group: "Risk", mandatory: true, weight: 2, label: "Position risk is at most 1% of equity." },
  { id: "cap20", group: "Risk", mandatory: true, weight: 2, label: "This stock stays within 20% of capital." },
  { id: "sec30", group: "Risk", mandatory: true, weight: 1, label: "This sector stays within 30% of capital." },
  { id: "maxpos", group: "Risk", mandatory: true, weight: 1, label: "Open positions stay within the max (default 8)." },
  { id: "cool", group: "Risk", mandatory: true, weight: 2, label: "No cool-off: fewer than 3 losses in a row, and today's loss is within 2%." },
  { id: "profit", group: "Fundamentals", mandatory: true, weight: 1, label: "Profit growth is acceptable versus its own history." },
  { id: "debt", group: "Fundamentals", mandatory: true, weight: 1, label: "Debt to equity is acceptable for this sector." },
  { id: "roe", group: "Fundamentals", mandatory: true, weight: 1, label: "ROE is healthy for this business." },
  { id: "promoter", group: "Fundamentals", mandatory: true, weight: 1, label: "Promoter holding is stable and pledge is low or zero." },
  { id: "value", group: "Fundamentals", mandatory: false, weight: 1, label: "Valuation is fair versus peers (P/E, P/B or EV/EBITDA)." },
  { id: "event", group: "News", mandatory: true, weight: 1, label: "No surprise results date or corporate action in the next few days, or the risk is accepted in the thesis." },
  { id: "mood", group: "Market", mandatory: true, weight: 1, label: "Market mood: Nifty trend and India VIX do not argue against a new buy." },
  { id: "thesis", group: "Mind", mandatory: true, weight: 2, label: "A written trade thesis is saved." },
  { id: "emotion", group: "Mind", mandatory: true, weight: 1, label: "Emotion tag is set, and it is not FOMO or revenge." },
];

export function autoChecks({ ticket, book, risk, consecutiveLosses, dayLossPct }) {
  const equity = book.equity || 0;
  const entry = Number(ticket.price) || 0;
  const stop = Number(ticket.stop) || 0;
  const target = Number(ticket.target) || 0;
  const qty = Number(ticket.qty) || 0;
  const rr = entry > stop && target > entry ? (target - entry) / (entry - stop) : 0;
  const riskAmt = qty * Math.max(0, entry - stop);
  const riskPct = equity ? (riskAmt / equity) * 100 : 100;
  const stockPct = equity ? ((qty * entry) / equity) * 100 : 100;
  const sectorValue = (book.positions || [])
    .filter((p) => p.sector === ticket.sector && p.symbol !== ticket.symbol)
    .reduce((s, p) => s + p.qty * (p.lastPrice || p.avgPrice), 0) + qty * entry;
  const sectorPct = equity ? (sectorValue / equity) * 100 : 100;
  const openCount = (book.positions || []).filter((p) => p.symbol !== ticket.symbol).length + (qty > 0 ? 1 : 0);
  return {
    stop: stop > 0 && stop < entry,
    rr: rr >= (risk.minRewardRisk || 2),
    risk1: riskPct <= (risk.riskPct || 1) + 0.05,
    cap20: stockPct <= (risk.maxStockPct || 20) + 0.05,
    sec30: sectorPct <= (risk.maxSectorPct || 30) + 0.05,
    maxpos: openCount <= (risk.maxPositions || 8),
    cool: consecutiveLosses < (risk.maxConsecutiveLosses || 3) && dayLossPct > -(risk.maxDailyLossPct || 2),
    thesis: String(ticket.thesis || "").trim().length >= 12,
    emotion: Boolean(ticket.emotion) && !["FOMO", "Revenge"].includes(ticket.emotion),
    rrValue: rr,
    riskPct,
    stockPct,
    sectorPct,
  };
}
