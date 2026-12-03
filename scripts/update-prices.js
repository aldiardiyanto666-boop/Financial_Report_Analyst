#!/usr/bin/env node
// Ambil harga saham IDX terkini + riwayat 1 tahun harian, tulis ke prices/latest.json.
// Dijalankan oleh GitHub Actions (.github/workflows/prices.yml), bukan oleh browser.
//
// Sumber: endpoint grafik Yahoo Finance (kode IDX + ".JK"). Gratis dan tanpa kunci API, tetapi tidak resmi:
// bisa berubah atau dibatasi sewaktu-waktu. Bila gagal, halaman web tetap menerima harga manual.
//
// Pemakaian: node scripts/update-prices.js [--out prices/latest.json] [--tickers BBCA,TLKM] [--check]
//   --check : hanya uji ambil data (keluar dengan kode 1 bila semua gagal), tidak menulis file.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const out = opt('--out', 'prices/latest.json');
const check = args.includes('--check');
const listed = JSON.parse(readFileSync(new URL('../prices/tickers.json', import.meta.url))).tickers;
const extra = (opt('--tickers', '') || process.env.EXTRA_TICKERS || '').split(/[,\s]+/).filter(Boolean);
const tickers = [...new Set([...listed, ...extra].map((t) => t.toUpperCase().replace(/\.JK$/, '').replace(/^IDX:/, '')))].filter((t) => /^[A-Z0-9]{2,6}$/.test(t));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseChart(json) {
  const r = json?.chart?.result?.[0];
  if (!r) throw new Error(json?.chart?.error?.description || 'respons kosong');
  const meta = r.meta || {};
  const ts = r.timestamp || [];
  const closes = r.indicators?.quote?.[0]?.close || [];
  const history = [];
  ts.forEach((t, i) => {
    if (typeof closes[i] === 'number') history.push([new Date((t + (meta.gmtoffset || 25200)) * 1000).toISOString().slice(0, 10), Math.round(closes[i] * 100) / 100]);
  });
  const price = meta.regularMarketPrice ?? history.at(-1)?.[1];
  if (typeof price !== 'number') throw new Error('harga tidak ada');
  return {
    price,
    previousClose: meta.chartPreviousClose ?? meta.previousClose ?? (history.length > 1 ? history.at(-2)[1] : null),
    currency: meta.currency || 'IDR',
    time: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    exchange: meta.exchangeName || 'JKT',
    history,
  };
}

async function fetchOne(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}.JK?range=1y&interval=1d&includePrePost=false`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (financial-report-analyst price job)', Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseChart(await res.json());
    } catch (e) {
      lastErr = e;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr;
}

async function main() {
  const result = { updatedAt: new Date().toISOString(), source: 'Yahoo Finance (tidak resmi), diambil oleh GitHub Actions', tickers: {}, errors: {} };
  for (const t of tickers) {
    try {
      result.tickers[t] = await fetchOne(t);
      console.log(`${t}: ${result.tickers[t].price} (${result.tickers[t].history.length} hari)`);
    } catch (e) {
      result.errors[t] = String(e.message || e);
      console.error(`${t}: GAGAL ${result.errors[t]}`);
    }
    await sleep(400);
  }
  const ok = Object.keys(result.tickers).length;
  if (!ok) {
    console.error('Semua ticker gagal diambil.');
    process.exit(1);
  }
  if (check) return;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(result) + '\n');
  console.log(`Ditulis ${out}: ${ok}/${tickers.length} ticker.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
