// Data pasar pelengkap dari internet (diambil oleh GitHub Actions, lihat scripts/update-prices.js):
// riwayat dividen dan laba per saham tahunan per emiten, disimpan di branch `price-data`
// sebagai prices/history/<KODE>.json. Fungsi di sini murni, dipakai halaman web, CLI, dan test.

/** URL file data pasar per emiten di branch price-data. */
export const marketHistoryUrl = (repo, ticker) => `https://raw.githubusercontent.com/${repo}/price-data/prices/history/${String(ticker).toUpperCase()}.json`;
/** URL daftar semua saham yang dipantau. */
export const universeUrl = (repo) => `https://raw.githubusercontent.com/${repo}/price-data/prices/universe.json`;
/** URL data makro (imbal hasil obligasi pemerintah). */
export const macroUrl = (repo) => `https://raw.githubusercontent.com/${repo}/price-data/prices/macro.json`;

/** Jumlah dividen per tahun kalender. dividends: [[YYYY-MM-DD, jumlah], ...] */
export function dividendsByYear(dividends) {
  const out = new Map();
  for (const [date, amount] of dividends || []) {
    const y = Number(String(date).slice(0, 4));
    if (!Number.isFinite(y) || !(amount > 0)) continue;
    out.set(y, (out.get(y) || 0) + amount);
  }
  return out;
}

/**
 * Tahun dividen berturut-turut sampai tahun terakhir yang membayar.
 * Tahun berjalan yang belum membayar tidak memutus rangkaian (dividen IDX biasanya dibayar sekali setahun).
 * Rangkaian dihitung sejak awal data sumber, jadi hasilnya "minimal N tahun" bila data mulai di tahun pertama.
 * @returns {{ years: number, from: number|null, to: number|null, dataFrom: number|null, cappedByData: boolean, broken: boolean }}
 */
export function dividendStreak(dividends, { today = new Date(), dataFrom = null } = {}) {
  const byYear = dividendsByYear(dividends);
  const first = dataFrom ?? (byYear.size ? Math.min(...byYear.keys()) : null);
  if (!byYear.size) return { years: 0, from: null, to: null, dataFrom: first, cappedByData: false, broken: false };
  const thisYear = today.getUTCFullYear();
  let y = byYear.has(thisYear) ? thisYear : thisYear - 1;
  // Terakhir membayar sebelum tahun lalu: rangkaian sudah putus.
  if (!byYear.has(y)) return { years: 0, from: null, to: Math.max(...byYear.keys()), dataFrom: first, cappedByData: false, broken: true };
  const to = y;
  let n = 0;
  while (byYear.has(y)) {
    n++;
    y--;
  }
  const from = y + 1;
  return { years: n, from, to, dataFrom: first, cappedByData: first != null && from <= first, broken: false };
}

/**
 * Baris historicalSummary dari data pasar: EPS tahunan (fundamental) dan dividen per saham per tahun.
 * Hanya dipakai untuk tahun/field yang tidak ada di laporan yang diunggah (laporan selalu menang).
 * Dividen tahun berjalan (belum lengkap) tidak dimasukkan.
 */
export function marketHistoryRows(market, { currency = 'IDR', today = new Date() } = {}) {
  if (!market) return [];
  const rows = new Map();
  const row = (y) => rows.get(y) || rows.set(y, { year: y }).get(y);
  const priceCur = market.currency || 'IDR';
  if (priceCur === currency) {
    for (const [y, dps] of dividendsByYear(market.dividends)) if (y < today.getUTCFullYear()) row(y).dividendsPerShare = Math.round(dps * 100) / 100;
  }
  const f = market.fundamentals;
  if (f && (f.currency || priceCur) === currency) {
    for (const a of f.annual || []) if (Number.isFinite(a.year) && Number.isFinite(a.eps)) row(a.year).eps = a.eps;
  }
  return [...rows.values()].sort((a, b) => a.year - b.year);
}

/**
 * Tambahkan data pasar ke daftar file analisis ({ name, data }).
 * - historicalSummary: diletakkan paling depan supaya angka dari laporan menimpa.
 * - consecutiveDividendYears: dari riwayat dividen, kecuali sudah diisi (manual atau di file).
 * @returns {{ files, used: { rows: number, dividendStreak: object|null, years: number[] } }}
 */
export function supplementWithMarketData(files, market, opts = {}) {
  if (!files.length || !market) return { files, used: { rows: 0, dividendStreak: null, years: [] } };
  const currency = files.map((f) => f.data?.company?.currency).filter(Boolean).at(-1) || 'IDR';
  const rows = marketHistoryRows(market, { currency, today: opts.today });
  const streak = market.dividends ? dividendStreak(market.dividends, { today: opts.today, dataFrom: market.dividendDataFrom ?? null }) : null;
  const hasManual = files.some((f) => Number.isFinite(Number(f.data?.company?.consecutiveDividendYears)) && f.data.company.consecutiveDividendYears !== '' && f.data.company.consecutiveDividendYears != null);
  const out = files.map((f) => ({ ...f }));
  const firstData = out[0].data || {};
  out[0] = { ...out[0], data: { ...firstData, historicalSummary: [...rows, ...(firstData.historicalSummary || [])] } };
  if (streak && !hasManual) {
    const last = out.length - 1;
    out[last] = { ...out[last], data: { ...out[last].data, company: { ...out[last].data.company, consecutiveDividendYears: streak.years, dividendYearsSource: `riwayat dividen ${market.source || 'Yahoo Finance'}${streak.cappedByData ? `, data mulai ${streak.dataFrom} (bisa lebih panjang)` : ''}` } } };
  }
  return { files: out, used: { rows: rows.length, dividendStreak: streak, years: rows.map((r) => r.year) } };
}
