import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { detectBhavcopyFormat, extractCsvFromZip, parseBhavcopy, parseCsv } from "../js/bhavcopy.js";

const dir = dirname(fileURLToPath(import.meta.url));
const udiff = readFileSync(join(dir, "fixtures/udiff-sample.csv"), "utf8");
const legacy = readFileSync(join(dir, "fixtures/legacy-sample.csv"), "utf8");

const u = parseBhavcopy(udiff);
assert.equal(u.format, "udiff");
assert.equal(u.date, "2026-12-31");
assert.equal(u.prices.RELIANCE.close, 1305.5);
assert.equal(u.prices.RELIANCE.series, "EQ");
assert.equal(u.prices.TCS.close, 2506);
assert.equal(u.prices.HDFCBANK.close, 842.5);
assert.equal(u.prices.RECLTD.close, 405.25);
assert.equal(u.prices.RELIANCE.prevClose, 1298.2);

const l = parseBhavcopy(legacy);
assert.equal(l.format, "legacy");
assert.equal(l.prices.RELIANCE.close, 1305.5);
assert.equal(l.prices.SBIN.close, 1070);
assert.equal(l.prices.INFY.close, 1502.4);
assert.equal(detectBhavcopyFormat(parseCsv(legacy)[0]), "legacy");

assert.throws(() => parseBhavcopy("FOO,BAR\n1,2\n"), /symbol and close/);

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function zipOne(name, content) {
  const raw = Buffer.from(content, "utf8");
  const compressed = deflateRawSync(raw);
  const nameBuf = Buffer.from(name, "utf8");
  const crc = crc32(raw);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  return Buffer.concat([local, nameBuf, compressed]);
}

const zipped = zipOne("BhavCopy_NSE_CM_0_0_0_20261231_F_0000.csv", udiff);
const extracted = await extractCsvFromZip(zipped);
const fromZip = parseBhavcopy(extracted);
assert.equal(fromZip.prices.TCS.close, 2506);

console.log("test_bhavcopy.mjs: all assertions passed");
