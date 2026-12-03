#!/usr/bin/env node
// Pengambil data pasar untuk SEMUA saham IDX. Dijalankan oleh GitHub Actions (.github/workflows/prices.yml).
//
// Mode:
//   --mode quick  (tiap 15 menit di jam bursa) harga terkini semua saham       -> prices/latest.json
//   --mode full   (sekali sehari setelah bursa tutup) daftar saham, riwayat harga
//                 harian 1 tahun + bulanan, dividen, EPS tahunan, yield SBN     -> prices/universe.json,
//                 prices/history/<KODE>.json, prices/macro.json, prices/latest.json
//
// Sumber (gratis, tanpa kunci API, TIDAK resmi; bisa berubah sewaktu-waktu):
//   - harga, dividen, EPS : Yahoo Finance (kode IDX + ".JK")
//   - daftar saham        : Wikipedia (daftar emiten BEI), digabung prices/tickers.json, lalu disaring Yahoo
//                           (kode yang tidak punya harga dibuang). Situs IDX memblokir akses otomatis.
//   - yield obligasi      : FRED (St. Louis Fed), seri OECD imbal hasil obligasi pemerintah 10 tahun Indonesia
//
// Opsi: --outdir out  --tickers BBCA,TLKM (tambahan)  --limit N (uji coba)  --check (uji, tanpa menulis)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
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
    previousClose: meta.chartPreviousClose ?? meta.previousClose ?? (history.length > 1 ? history.at(-2)[1] : null),
    currency: meta.currency || 'IDR',
    time: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    name: meta.longName || meta.shortName || null,
    firstTradeDate: meta.firstTradeDate ? day(meta.firstTradeDate, gmt) : null,
    history,
    dividends,
  };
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
      previousClose: prev ?? (valid.length > 1 ? r2(valid.at(-2)[0]) : null),
      time: lastTs ? new Date(lastTs * 1000).toISOString() : null,
    };
  };
  if (json?.spark?.result) {
    for (const res of json.spark.result) {
      const r = res.response?.[0];
      if (!r) continue;
      put(res.symbol, r.indicators?.quote?.[0]?.close, r.timestamp, r.meta?.chartPreviousClose ?? r.meta?.previousClose, r.meta);
    }
  } else if (json && typeof json === 'object') {
    for (const [sym, r] of Object.entries(json)) if (r && Array.isArray(r.close)) put(sym, r.close, r.timestamp, r.chartPreviousClose ?? r.previousClose);
  }
  return out;
}

/** Respons fundamentals-timeseries Yahoo -> { currency, annual: [{ year, eps }] } */
export function parseFundamentals(json) {
  const annual = new Map();
  let currency = null;
  for (const res of json?.timeseries?.result || []) {
    const type = res.meta?.type?.[0];
    const key = type === 'annualDilutedEPS' ? 'eps' : type === 'annualBasicEPS' ? 'basicEps' : null;
    if (!key) continue;
    for (const v of res[type] || []) {
      const val = v?.reportedValue?.raw;
      if (!v?.asOfDate || typeof val !== 'number') continue;
      const year = Number(v.asOfDate.slice(0, 4));
      currency = currency || v.currencyCode || null;
      annual.set(year, { ...(annual.get(year) || { year }), [key]: r2(val) });
    }
  }
  const rows = [...annual.values()].map((a) => ({ year: a.year, eps: a.eps ?? a.basicEps })).filter((a) => typeof a.eps === 'number');
  return { currency, annual: rows.sort((a, b) => a.year - b.year) };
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

/** CSV FRED (DATE,VALUE) -> { date, value } terakhir */
export function parseFredCsv(text) {
  const rows = String(text)
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(','))
    .filter(([, v]) => v && v !== '.' && Number.isFinite(Number(v)));
  const last = rows.at(-1);
  return last ? { date: last[0], value: Number(last[1]) } : null;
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

async function fetchFundamentals(t) {
  const now = Math.floor(Date.now() / 1000);
  const url = `${Y}/ws/fundamentals-timeseries/v1/finance/timeseries/${t}.JK?symbol=${t}.JK&type=annualDilutedEPS,annualBasicEPS&period1=946684800&period2=${now}`;
  return parseFundamentals(await getJson(url, { tries: 2 }));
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

// Seri FRED untuk imbal hasil obligasi pemerintah Indonesia (dicoba berurutan).
const FRED_SERIES = [
  ['INTGSBIDM193N', 'FRED/IMF INTGSBIDM193N: imbal hasil obligasi pemerintah Indonesia (bulanan)'],
  ['IRLTLT01IDM156N', 'FRED/OECD IRLTLT01IDM156N: imbal hasil obligasi pemerintah 10 tahun Indonesia (bulanan)'],
];

async function fetchMacro() {
  for (const [id, source] of FRED_SERIES) {
    try {
      const last = parseFredCsv(await getJson(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`, { text: true, tries: 2 }));
      if (last) return { bondYield10y: { value: last.value, date: last.date, source } };
    } catch (e) {
      console.error(`yield obligasi ${id} gagal: ${e.message}`);
    }
  }
  return null;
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
  const macro = mode === 'full' ? await fetchMacro() : null;

  if (mode === 'full') {
    // Riwayat + dividen untuk kode yang punya harga (atau semua bila spark gagal total).
    const targets = Object.keys(latest.tickers).length ? Object.keys(latest.tickers) : tickers;
    let fundOk = 0;
    await pool(targets, 6, async (t) => {
      try {
        const daily = await fetchChart(t, '1y', '1d');
        const monthly = await fetchChart(t, 'max', '1mo', 'div');
        let fundamentals = null;
        try {
          fundamentals = await fetchFundamentals(t);
          if (fundamentals.annual.length) fundOk++;
        } catch {
          /* fundamental opsional */
        }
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
          fundamentals: fundamentals?.annual.length ? { ...fundamentals, source: 'Yahoo Finance (tidak resmi)' } : null,
        };
        names.set(t, history[t].name);
      } catch (e) {
        if (!latest.tickers[t]) latest.errors[t] = String(e.message || e);
      }
    });
    console.log(`Riwayat: ${Object.keys(history).length}/${targets.length}; EPS tahunan: ${fundOk}; yield obligasi: ${macro ? `${macro.bondYield10y.value}% (${macro.bondYield10y.date})` : 'gagal'}`);
    const sample = history.BBCA || Object.values(history)[0];
    if (check && sample) {
      try {
        const now2 = Math.floor(Date.now() / 1000);
        const res = await fetch(`${Y}/ws/fundamentals-timeseries/v1/finance/timeseries/${sample.ticker}.JK?symbol=${sample.ticker}.JK&type=annualDilutedEPS&period1=946684800&period2=${now2}`, { headers: UA });
        console.log(`Diagnosa EPS: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
      } catch (e) {
        console.log(`Diagnosa EPS: ${e.message}`);
      }
    }
    if (sample) console.log(`Contoh ${sample.ticker}: ${sample.daily.length} hari, ${sample.monthly.length} bulan, ${sample.dividends.length} dividen sejak ${sample.dividendDataFrom}, EPS ${JSON.stringify(sample.fundamentals?.annual?.slice(-3) || [])}`);
  }

  for (const t of Object.keys(latest.tickers).sort()) universe.tickers[t] = { name: names.get(t) || null };
  const ok = Object.keys(latest.tickers).length;
  if (!ok) {
    console.error('Tidak ada harga yang berhasil diambil.');
    process.exit(1);
  }
  if (check) return;

  mkdirSync(join(dir, 'history'), { recursive: true });
  writeFileSync(join(dir, 'latest.json'), JSON.stringify(latest) + '\n');
  if (mode === 'full') {
    // Kode yang gagal hari ini tetap memakai nama lama supaya daftar tidak menyusut karena gangguan sesaat.
    for (const [k, v] of Object.entries(oldUniverse?.tickers || {})) if (!universe.tickers[k]) universe.tickers[k] = v;
    universe.count = Object.keys(universe.tickers).length;
    writeFileSync(join(dir, 'universe.json'), JSON.stringify(universe) + '\n');
    for (const [t, h] of Object.entries(history)) writeFileSync(join(dir, 'history', `${t}.json`), JSON.stringify(h) + '\n');
    if (macro) writeFileSync(join(dir, 'macro.json'), JSON.stringify({ updatedAt: now, ...macro }) + '\n');
    else if (!existsSync(join(dir, 'macro.json'))) writeFileSync(join(dir, 'macro.json'), JSON.stringify({ updatedAt: now }) + '\n');
  }
  console.log(`Ditulis ${dir}: ${ok} harga${mode === 'full' ? `, ${Object.keys(history).length} riwayat, ${Object.keys(universe.tickers).length} kode di daftar` : ''}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
