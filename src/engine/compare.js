// Perbandingan 2-4 saham berdampingan, ditambah median sektornya, dari data ringkas fundamentals.json.

import { screenMetrics, PRESETS, isFinancialSector, sectorLabel } from './screener.js';

const num = (x) => typeof x === 'number' && Number.isFinite(x);

export const MAX_COMPARE = 4;

/** Baris yang dibandingkan. better: 'low' = makin kecil makin baik, 'high' = makin besar makin baik. */
export const COMPARE_ROWS = [
  { id: 'price', label: 'Harga', format: 'perShare' },
  { id: 'pe', label: 'P/E', format: 'x', better: 'low', hint: 'Graham: ≤ 15' },
  { id: 'pb', label: 'P/B', format: 'x', better: 'low', hint: 'Graham: ≤ 1,5' },
  { id: 'peXpb', label: 'P/E × P/B', format: 'x', better: 'low', hint: 'Graham: ≤ 22,5' },
  { id: 'gnGap', label: 'Harga vs Graham Number', format: 'pct', better: 'low', hint: 'negatif = di bawah batas, ada ruang' },
  { id: 'dy', label: 'Dividend yield', format: 'pct', better: 'high' },
  { id: 'roe', label: 'ROE (tahun buku terakhir)', format: 'pct', better: 'high', hint: 'baik ≥ 15%' },
  { id: 'currentRatio', label: 'Current ratio', format: 'x', better: 'high', hint: 'Graham: ≥ 2 (bukan untuk bank)' },
  { id: 'debtToWc', label: 'Utang jangka panjang / modal kerja', format: 'x', better: 'low', hint: 'Graham: ≤ 1' },
  { id: 'epsGrowth', label: 'Pertumbuhan EPS (periode data)', format: 'pct', better: 'high' },
  { id: 'mcap', label: 'Kapitalisasi pasar', format: 'money' },
  { id: 'defensive', label: 'Uji investor defensive lulus', format: 'text' },
];

function rowValues(m, tests) {
  return {
    ...m,
    gnGap: num(m.price) && num(m.grahamNumber) && m.grahamNumber > 0 ? m.price / m.grahamNumber - 1 : null,
    debtToWc: num(m.workingCapital) && m.workingCapital > 0 ? (m.longTermDebt ?? 0) / m.workingCapital : null,
    defensive: `${tests.filter((t) => t.pass).length}/${tests.length}`,
  };
}

export function median(xs) {
  const a = xs.filter(num).sort((x, y) => x - y);
  if (!a.length) return null;
  const k = Math.floor(a.length / 2);
  return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2;
}

/** Median setiap metrik untuk semua saham satu sektor yang punya harga. */
export function sectorMedians(fundamentals, prices, sector) {
  const vals = [];
  for (const [t, f] of Object.entries(fundamentals?.tickers || {})) {
    if ((f.sector || null) !== sector) continue;
    const price = prices[t]?.price;
    if (!num(price)) continue;
    const m = screenMetrics(f, price);
    vals.push(rowValues(m, PRESETS.defensive.tests(m, isFinancialSector(sector))));
  }
  const out = { count: vals.length };
  for (const r of COMPARE_ROWS) if (r.format !== 'text' && r.id !== 'price' && r.id !== 'mcap') out[r.id] = median(vals.map((v) => v[r.id]));
  out.mcap = median(vals.map((v) => v.mcap));
  return out;
}

/**
 * @param {object} fundamentals isi fundamentals.json
 * @param {Record<string,{price:number}>} prices
 * @param {string[]} tickers 1-4 kode
 * @returns {{ stocks, sectors, rows }} rows[i].cells sejajar dengan stocks lalu sectors; best = indeks saham terbaik
 */
export function compareStocks(fundamentals, prices, tickers) {
  const stocks = [];
  for (const t of tickers.slice(0, MAX_COMPARE)) {
    const f = fundamentals?.tickers?.[t];
    if (!f) {
      stocks.push({ ticker: t, missing: true, values: {} });
      continue;
    }
    const fin = isFinancialSector(f.sector);
    const m = screenMetrics(f, prices[t]?.price ?? null);
    const tests = PRESETS.defensive.tests(m, fin);
    stocks.push({ ticker: t, name: f.name || null, sector: f.sector || null, sectorLabel: sectorLabel(f.sector), financial: fin, values: rowValues(m, tests) });
  }
  const sectorList = [...new Set(stocks.filter((s) => !s.missing && s.sector).map((s) => s.sector))];
  const sectors = sectorList.map((s) => ({ sector: s, label: sectorLabel(s), values: sectorMedians(fundamentals, prices, s) }));
  const rows = COMPARE_ROWS.map((r) => {
    const cells = [...stocks.map((s) => s.values[r.id] ?? null), ...sectors.map((s) => s.values[r.id] ?? null)];
    let best = null;
    if (r.better) {
      const cand = stocks.map((s, i) => ({ i, v: s.values[r.id] })).filter((x) => num(x.v) && !(r.id === 'pe' && x.v <= 0));
      if (cand.length > 1) best = cand.reduce((a, b) => ((r.better === 'low' ? b.v < a.v : b.v > a.v) ? b : a)).i;
    }
    return { ...r, cells, best };
  });
  return { stocks, sectors, rows };
}
