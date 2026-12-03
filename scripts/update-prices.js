#!/usr/bin/env node
// Pengambil data pasar untuk SEMUA saham IDX. Dijalankan oleh GitHub Actions (.github/workflows/prices.yml).
//
// Mode:
//   --mode quick  (tiap 15 menit di jam bursa) harga terkini semua saham       -> prices/latest.json
//   --mode full   (sekali sehari setelah bursa tutup) daftar saham, riwayat harga
//                 harian 1 tahun + bulanan, dividen                            -> prices/universe.json,
//                 prices/history/<KODE>.json, prices/latest.json
//
// Sumber (gratis, tanpa kunci API, TIDAK resmi; bisa berubah sewaktu-waktu):
//   - harga, dividen      : Yahoo Finance (kode IDX + ".JK")
//   - fundamental         : Yahoo Finance quote (P/E, P/B, EPS, nilai buku, dividen) + fundamentals-timeseries
//                           (laporan tahunan ringkas 4 tahun) + profil sektor -> prices/fundamentals.json (mode full)
//   - daftar saham        : Wikipedia (daftar emiten BEI), digabung prices/tickers.json, lalu disaring Yahoo
//                           (kode yang tidak punya harga dibuang). Situs IDX memblokir akses otomatis.
//
// Opsi: --outdir out  --tickers BBCA,TLKM (tambahan)  --limit N (uji coba)  --check (uji, tanpa menulis)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; financial-report-analyst/1.0; GitHub Actions)', Accept: 'application/json,text/csv,*/*' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanTicker = (t) => String(t).toUpperCase().replace(/\.JK$/, '').replace(/^IDX:/, '').trim();
const validTicker = (t) => /^[A-Z]{4}$/.test(t);

async function getJson(url, { tries = 3, text = false } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (res.status === 404) throw Object.assign(new Error('HTTP 404'), { fatal: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return text ? await res.text() : await res.json();
    } catch (e) {
      last = e;
      if (e.fatal) break;
      await sleep(1000 * 2 ** i + Math.random() * 500);
    }
  }
  throw last;
}

/** Jalankan fn untuk setiap item dengan paralel terbatas. */
async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k], k);
      }
    }),
  );
  return out;
}

const day = (sec, gmt = 25200) => new Date((sec + gmt) * 1000).toISOString().slice(0, 10);
const r2 = (x) => Math.round(x * 100) / 100;

// ---------- Parser (diekspor untuk test) ----------
export function parseChart(json) {
  const r = json?.chart?.result?.[0];
  if (!r) throw new Error(json?.chart?.error?.description || 'respons kosong');
  const meta = r.meta || {};
  const gmt = meta.gmtoffset ?? 25200;
  const ts = r.timestamp || [];
  const closes = r.indicators?.quote?.[0]?.close || [];
  const history = [];
  ts.forEach((t, i) => {
    if (typeof closes[i] === 'number') history.push([day(t, gmt), r2(closes[i])]);
  });
  const dividends = Object.values(r.events?.dividends || {})
    .filter((d) => typeof d.amount === 'number' && d.amount > 0)
    .map((d) => [day(d.date, gmt), r2(d.amount)])
    .sort((a, b) => a[0].localeCompare(b[0]));
  const price = meta.regularMarketPrice ?? history.at(-1)?.[1];
  if (typeof price !== 'number') throw new Error('harga tidak ada');
  return {
    price,
    // Penutupan hari bursa sebelumnya. JANGAN chartPreviousClose: itu penutupan sebelum awal rentang grafik
    // (untuk range=1y = harga setahun lalu), yang dulu membuat perubahan harian tampak ratusan persen.
    previousClose: meta.previousClose ?? prevClose(history, meta.regularMarketTime ? day(meta.regularMarketTime, gmt) : null),
    currency: meta.currency || 'IDR',
    time: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    name: meta.longName || meta.shortName || null,
    firstTradeDate: meta.firstTradeDate ? day(meta.firstTradeDate, gmt) : null,
    history,
    dividends,
  };
}

/** Penutupan terakhir sebelum tanggal perdagangan terkini. history: [[YYYY-MM-DD, close], ...] */
export function prevClose(history, tradeDay) {
  if (!history.length) return null;
  if (tradeDay) {
    for (let i = history.length - 1; i >= 0; i--) if (history[i][0] < tradeDay) return history[i][1];
    return null;
  }
  return history.length > 1 ? history.at(-2)[1] : null;
}

/** Respons spark Yahoo (v7 atau v8) -> { KODE: { price, previousClose, time } } */
export function parseSpark(json) {
  const out = {};
  const put = (sym, closes, ts, prev, meta = {}) => {
    const t = cleanTicker(sym || '');
    const valid = (closes || []).map((c, i) => [c, ts?.[i]]).filter(([c]) => typeof c === 'number');
    const price = meta.regularMarketPrice ?? valid.at(-1)?.[0];
    if (!t || typeof price !== 'number') return;
    const lastTs = meta.regularMarketTime ?? valid.at(-1)?.[1];
    out[t] = {
      price: r2(price),
      previousClose: valid.length > 1 ? r2(valid.at(-2)[0]) : prev ?? null,
      time: lastTs ? new Date(lastTs * 1000).toISOString() : null,
    };
  };
  if (json?.spark?.result) {
    for (const res of json.spark.result) {
      const r = res.response?.[0];
      if (!r) continue;
      put(res.symbol, r.indicators?.quote?.[0]?.close, r.timestamp, r.meta?.previousClose, r.meta);
    }
  } else if (json && typeof json === 'object') {
    for (const [sym, r] of Object.entries(json)) if (r && Array.isArray(r.close)) put(sym, r.close, r.timestamp, r.previousClose);
  }
  return out;
}

/** Wikitext daftar emiten -> Map kode -> nama (heuristik; kode tanpa harga dibuang belakangan). */
export function parseWikiTickers(wikitext) {
  const out = new Map();
  const add = (code, name) => {
    const t = cleanTicker(code);
    if (validTicker(t) && !out.has(t)) out.set(t, (name || '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?|<[^>]+>|\{\{[^}]*\}\}/g, '').trim() || null);
  };
  for (const m of String(wikitext).matchAll(/\{\{\s*(?:IDX|BEI|idx)\s*\|\s*([A-Za-z]{4})\s*\}\}/g)) add(m[1]);
  for (const line of String(wikitext).split('\n')) {
    if (!line.startsWith('|') || line.startsWith('|-') || line.startsWith('|}')) continue;
    const cells = line.slice(1).split('||').map((c) => c.replace(/^[^|[]*\|(?!\|)/, '').trim());
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i].replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').trim();
      if (/^[A-Z]{4}$/.test(c)) {
        add(c, cells[i + 1]);
        break;
      }
    }
  }
  return out;
}

// ---------- Pengambil ----------
const Y = 'https://query1.finance.yahoo.com';

async function fetchSpark(tickers) {
  const out = {};
  const batches = [];
  for (let i = 0; i < tickers.length; i += 20) batches.push(tickers.slice(i, i + 20));
  let failed = 0;
  await pool(batches, 4, async (b) => {
    const syms = b.map((t) => `${t}.JK`).join(',');
    try {
      Object.assign(out, parseSpark(await getJson(`${Y}/v8/finance/spark?symbols=${syms}&range=5d&interval=1d`)));
    } catch {
      try {
        Object.assign(out, parseSpark(await getJson(`${Y}/v7/finance/spark?symbols=${syms}&range=5d&interval=1d`)));
      } catch {
        failed++;
      }
    }
  });
  return { quotes: out, failedBatches: failed, batches: batches.length };
}

async function fetchChart(t, range, interval, events = '') {
  return parseChart(await getJson(`${Y}/v8/finance/chart/${t}.JK?range=${range}&interval=${interval}&includePrePost=false${events ? `&events=${events}` : ''}`));
}

/** Respons quote CNBC -> { value, time, symbol } (yield dalam persen) atau null. */
export function parseCnbcQuote(json) {
  const q = json?.FormattedQuoteResult?.FormattedQuote?.[0] || json?.QuickQuoteResult?.QuickQuote?.[0];
  if (!q) return null;
  const value = parseFloat(String(q.last ?? '').replace('%', '').replace(',', ''));
  if (!Number.isFinite(value) || value <= 0 || value > 50) return null;
  return { value: Math.round(value * 1000) / 1000, time: q.last_time || q.last_timedate || null, symbol: q.symbol, change: q.change ?? null };
}

/** Yield SBN 10 tahun dari endpoint quote publik CNBC (gratis, tanpa kunci, tidak resmi). */
async function fetchSbn() {
  for (const sym of ['ID10Y-ID', 'ID10Y']) {
    try {
      const q = parseCnbcQuote(await getJson(`https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${sym}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json&events=1`, { tries: 2 }));
      if (q) return { ...q, source: `CNBC (${q.symbol}), tidak resmi` };
      console.error(`yield SBN ${sym}: respons tanpa angka`);
    } catch (e) {
      console.error(`yield SBN ${sym} gagal: ${e.message}`);
    }
  }
  return null;
}

// ---------- Fundamental (untuk screener) ----------
/** Sesi Yahoo (cookie + crumb) yang dibutuhkan endpoint quote dan quoteSummary. */
async function yahooSession() {
  const res = await fetch('https://fc.yahoo.com/', { headers: UA, redirect: 'manual' }).catch(() => null);
  const cookie = (res?.headers.get('set-cookie') || '').split(';')[0];
  const r = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', { headers: { ...UA, Cookie: cookie } });
  const crumb = (await r.text()).trim();
  if (!r.ok || !crumb || crumb.length > 40 || /[<{]/.test(crumb)) throw new Error(`crumb Yahoo gagal (HTTP ${r.status})`);
  return { cookie, crumb };
}

async function getJsonWith(url, headers, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { ...UA, ...headers } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      last = e;
      await sleep(1000 * 2 ** i + Math.random() * 500);
    }
  }
  throw last;
}

const fin = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** Respons v7/finance/quote -> { KODE: { eps, bvps, pe, pb, dy, mcap, shares, name } } */
export function parseYahooQuotes(json) {
  const out = {};
  for (const q of json?.quoteResponse?.result || []) {
    const t = cleanTicker(q.symbol || '');
    if (!validTicker(t)) continue;
    out[t] = {
      name: q.longName || q.shortName || null,
      eps: fin(q.epsTrailingTwelveMonths),
      bvps: fin(q.bookValue),
      dps: fin(q.trailingAnnualDividendRate),
      shares: fin(q.sharesOutstanding),
      mcap: fin(q.marketCap),
      financialCurrency: q.financialCurrency || q.currency || null,
    };
  }
  return out;
}

export const TIMESERIES_TYPES = {
  DilutedEPS: 'eps',
  NetIncomeCommonStockholders: 'netIncome',
  TotalRevenue: 'revenue',
  CurrentAssets: 'currentAssets',
  CurrentLiabilities: 'currentLiabilities',
  TotalLiabilitiesNetMinorityInterest: 'totalLiabilities',
  StockholdersEquity: 'equity',
  TotalAssets: 'totalAssets',
  LongTermDebt: 'longTermDebt',
  OperatingCashFlow: 'operatingCashFlow',
  CashDividendsPaid: 'dividendsPaid',
};

/** Respons fundamentals-timeseries -> [{ year, eps, netIncome, ... }] urut tahun naik. */
export function parseTimeseries(json) {
  const byYear = new Map();
  for (const r of json?.timeseries?.result || []) {
    const type = r?.meta?.type?.[0] || '';
    const key = TIMESERIES_TYPES[type.replace(/^annual/, '')];
    if (!key) continue;
    for (const v of r[type] || []) {
      const y = Number(String(v?.asOfDate || '').slice(0, 4));
      const val = fin(v?.reportedValue?.raw);
      if (!y || val == null) continue;
      if (!byYear.has(y)) byYear.set(y, { year: y });
      byYear.get(y)[key] = key === 'dividendsPaid' ? Math.abs(val) : val;
    }
  }
  return [...byYear.values()].sort((a, b) => a.year - b.year);
}

/** Respons quoteSummary assetProfile -> { sector, industry } */
export function parseProfile(json) {
  const p = json?.quoteSummary?.result?.[0]?.assetProfile;
  return p ? { sector: p.sector || null, industry: p.industry || null } : null;
}

async function fetchFundamentals(tickers, old) {
  const session = await yahooSession();
  const auth = { Cookie: session.cookie };
  const q = encodeURIComponent(session.crumb);
  const quotes = {};
  const batches = [];
  for (let i = 0; i < tickers.length; i += 50) batches.push(tickers.slice(i, i + 50));
  await pool(batches, 3, async (b) => {
    try {
      Object.assign(quotes, parseYahooQuotes(await getJsonWith(`https://query2.finance.yahoo.com/v7/finance/quote?symbols=${b.map((t) => `${t}.JK`).join(',')}&crumb=${q}`, auth)));
    } catch (e) {
      console.error(`quote batch gagal: ${e.message}`);
    }
  });
  const types = Object.keys(TIMESERIES_TYPES).map((t) => `annual${t}`).join(',');
  const p2 = Math.floor(Date.now() / 1000) + 86400;
  const out = {};
  let tsOk = 0;
  let profOk = 0;
  await pool(tickers, 6, async (t) => {
    const prev = old?.[t] || {};
    const row = { ...prev, ...(quotes[t] || {}) };
    try {
      const years = parseTimeseries(await getJsonWith(`https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${t}.JK?type=${types}&period1=1262304000&period2=${p2}`, {}, 2));
      if (years.length) {
        row.years = years;
        tsOk++;
      }
    } catch {
      /* pakai data lama */
    }
    // Sektor jarang berubah: ambil hanya bila belum ada.
    if (!row.sector) {
      try {
        const prof = parseProfile(await getJsonWith(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${t}.JK?modules=assetProfile&crumb=${q}`, auth, 2));
        if (prof) {
          Object.assign(row, prof);
          profOk++;
        }
      } catch {
        /* sektor opsional */
      }
    }
    if (Object.keys(row).length) out[t] = row;
  });
  console.log(`Fundamental: quote ${Object.keys(quotes).length}/${tickers.length}, laporan tahunan ${tsOk}, sektor baru ${profOk}.`);
  return out;
}

async function discoverUniverse() {
  const pages = [
    ['id', 'Daftar_perusahaan_yang_tercatat_di_Bursa_Efek_Indonesia'],
    ['en', 'List_of_companies_listed_on_the_Indonesia_Stock_Exchange'],
  ];
  const found = new Map();
  const notes = [];
  for (const [lang, page] of pages) {
    try {
      const j = await getJson(`https://${lang}.wikipedia.org/w/api.php?action=parse&page=${page}&prop=wikitext&format=json&formatversion=2&redirects=1`);
      const m = parseWikiTickers(j?.parse?.wikitext || '');
      for (const [k, v] of m) if (!found.has(k) || (!found.get(k) && v)) found.set(k, v);
      notes.push(`${lang}.wikipedia: ${m.size} kode`);
    } catch (e) {
      notes.push(`${lang}.wikipedia gagal: ${e.message}`);
    }
  }
  return { found, notes };
}

// ---------- Utama ----------
async function main() {
  const outdir = opt('--outdir', 'out');
  const check = args.includes('--check');
  const limit = Number(opt('--limit', 0)) || 0;
  let mode = opt('--mode', 'quick');
  const dir = join(outdir, 'prices');
  const readOld = (f) => {
    try {
      return JSON.parse(readFileSync(join(dir, f), 'utf8'));
    } catch {
      return null;
    }
  };
  const seed = JSON.parse(readFileSync(new URL('../prices/tickers.json', import.meta.url))).tickers.map(cleanTicker);
  const extra = (opt('--tickers', '') || process.env.EXTRA_TICKERS || '').split(/[,\s]+/).filter(Boolean).map(cleanTicker);
  const oldUniverse = readOld('universe.json');
  if (!oldUniverse && mode === 'quick') {
    console.log('universe.json belum ada: jalankan mode full.');
    mode = 'full';
  }
  const now = new Date().toISOString();
  const names = new Map(Object.entries(oldUniverse?.tickers || {}).map(([k, v]) => [k, v.name || null]));
  const notes = [];

  if (mode === 'full') {
    const { found, notes: n } = await discoverUniverse();
    notes.push(...n);
    for (const [k, v] of found) if (!names.get(k)) names.set(k, v);
  }
  for (const t of [...seed, ...extra]) if (!names.has(t)) names.set(t, null);
  let tickers = [...names.keys()].filter(validTicker).sort();
  if (limit) tickers = [...new Set([...seed, ...extra, ...tickers])].slice(0, limit);
  console.log(`Mode ${mode}: ${tickers.length} kode. ${notes.join('; ')}`);

  // Harga terkini semua kode (spark, 20 kode per permintaan).
  const spark = await fetchSpark(tickers);
  console.log(`Spark: ${Object.keys(spark.quotes).length}/${tickers.length} kode punya harga (${spark.failedBatches}/${spark.batches} batch gagal).`);
  const latest = { updatedAt: now, source: 'Yahoo Finance (tidak resmi, tertunda ±10-15 menit), diambil GitHub Actions', tickers: {}, errors: {} };
  for (const t of tickers) if (spark.quotes[t]) latest.tickers[t] = { ...spark.quotes[t], currency: 'IDR' };

  const universe = { updatedAt: now, sources: notes, tickers: {} };
  const history = {};

  if (mode === 'full') {
    // Riwayat + dividen untuk kode yang punya harga (atau semua bila spark gagal total).
    const targets = Object.keys(latest.tickers).length ? Object.keys(latest.tickers) : tickers;
    await pool(targets, 6, async (t) => {
      try {
        const daily = await fetchChart(t, '1y', '1d');
        const monthly = await fetchChart(t, 'max', '1mo', 'div');
        latest.tickers[t] = { price: daily.price, previousClose: daily.previousClose, time: daily.time, currency: daily.currency };
        history[t] = {
          ticker: t,
          name: daily.name || names.get(t) || null,
          updatedAt: now,
          currency: daily.currency,
          source: 'Yahoo Finance (tidak resmi)',
          daily: daily.history,
          monthly: monthly.history,
          dividends: monthly.dividends,
          dividendDataFrom: monthly.history[0] ? Number(monthly.history[0][0].slice(0, 4)) : null,
        };
        names.set(t, history[t].name);
      } catch (e) {
        if (!latest.tickers[t]) latest.errors[t] = String(e.message || e);
      }
    });
    console.log(`Riwayat: ${Object.keys(history).length}/${targets.length}`);
    const sample = history.BBCA || Object.values(history)[0];
    if (sample) console.log(`Contoh ${sample.ticker}: ${sample.daily.length} hari, ${sample.monthly.length} bulan, ${sample.dividends.length} dividen sejak ${sample.dividendDataFrom}`);
  }

  let fundamentals = null;
  if (mode === 'full' && !args.includes('--no-fundamentals')) {
    try {
      const old = readOld('fundamentals.json');
      const targets = Object.keys(latest.tickers).length ? Object.keys(latest.tickers) : tickers;
      fundamentals = { updatedAt: now, source: 'Yahoo Finance (tidak resmi): quote, fundamentals-timeseries, assetProfile', tickers: await fetchFundamentals(targets, old?.tickers) };
      // Kode yang gagal hari ini tetap memakai data lama.
      for (const [k, v] of Object.entries(old?.tickers || {})) if (!fundamentals.tickers[k]) fundamentals.tickers[k] = v;
      const sample = fundamentals.tickers.ASII || Object.values(fundamentals.tickers)[0];
      if (sample) console.log(`Contoh fundamental: ${JSON.stringify(sample).slice(0, 400)}`);
    } catch (e) {
      console.error(`Fundamental gagal: ${e.message}`);
    }
  }

  for (const t of Object.keys(latest.tickers).sort()) universe.tickers[t] = { name: names.get(t) || null };
  const ok = Object.keys(latest.tickers).length;
  if (!ok) {
    console.error('Tidak ada harga yang berhasil diambil.');
    process.exit(1);
  }
  const sbn = await fetchSbn();
  console.log(`Yield SBN 10 th: ${sbn ? `${sbn.value}% (${sbn.time}, ${sbn.source})` : 'gagal'}`);
  if (check) return;
  if (sbn) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'sbn.json'), JSON.stringify({ updatedAt: now, ...sbn }) + '\n');
  }

  mkdirSync(join(dir, 'history'), { recursive: true });
  writeFileSync(join(dir, 'latest.json'), JSON.stringify(latest) + '\n');
  if (mode === 'full') {
    // Kode yang gagal hari ini tetap memakai nama lama supaya daftar tidak menyusut karena gangguan sesaat.
    for (const [k, v] of Object.entries(oldUniverse?.tickers || {})) if (!universe.tickers[k]) universe.tickers[k] = v;
    universe.count = Object.keys(universe.tickers).length;
    writeFileSync(join(dir, 'universe.json'), JSON.stringify(universe) + '\n');
    if (fundamentals) writeFileSync(join(dir, 'fundamentals.json'), JSON.stringify(fundamentals) + '\n');
    for (const [t, h] of Object.entries(history)) writeFileSync(join(dir, 'history', `${t}.json`), JSON.stringify(h) + '\n');
  }
  console.log(`Ditulis ${dir}: ${ok} harga${mode === 'full' ? `, ${Object.keys(history).length} riwayat, ${Object.keys(universe.tickers).length} kode di daftar` : ''}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
