// Screener Graham untuk semua saham IDX dari data ringkas (prices/fundamentals.json, diambil GitHub Actions).
// Ini saringan awal, bukan analisis lengkap: angkanya dari Yahoo Finance (tidak resmi) dan hanya 4 tahun laporan.
// Saham yang lolos sebaiknya dianalisis penuh dengan mengunggah laporan keuangannya.

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const div = (a, b) => (num(a) && num(b) && b !== 0 ? a / b : null);

/** URL data fundamental semua saham di branch price-data. */
export const fundamentalsUrl = (repo) => `https://raw.githubusercontent.com/${repo}/price-data/prices/fundamentals.json`;

/** Sektor Yahoo (bahasa Inggris) -> label Indonesia + jenis untuk aturan Graham. */
export const SECTOR_ID = {
  'Financial Services': 'Keuangan',
  'Consumer Defensive': 'Barang konsumsi primer',
  'Consumer Cyclical': 'Barang konsumsi non-primer',
  'Basic Materials': 'Bahan baku',
  Energy: 'Energi',
  Industrials: 'Perindustrian',
  'Real Estate': 'Properti',
  Technology: 'Teknologi',
  Healthcare: 'Kesehatan',
  Utilities: 'Utilitas',
  'Communication Services': 'Telekomunikasi & media',
};
export const sectorLabel = (s) => (s ? SECTOR_ID[s] || s : 'Belum diketahui');
export const isFinancialSector = (s) => s === 'Financial Services';

/** Angka siap saring untuk satu saham, dengan harga terkini. */
export function screenMetrics(f, price) {
  const years = (f.years || []).filter((y) => num(y.year));
  const last = years.at(-1) || {};
  const eps = num(f.eps) ? f.eps : last.eps;
  const shares = num(f.shares) ? f.shares : last.shares;
  const bvps = num(f.bvps) ? f.bvps : div(last.equity, shares);
  const ncav = num(last.currentAssets) && num(last.totalLiabilities) ? last.currentAssets - last.totalLiabilities : null;
  const ncavps = div(ncav, shares);
  const wc = num(last.currentAssets) && num(last.currentLiabilities) ? last.currentAssets - last.currentLiabilities : null;
  const epsYears = years.filter((y) => num(y.eps));
  const firstEps = epsYears[0];
  const lastEps = epsYears.at(-1);
  const pe = num(price) && num(eps) && eps > 0 ? price / eps : null;
  const pb = num(price) && num(bvps) && bvps > 0 ? price / bvps : null;
  return {
    price: num(price) ? price : null,
    eps: num(eps) ? eps : null,
    bvps: num(bvps) ? bvps : null,
    pe,
    pb,
    peXpb: num(pe) && num(pb) ? pe * pb : null,
    dy: num(price) && price > 0 && num(f.dps) ? f.dps / price : null,
    roe: div(last.netIncome, last.equity),
    currentRatio: div(last.currentAssets, last.currentLiabilities),
    workingCapital: wc,
    longTermDebt: num(last.longTermDebt) ? last.longTermDebt : null,
    ncavps,
    grahamNumber: num(eps) && num(bvps) && eps > 0 && bvps > 0 ? Math.sqrt(22.5 * eps * bvps) : null,
    epsYears: epsYears.length,
    lossYears: epsYears.filter((y) => y.eps <= 0).length,
    epsGrowth: firstEps && lastEps && lastEps.year > firstEps.year && firstEps.eps > 0 ? lastEps.eps / firstEps.eps - 1 : null,
    epsFrom: firstEps?.year ?? null,
    epsTo: lastEps?.year ?? null,
    paysDividend: num(f.dps) ? f.dps > 0 : null,
    mcap: num(f.mcap) ? f.mcap : num(price) && num(shares) ? price * shares : null,
    lastYear: last.year ?? null,
  };
}

const test = (id, label, pass, value, note) => ({ id, label, pass: pass == null ? null : Boolean(pass), value, note });

/**
 * Saringan siap pakai. Setiap uji: pass true/false/null (null = data kurang atau tidak berlaku).
 * Diadaptasi dari The Intelligent Investor Bab 14 (defensive) dan 15 (enterprising, net-net).
 */
export const PRESETS = {
  defensive: {
    label: 'Investor defensive',
    note: 'Bab 14, disederhanakan: data hanya ±4 tahun, jadi syarat 10/20 tahun belum bisa dinilai penuh.',
    tests(m, fin) {
      return [
        test('pe', 'P/E ≤ 15', m.pe == null ? (num(m.eps) && m.eps <= 0 ? false : null) : m.pe <= 15, m.pe),
        test('pepb', 'P/E × P/B ≤ 22,5', m.peXpb == null ? null : m.peXpb <= 22.5, m.peXpb),
        test('cr', 'Current ratio ≥ 2', fin ? null : m.currentRatio == null ? null : m.currentRatio >= 2, m.currentRatio, fin ? 'tidak berlaku untuk sektor keuangan' : undefined),
        test('ltd', 'Utang jangka panjang ≤ modal kerja', fin ? null : m.workingCapital == null ? null : (m.longTermDebt ?? 0) <= m.workingCapital, m.longTermDebt, fin ? 'tidak berlaku untuk sektor keuangan' : undefined),
        test('loss', 'Laba positif setiap tahun yang tersedia', m.epsYears ? m.lossYears === 0 : null, m.epsYears ? `${m.epsYears} tahun` : null),
        test('div', 'Membagikan dividen', m.paysDividend, m.dy),
        test('grow', 'EPS tumbuh selama periode data', m.epsGrowth == null ? null : m.epsGrowth > 0, m.epsGrowth),
      ];
    },
  },
  enterprising: {
    label: 'Investor enterprising',
    note: 'Bab 15: harga murah relatif terhadap laba dan aset, keuangan cukup sehat.',
    tests(m, fin) {
      return [
        test('cr', 'Current ratio ≥ 1,5', fin ? null : m.currentRatio == null ? null : m.currentRatio >= 1.5, m.currentRatio, fin ? 'tidak berlaku untuk sektor keuangan' : undefined),
        test('ltd', 'Utang jangka panjang ≤ 110% modal kerja', fin ? null : m.workingCapital == null ? null : (m.longTermDebt ?? 0) <= 1.1 * m.workingCapital, m.longTermDebt, fin ? 'tidak berlaku untuk sektor keuangan' : undefined),
        test('loss', 'Tidak rugi di tahun yang tersedia', m.epsYears ? m.lossYears === 0 : null, m.epsYears ? `${m.epsYears} tahun` : null),
        test('div', 'Ada dividen', m.paysDividend, m.dy),
        test('pe', 'P/E ≤ 9', m.pe == null ? (num(m.eps) && m.eps <= 0 ? false : null) : m.pe <= 9, m.pe),
        test('pb', 'Harga < 120% nilai buku', m.pb == null ? null : m.pb < 1.2, m.pb),
      ];
    },
  },
  netnet: {
    label: 'Net-net (di bawah 2/3 NCAV)',
    primary: true,
    note: 'Bab 15: harga di bawah dua pertiga aset lancar dikurangi seluruh utang. Langka, tetapi menurut Graham paling aman.',
    tests(m, fin) {
      return [
        test('ncav', 'Harga ≤ 2/3 NCAV per saham', fin ? null : m.ncavps == null || m.price == null ? null : m.ncavps > 0 && m.price <= (2 / 3) * m.ncavps, m.ncavps, fin ? 'tidak berlaku untuk sektor keuangan' : undefined),
        test('loss', 'Laba tahun terakhir positif', m.eps == null ? null : m.eps > 0, m.eps),
      ];
    },
  },
  grahamNumber: {
    label: 'Di bawah Graham Number',
    primary: true,
    note: 'Harga di bawah √(22,5 × EPS × nilai buku per saham), batas harga wajar investor defensive.',
    tests(m) {
      return [
        test('gn', 'Harga < Graham Number', m.grahamNumber == null || m.price == null ? (num(m.eps) && m.eps <= 0 ? false : null) : m.price < m.grahamNumber, m.grahamNumber),
        test('loss', 'Laba positif setiap tahun yang tersedia', m.epsYears ? m.lossYears === 0 : null, m.epsYears ? `${m.epsYears} tahun` : null),
      ];
    },
  },
};

/**
 * Jalankan saringan untuk semua saham.
 * @param {{ tickers: Record<string, object> }} fundamentals isi fundamentals.json
 * @param {Record<string, {price:number}>} prices harga terkini (prices/latest.json .tickers)
 * @param {{ preset?: string, sector?: string, maxPe?: number, maxPb?: number, minDy?: number, minRoe?: number, excludeFinancial?: boolean, onlyPassing?: boolean, names?: Record<string,string> }} opts
 */
export function runScreen(fundamentals, prices = {}, opts = {}) {
  const preset = PRESETS[opts.preset || 'defensive'];
  const rows = [];
  for (const [t, f] of Object.entries(fundamentals?.tickers || {})) {
    const price = prices[t]?.price ?? null;
    const fin = isFinancialSector(f.sector);
    if (opts.excludeFinancial && fin) continue;
    if (opts.sector && (f.sector || '') !== opts.sector) continue;
    const m = screenMetrics(f, price);
    if (m.price == null) continue;
    if (num(opts.maxPe) && !(m.pe != null && m.pe <= opts.maxPe)) continue;
    if (num(opts.maxPb) && !(m.pb != null && m.pb <= opts.maxPb)) continue;
    if (num(opts.minDy) && !(m.dy != null && m.dy >= opts.minDy)) continue;
    if (num(opts.minRoe) && !(m.roe != null && m.roe >= opts.minRoe)) continue;
    const tests = preset.tests(m, fin);
    const scored = tests.filter((x) => x.pass != null);
    const passed = scored.filter((x) => x.pass).length;
    const failed = scored.length - passed;
    const row = { ticker: t, name: f.name || opts.names?.[t] || null, sector: f.sector || null, financial: fin, metrics: m, tests, passed, failed, scored: scored.length, total: tests.length };
    // "Lolos": tidak ada yang gagal; untuk saringan dengan uji utama (net-net, Graham Number), uji utama harus lulus.
    if (opts.onlyPassing && (failed > 0 || passed === 0 || (preset.primary && tests[0].pass !== true))) continue;
    rows.push(row);
  }
  // Paling banyak lulus dan tanpa gagal di atas, lalu P/E terendah.
  rows.sort((a, b) => a.failed - b.failed || b.passed - a.passed || (a.metrics.pe ?? 1e9) - (b.metrics.pe ?? 1e9));
  return rows;
}

/** Daftar sektor yang ada di data, urut abjad label Indonesia. */
export function sectorsIn(fundamentals) {
  const set = new Set(Object.values(fundamentals?.tickers || {}).map((f) => f.sector).filter(Boolean));
  return [...set].sort((a, b) => sectorLabel(a).localeCompare(sectorLabel(b), 'id'));
}
