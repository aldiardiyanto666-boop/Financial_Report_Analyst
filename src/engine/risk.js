// Skor risiko berbasis aturan (BUKAN prediksi harga dan bukan machine learning).
// Setiap komponen transparan: nilai, zona, poin, dan sumber. Skor 0-100: makin tinggi makin berisiko.

const num = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Altman Z-score (1968), perusahaan manufaktur publik:
 *   Z = 1,2 X1 + 1,4 X2 + 3,3 X3 + 0,6 X4 + 1,0 X5
 *   X1 = modal kerja / total aset, X2 = saldo laba / total aset, X3 = EBIT / total aset,
 *   X4 = nilai pasar ekuitas / total liabilitas, X5 = penjualan / total aset
 *   Zona: > 2,99 aman; 1,81-2,99 abu-abu; < 1,81 tertekan.
 */
export function altmanZ({ workingCapital, retainedEarnings, ebit, marketValueEquity, totalLiabilities, sales, totalAssets }) {
  if (![workingCapital, retainedEarnings, ebit, marketValueEquity, totalLiabilities, sales, totalAssets].every(num) || totalAssets <= 0 || totalLiabilities <= 0) return null;
  const z = 1.2 * (workingCapital / totalAssets) + 1.4 * (retainedEarnings / totalAssets) + 3.3 * (ebit / totalAssets) + 0.6 * (marketValueEquity / totalLiabilities) + 1.0 * (sales / totalAssets);
  return { model: 'Z (manufaktur, 1968)', z, zone: z > 2.99 ? 'aman' : z >= 1.81 ? 'abu-abu' : 'tertekan' };
}

/**
 * Altman Z''-score (1995) untuk non-manufaktur dan pasar berkembang:
 *   Z'' = 6,56 X1 + 3,26 X2 + 6,72 X3 + 1,05 X4,  X4 = nilai buku ekuitas / total liabilitas
 *   Zona: > 2,60 aman; 1,10-2,60 abu-abu; < 1,10 tertekan.
 */
export function altmanZDoublePrime({ workingCapital, retainedEarnings, ebit, bookEquity, totalLiabilities, totalAssets }) {
  if (![workingCapital, retainedEarnings, ebit, bookEquity, totalLiabilities, totalAssets].every(num) || totalAssets <= 0 || totalLiabilities <= 0) return null;
  const z = 6.56 * (workingCapital / totalAssets) + 3.26 * (retainedEarnings / totalAssets) + 6.72 * (ebit / totalAssets) + 1.05 * (bookEquity / totalLiabilities);
  return { model: "Z'' (non-manufaktur/pasar berkembang, 1995)", z, zone: z > 2.6 ? 'aman' : z >= 1.1 ? 'abu-abu' : 'tertekan' };
}

/** Konsistensi laba dari deret EPS tahunan: jumlah tahun rugi, jumlah tahun turun, koefisien variasi. */
export function earningsConsistency(epsSeries) {
  const xs = epsSeries.filter(num);
  if (xs.length < 3) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
  let declines = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] < xs[i - 1]) declines++;
  return { years: xs.length, losses: xs.filter((x) => x <= 0).length, declines, cv: mean > 0 ? sd / mean : null };
}

/** Tren: perubahan relatif nilai terakhir dibanding nilai pertama. */
export function trend(values) {
  const xs = values.filter((v) => num(v.value));
  if (xs.length < 2) return null;
  const a = xs[0].value;
  const b = xs[xs.length - 1].value;
  return { from: xs[0].label, to: xs[xs.length - 1].label, first: a, last: b, change: a !== 0 ? b / a - 1 : null, delta: b - a };
}

/**
 * @param {object} ctx { sector, latestBs, flows, derived, price, shares, periods (normalized), series }
 */
export function riskScore(ctx) {
  const { sector, latestBs: bs, flows, derived: d, price, series, periods } = ctx;
  const components = [];
  const add = (id, label, points, max, detail, source) => components.push({ id, label, points, max, detail, source });

  // 1. Altman
  let altman = null;
  if (sector !== 'financial') {
    const ebit = num(flows.incomeStatement.pretaxIncome) && num(flows.incomeStatement.interestExpense)
      ? flows.incomeStatement.pretaxIncome + flows.incomeStatement.interestExpense
      : flows.incomeStatement.operatingIncome;
    const base = { workingCapital: d.wc, retainedEarnings: bs.retainedEarnings, ebit, totalLiabilities: bs.totalLiabilities, totalAssets: bs.totalAssets };
    altman = sector === 'industrial' && num(price) && num(d.shares)
      ? altmanZ({ ...base, marketValueEquity: price * d.shares, sales: flows.incomeStatement.revenue })
      : altmanZDoublePrime({ ...base, bookEquity: bs.totalEquity ?? bs.equityParent });
  }
  if (altman) {
    add('altman', `Altman ${altman.model}`, altman.zone === 'aman' ? 0 : altman.zone === 'abu-abu' ? 15 : 35, 35, `Z = ${altman.z.toFixed(2)} (${altman.zone})`, 'Altman 1968 / 1995');
  } else {
    add('altman', 'Altman Z-score', null, 35, sector === 'financial' ? 'Tidak berlaku untuk sektor keuangan' : 'Data kurang (butuh saldo laba, total aset, total liabilitas, EBIT)', 'Altman 1968 / 1995');
  }

  // 2. Tren utang berbunga / ekuitas antar periode neraca
  const DEBT_KEYS = ['shortTermDebt', 'currentPortionLongTermDebt', 'longTermDebt', 'leaseLiabilities'];
  // Hanya neraca yang memuat minimal satu field utang; field kosong tidak dianggap nol.
  const bsPeriods = periods.filter((p) => num(p.balanceSheet.equityParent) && p.balanceSheet.equityParent > 0 && DEBT_KEYS.some((k) => num(p.balanceSheet[k])));
  const debtOf = (b) => DEBT_KEYS.reduce((s, k) => s + (num(b[k]) ? b[k] : 0), 0);
  const deTrend = sector === 'financial' ? null : trend(bsPeriods.map((p) => ({ label: p.label, value: debtOf(p.balanceSheet) / p.balanceSheet.equityParent })));
  if (deTrend) {
    const pts = deTrend.delta > 0.25 ? 15 : deTrend.delta > 0.05 ? 8 : 0;
    add('debtTrend', 'Tren utang berbunga / ekuitas', pts, 15, `${deTrend.from}: ${deTrend.first.toFixed(2)}x -> ${deTrend.to}: ${deTrend.last.toFixed(2)}x`, 'Graham & Meredith 1937, hlm. 86-87');
  } else {
    const why = sector === 'financial' ? 'Tidak berlaku untuk sektor keuangan (simpanan nasabah bukan utang berbunga biasa)' : 'Butuh minimal 2 neraca yang memuat data utang';
    add('debtTrend', 'Tren utang berbunga / ekuitas', null, 15, why, 'Graham & Meredith 1937, hlm. 86-87');
  }

  // 3. Pinjaman bank tumbuh lebih cepat dari penjualan (IFS hlm. 43-44), antar periode setahun penuh
  const fys = periods.filter((p) => p.months === 12 && num(p.balanceSheet.shortTermDebt) && num(p.incomeStatement.revenue));
  if (fys.length >= 2) {
    const a = fys[0];
    const b = fys[fys.length - 1];
    const loanG = a.balanceSheet.shortTermDebt > 0 ? b.balanceSheet.shortTermDebt / a.balanceSheet.shortTermDebt - 1 : b.balanceSheet.shortTermDebt > 0 ? Infinity : 0;
    const salesG = b.incomeStatement.revenue / a.incomeStatement.revenue - 1;
    add('bankLoans', 'Pinjaman bank tumbuh lebih cepat dari penjualan', loanG > salesG && b.balanceSheet.shortTermDebt > 0 ? 10 : 0, 10, `${a.label}->${b.label}: pinjaman ${(loanG * 100).toFixed(1)}%, penjualan ${(salesG * 100).toFixed(1)}%`, 'Graham & Meredith 1937, hlm. 43-44');
  } else add('bankLoans', 'Pinjaman bank tumbuh lebih cepat dari penjualan', null, 10, 'Butuh minimal 2 laporan tahunan', 'Graham & Meredith 1937, hlm. 43-44');

  // 4. Konsistensi laba
  const ec = earningsConsistency(series.slice(-10).map((s) => s.eps));
  if (ec) {
    const pts = Math.min(20, ec.losses * 10) + (ec.cv != null && ec.cv > 0.5 ? 10 : ec.cv != null && ec.cv > 0.25 ? 5 : ec.cv == null ? 10 : 0);
    add('earnings', 'Konsistensi laba (EPS tahunan)', Math.min(30, pts), 30, `${ec.years} tahun: ${ec.losses} rugi, ${ec.declines} kali turun, koef. variasi ${ec.cv == null ? '-' : ec.cv.toFixed(2)}`, 'The Intelligent Investor Bab 14-15 (stabilitas laba)');
  } else add('earnings', 'Konsistensi laba (EPS tahunan)', null, 30, 'Butuh minimal 3 tahun EPS', 'The Intelligent Investor Bab 14-15');

  // 5. Arus kas operasi vs laba (kualitas laba)
  const cfo = flows.cashFlow.operatingCashFlow;
  const ni = flows.incomeStatement.netIncome;
  if (num(cfo) && num(ni)) {
    add('cashQuality', 'Arus kas operasi dibanding laba bersih', cfo < 0 ? 10 : ni > 0 && cfo < 0.5 * ni ? 5 : 0, 10, `CFO / laba = ${ni !== 0 ? (cfo / ni).toFixed(2) : '-'}`, 'Kualitas laba (pelengkap)');
  } else add('cashQuality', 'Arus kas operasi dibanding laba bersih', null, 10, 'Butuh arus kas operasi', 'Kualitas laba (pelengkap)');

  const scored = components.filter((c) => c.points != null);
  const maxScored = scored.reduce((s, c) => s + c.max, 0);
  const score = maxScored ? Math.round((scored.reduce((s, c) => s + c.points, 0) / maxScored) * 100) : null;
  return {
    score,
    level: score == null ? 'data kurang' : score >= 50 ? 'tinggi' : score >= 25 ? 'sedang' : 'rendah',
    coverage: `${scored.length} dari ${components.length} komponen terhitung`,
    altman,
    components,
    note: 'Skor aturan 0-100 (makin tinggi makin berisiko), dihitung dari komponen yang datanya tersedia. Bukan prediksi harga.',
  };
}
