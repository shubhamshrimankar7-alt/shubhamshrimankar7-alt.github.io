function css(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function setup(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 320;
  const h = canvas.clientHeight || 160;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

export function drawLine(canvas, values, opts = {}) {
  if (!canvas) return;
  const { ctx, w, h } = setup(canvas);
  ctx.clearRect(0, 0, w, h);
  const pts = (values || []).map(Number).filter((n) => Number.isFinite(n));
  if (pts.length < 2) {
    ctx.fillStyle = css("--muted", "#9aa4b2");
    ctx.font = "13px Inter, sans-serif";
    ctx.fillText(opts.empty || "Need at least two day-end points.", 12, h / 2);
    return;
  }
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const pad = 10;
  const span = max - min || 1;
  const color = opts.color || css("--accent", "#4da3ff");
  ctx.beginPath();
  pts.forEach((v, i) => {
    const x = pad + (i / (pts.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function drawDonut(canvas, rows) {
  if (!canvas) return;
  const { ctx, w, h } = setup(canvas);
  ctx.clearRect(0, 0, w, h);
  const data = (rows || []).filter((r) => r.value > 0);
  const total = data.reduce((s, r) => s + r.value, 0);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) / 2 - 8;
  if (!total) {
    ctx.fillStyle = css("--muted", "#9aa4b2");
    ctx.font = "13px Inter, sans-serif";
    ctx.fillText("No open exposure.", 12, h / 2);
    return;
  }
  const palette = ["#4da3ff", "#2dd4bf", "#818cf8", "#38bdf8", "#34d399", "#60a5fa", "#a78bfa", "#22d3ee"];
  let a = -Math.PI / 2;
  data.forEach((row, i) => {
    const slice = (row.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a, a + slice);
    ctx.closePath();
    ctx.fillStyle = palette[i % palette.length];
    ctx.fill();
    a += slice;
  });
  ctx.beginPath();
  ctx.fillStyle = css("--card", "#12161c");
  ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
  ctx.fill();
}

export function drawHeatmap(canvas, days) {
  if (!canvas) return;
  const { ctx, w, h } = setup(canvas);
  ctx.clearRect(0, 0, w, h);
  const list = days || [];
  if (!list.length) {
    ctx.fillStyle = css("--muted", "#9aa4b2");
    ctx.font = "13px Inter, sans-serif";
    ctx.fillText("Close a few days to fill the calendar.", 12, h / 2);
    return;
  }
  const cols = 7;
  const rows = Math.ceil(list.length / cols);
  const gap = 4;
  const cw = (w - gap * (cols + 1)) / cols;
  const ch = Math.min(22, (h - gap * (rows + 1)) / rows);
  const maxAbs = Math.max(...list.map((d) => Math.abs(d.pnl)), 1);
  list.forEach((d, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = gap + c * (cw + gap);
    const y = gap + r * (ch + gap);
    const mag = Math.min(1, Math.abs(d.pnl) / maxAbs);
    if (d.pnl > 0) ctx.fillStyle = `rgba(52, 211, 153, ${0.25 + mag * 0.7})`;
    else if (d.pnl < 0) ctx.fillStyle = `rgba(248, 113, 113, ${0.25 + mag * 0.7})`;
    else ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(x, y, cw, ch);
  });
}
