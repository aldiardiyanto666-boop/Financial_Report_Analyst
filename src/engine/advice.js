// Rekomendasi file yang perlu diunggah, berdasarkan data yang sudah ada.
// File Excel IDX: FinancialStatement-<tahun>-<Tahunan|I|II|III>-<KODE>.xlsx.
// Satu file Tahunan berisi DUA tahun (berjalan + pembanding), jadi untuk 10 tahun cukup 5 file berselang satu tahun.

import { annualSeries } from './analyze.js';

const NEEDS = [
  { years: 5, label: 'Kriteria enterprising: tidak rugi 5 tahun, laba vs 4 tahun lalu', source: 'The Intelligent Investor Bab 15' },
  { years: 7, label: 'Keamanan utang: coverage rata-rata 7 tahun', source: 'The Intelligent Investor Bab 11' },
  { years: 10, label: 'Kriteria defensive: laba positif dan pertumbuhan EPS 10 tahun', source: 'The Intelligent Investor Bab 14; Graham & Meredith 1937 hlm. 70' },
];

const QUARTER_NAME = { 3: 'I', 6: 'II', 9: 'III' };
export const fileName = (year, part, ticker) => `FinancialStatement-${year}-${part}-${ticker || 'KODE'}.xlsx`;

/** Laporan interim terbaru yang semestinya sudah terbit pada tanggal `today` (batas lapor: Q1 akhir April, Q2 akhir Juli, Q3 akhir Oktober). */
export function latestPublishedInterim(today) {
  const y = today.getFullYear();
  const m = today.getMonth() + 1;
  if (m >= 11) return { year: y, part: 'III', months: 9 };
  if (m >= 8) return { year: y, part: 'II', months: 6 };
  if (m >= 5) return { year: y, part: 'I', months: 3 };
  return { year: y - 1, part: 'III', months: 9 };
}

/** Laporan tahunan terbaru yang semestinya sudah terbit (batas akhir Maret). */
export const latestPublishedAnnual = (today) => (today.getMonth() + 1 >= 4 ? today.getFullYear() - 1 : today.getFullYear() - 2);

/**
 * @param {object} doc dokumen ternormalisasi (mergeDocuments(...).doc)
 * @param {{today?: Date}} [opts]
 */
export function uploadAdvice(doc, opts = {}) {
  const today = opts.today || new Date();
  const ticker = doc.company?.ticker || null;
  const items = [];
  const downloads = new Map();
  const want = (year, part, reason) => {
    const f = fileName(year, part, ticker);
    if (!downloads.has(f)) downloads.set(f, { file: f, year, part, reasons: [] });
    downloads.get(f).reasons.push(reason);
  };

  const fys = doc.periods.filter((p) => p.months === 12);
  const fyYears = [...new Set(fys.map((p) => Number(p.endDate.slice(0, 4))))].sort((a, b) => a - b);
  const latestFY = fyYears[fyYears.length - 1] ?? null;
  const expectedFY = latestPublishedAnnual(today);
  const latest = [...doc.periods].sort((a, b) => b.endYm - a.endYm)[0];

  // 1. Laporan tahunan terbaru
  if (latestFY != null && latestFY >= expectedFY) {
    items.push({ id: 'annual', label: `Laporan tahunan terbaru (FY${latestFY})`, status: 'ada' });
  } else {
    items.push({
      id: 'annual',
      label: `Laporan tahunan terbaru (FY${expectedFY})`,
      status: 'kurang',
      detail: latestFY ? `Data tahunan terakhir FY${latestFY}.` : 'Belum ada laporan tahunan.',
    });
    want(expectedFY, 'Tahunan', `laporan tahunan terbaru FY${expectedFY}`);
  }

  // 2. Interim terbaru (TTM)
  const interim = latestPublishedInterim(today);
  const interimEndYm = interim.year * 12 + (interim.months - 1);
  const haveInterim = latest && latest.months < 12 && latest.endYm >= interimEndYm;
  const fyNewest = latestFY != null && latestFY * 12 + 11 >= interimEndYm;
  if (fyNewest) {
    items.push({ id: 'interim', label: 'Laporan kuartal terbaru', status: 'ada', detail: 'Laporan tahunan sudah yang terbaru; tidak perlu kuartal.' });
  } else if (haveInterim) {
    items.push({ id: 'interim', label: `Laporan kuartal terbaru (${latest.label})`, status: 'ada' });
  } else {
    items.push({
      id: 'interim',
      label: `Laporan kuartal terbaru (kuartal ${interim.part} ${interim.year})`,
      status: 'disarankan',
      detail: 'Supaya laba dihitung 12 bulan terakhir (TTM) dan neraca paling baru. File IDX sudah memuat kolom pembanding tahun lalu.',
    });
    want(interim.year, interim.part, `kuartal terbaru (${interim.part} ${interim.year}) untuk TTM`);
  }

  // 3. Riwayat tahunan
  const series = annualSeries(doc).filter((s) => typeof s.eps === 'number');
  const have = new Set(series.map((s) => s.year));
  const endYear = Math.max(latestFY ?? expectedFY, expectedFY);
  for (const need of NEEDS) {
    const years = Array.from({ length: need.years }, (_, i) => endYear - i);
    const missing = years.filter((y) => !have.has(y));
    items.push({
      id: `history${need.years}`,
      label: `${need.years} tahun laporan tahunan (${endYear - need.years + 1}-${endYear})`,
      status: missing.length ? (need.years === 5 ? 'kurang' : 'disarankan') : 'ada',
      detail: missing.length ? `${need.label}. Kurang: ${missing.sort((a, b) => a - b).join(', ')}.` : need.label,
      source: need.source,
    });
    // Satu file Tahunan tahun Y memuat Y dan Y-1: pilih dari tahun kurang yang terbaru.
    const pending = new Set(missing);
    for (const y of [...missing].sort((a, b) => b - a)) {
      if (!pending.has(y)) continue;
      want(y, 'Tahunan', `riwayat ${need.years} tahun`);
      pending.delete(y);
      pending.delete(y - 1);
    }
  }

  items.push({
    id: 'dividends20',
    label: 'Catatan dividen 20 tahun',
    status: doc.company?.consecutiveDividendYears != null ? 'ada' : 'disarankan',
    detail:
      doc.company?.consecutiveDividendYears != null
        ? `${doc.company.consecutiveDividendYears} tahun berturut-turut (otomatis dari riwayat dividen di internet, atau isian Anda).`
        : 'Diambil otomatis dari riwayat dividen (Yahoo Finance) setelah data pasar tersedia; bisa juga diisi di pengaturan lanjutan.',
  });

  return {
    ticker,
    yearsAvailable: [...have].sort((a, b) => a - b),
    yearRange: [endYear - 9, endYear],
    items,
    downloads: [...downloads.values()].sort((a, b) => b.year - a.year || (a.part === 'Tahunan' ? 1 : -1)),
    idxUrl: 'https://www.idx.co.id/id/perusahaan-tercatat/laporan-keuangan-dan-tahunan',
  };
}
