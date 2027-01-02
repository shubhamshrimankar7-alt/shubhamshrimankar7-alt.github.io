/** NSE cash bhavcopy parser. Detects columns by header name. No network. */

const SYMBOL_HEADERS = ["TckrSymb", "SYMBOL", "Symbol", "symbol"];
const CLOSE_HEADERS = ["ClsPric", "CLOSE", "Close", "close"];
const SERIES_HEADERS = ["SctySrs", "SERIES", "Series", "series"];
const PREV_HEADERS = ["PrvsClsgPric", "PREVCLOSE", "PrevClose", "prevclose"];
const DATE_HEADERS = ["TradDt", "TIMESTAMP", "DATE1", "Date"];

export function parseCsv(text) {
  const src = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let i = 0;
  let quoted = false;
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      quoted = true;
      i += 1;
      continue;
    }
    if (ch === ",") {
      row.push(cell.trim());
      cell = "";
      i += 1;
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      i += 1;
      continue;
    }
    cell += ch;
    i += 1;
  }
  if (cell !== "" || row.length) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

function headerIndex(headers, names) {
  const lower = headers.map((h) => h.replace(/^\uFEFF/, "").trim());
  for (const name of names) {
    const idx = lower.findIndex((h) => h === name);
    if (idx >= 0) return idx;
  }
  const compact = lower.map((h) => h.toLowerCase());
  for (const name of names) {
    const idx = compact.findIndex((h) => h === name.toLowerCase());
    if (idx >= 0) return idx;
  }
  return -1;
}

export function detectBhavcopyFormat(headers) {
  const h = headers.map((x) => x.trim());
  if (h.includes("TckrSymb") && h.includes("ClsPric")) return "udiff";
  if (h.includes("SYMBOL") && h.includes("CLOSE")) return "legacy";
  if (headerIndex(h, SYMBOL_HEADERS) >= 0 && headerIndex(h, CLOSE_HEADERS) >= 0) return "generic";
  return null;
}

export function parseBhavcopy(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) {
    throw new Error("This file has no price rows.");
  }
  const headers = rows[0];
  const format = detectBhavcopyFormat(headers);
  if (!format) {
    throw new Error("Could not find symbol and close columns. Need TckrSymb/ClsPric or SYMBOL/CLOSE.");
  }
  const iSym = headerIndex(headers, SYMBOL_HEADERS);
  const iClose = headerIndex(headers, CLOSE_HEADERS);
  const iSeries = headerIndex(headers, SERIES_HEADERS);
  const iPrev = headerIndex(headers, PREV_HEADERS);
  const iDate = headerIndex(headers, DATE_HEADERS);
  const prices = {};
  let date = "";
  let kept = 0;
  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    const symbol = String(row[iSym] || "").trim().toUpperCase();
    const close = Number(String(row[iClose] || "").replace(/,/g, ""));
    if (!symbol || !(close > 0)) continue;
    const series = iSeries >= 0 ? String(row[iSeries] || "").trim().toUpperCase() : "EQ";
    if (series && !["EQ", "BE", "BZ", "SM", "ST", "RR"].includes(series)) continue;
    const prev = iPrev >= 0 ? Number(String(row[iPrev] || "").replace(/,/g, "")) : null;
    if (!date && iDate >= 0) date = String(row[iDate] || "").trim();
    const existing = prices[symbol];
    if (!existing || series === "EQ") {
      prices[symbol] = {
        symbol,
        close,
        prevClose: Number.isFinite(prev) ? prev : null,
        series: series || "EQ",
      };
      kept += 1;
    }
  }
  if (!Object.keys(prices).length) {
    throw new Error("No usable closing prices found in this file.");
  }
  return { format, date, count: Object.keys(prices).length, rowsKept: kept, prices };
}

function u16(view, offset) {
  return view.getUint16(offset, true);
}
function u32(view, offset) {
  return view.getUint32(offset, true);
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === "function") {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }
  if (typeof process !== "undefined" && process.versions && process.versions.node) {
    const zlib = await import("node:zlib");
    return zlib.inflateRawSync(Buffer.from(bytes));
  }
  throw new Error("This browser cannot unzip the file. Unzip it and upload the CSV.");
}

export async function extractCsvFromZip(arrayBuffer) {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    const sig = u32(view, offset);
    if (sig !== 0x04034b50) break;
    const method = u16(view, offset + 8);
    const flags = u16(view, offset + 6);
    let compSize = u32(view, offset + 18);
    const nameLen = u16(view, offset + 26);
    const extraLen = u16(view, offset + 28);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    if (flags & 0x8) {
      throw new Error("This ZIP uses a data descriptor. Unzip it and upload the CSV.");
    }
    const data = bytes.subarray(dataStart, dataStart + compSize);
    offset = dataStart + compSize;
    if (!name.toLowerCase().endsWith(".csv")) continue;
    let raw;
    if (method === 0) raw = data;
    else if (method === 8) raw = await inflateRaw(data);
    else throw new Error("Unsupported ZIP compression. Unzip and upload the CSV.");
    return new TextDecoder("utf-8").decode(raw);
  }
  throw new Error("No CSV found inside the ZIP.");
}

export async function parseBhavcopyFile(file) {
  const name = (file.name || "").toLowerCase();
  if (name.endsWith(".zip")) {
    const csv = await extractCsvFromZip(await file.arrayBuffer());
    return parseBhavcopy(csv);
  }
  const text = await file.text();
  return parseBhavcopy(text);
}
