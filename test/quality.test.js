import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAnalysis, piotroski, earningsQuality, returnOnEquity, returnOnInvestedCapital, investedCapital, effectiveTaxRate, DEFAULT_TAX_RATE } from '../src/engine/index.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// Tahun buku sintetis: endYm = tahun*12 + 11 (Desember)
function fy(year, { is = {}, bs = {}, cf = {}, shares = 1000 } = {}) {
  return { label: `FY${year}`, endDate: `${year}-12-31`, months: 12, endYm: year * 12 + 11, startYm: (year - 1) * 12 + 11, incomeStatement: is, balanceSheet: bs, cashFlow: cf, sharesOutstanding: shares };
}

test('ROE memakai rata-rata ekuitas awal dan akhir', () => {
  close(returnOnEquity(150, 1100, 900), 0.15);
  close(returnOnEquity(150, 1000, undefined), 0.15);
  assert.equal(returnOnEquity(150, -10, undefined), null);
});

test('ROIC: NOPAT / (utang + ekuitas - kas), pajak efektif atau 22%', () => {
  close(effectiveTaxRate(25, 100), 0.25);
  assert.equal(effectiveTaxRate(undefined, 100), DEFAULT_TAX_RATE);
  assert.equal(effectiveTaxRate(10, -50), DEFAULT_TAX_RATE);
  assert.equal(investedCapital({ totalEquity: 800, cash: 100 }, 300), 1000);
  close(returnOnInvestedCapital(200 * 0.78, 1000, 1000), 0.156);
});

test('Piotroski: 9 dari 9 bila semua membaik', () => {
  const periods = [
    fy(2023, { bs: { totalAssets: 1000 } }),
    fy(2024, { is: { revenue: 1000, costOfRevenue: 700, netIncome: 50 }, cf: { operatingCashFlow: 80 }, bs: { totalAssets: 1000, longTermDebt: 300, totalCurrentAssets: 400, totalCurrentLiabilities: 300 } }),
    fy(2025, { is: { revenue: 1300, costOfRevenue: 850, netIncome: 90 }, cf: { operatingCashFlow: 120 }, bs: { totalAssets: 1050, longTermDebt: 250, totalCurrentAssets: 500, totalCurrentLiabilities: 300 } }),
  ];
  const f = piotroski(periods);
  assert.equal(f.score, 9);
  assert.equal(f.available, 9);
  assert.equal(f.level, 'baik');
  assert.equal(f.beginAssets, true);
  assert.deepEqual(f.years, [2024, 2025]);
});

test('Piotroski: memburuk di semua sisi -> skor rendah; saham baru terdeteksi', () => {
  const periods = [
    fy(2024, { is: { revenue: 1000, costOfRevenue: 700, netIncome: 50 }, cf: { operatingCashFlow: 80 }, bs: { totalAssets: 1000, longTermDebt: 200, totalCurrentAssets: 500, totalCurrentLiabilities: 250 } }),
    fy(2025, { is: { revenue: 900, costOfRevenue: 700, netIncome: -20 }, cf: { operatingCashFlow: -30 }, bs: { totalAssets: 1100, longTermDebt: 400, totalCurrentAssets: 400, totalCurrentLiabilities: 300 } }, ),
  ];
  periods[1].sharesOutstanding = 1200;
  const f = piotroski(periods);
  assert.equal(f.score, 0);
  assert.equal(f.level, 'lemah');
  assert.equal(f.beginAssets, false);
  assert.equal(f.tests.find((t) => t.id === 'shares').pass, false);
});

test('Piotroski: tanpa 2 tahun buku berurutan -> data kurang', () => {
  const f = piotroski([fy(2021, { bs: { totalAssets: 1 } }), fy(2025, { bs: { totalAssets: 1 } })]);
  assert.equal(f.score, null);
  assert.equal(f.level, 'data kurang');
});

test('Kualitas laba: arus kas di bawah laba -> lemah; rugi tapi arus kas positif -> cukup', () => {
  const p = fy(2025, { bs: { totalAssets: 1000 } });
  const weak = earningsQuality([p], { latest: p, flows: { incomeStatement: { netIncome: 100 }, cashFlow: { operatingCashFlow: 50 } } });
  assert.equal(weak.level, 'lemah');
  close(weak.ratio, 0.5);
  close(weak.accruals, 0.05);
  const loss = earningsQuality([p], { latest: p, flows: { incomeStatement: { netIncome: -10 }, cashFlow: { operatingCashFlow: 40 } } });
  assert.equal(loss.level, 'cukup');
  assert.equal(loss.ratio, null);
});

test('TLKM: rasio kualitas masuk laporan, kesimpulan, dan Semua angka', () => {
  const tlkm = JSON.parse(readFileSync(new URL('../examples/idx/TLKM.json', import.meta.url)));
  const r = runAnalysis([{ name: 'TLKM', data: tlkm }], { price: 3000 });
  assert.ok(r.quality.roe.value > 0.1 && r.quality.roe.value < 0.2);
  assert.ok(r.quality.roic.value > 0.05);
  assert.equal(r.quality.earnings.level, 'baik');
  assert.equal(r.quality.piotroski.available, 9);
  assert.match(r.conclusion.paragraphs.quality, /ROE .*ROIC .*Piotroski F-score \d dari 9/);
  for (const id of ['roe', 'roicNopat', 'cfoToNi', 'accruals', 'fscore']) assert.ok(r.metrics.some((m) => m.id === id), id);
});

test('Sektor keuangan: ROIC tidak dihitung, ROE tetap', () => {
  const tlkm = JSON.parse(readFileSync(new URL('../examples/idx/TLKM.json', import.meta.url)));
  const r = runAnalysis([{ name: 'TLKM', data: { ...tlkm, company: { ...tlkm.company, sector: 'financial' } } }], { price: 3000 });
  assert.equal(r.quality.roic.value, null);
  assert.ok(r.quality.roe.value > 0);
  assert.equal(r.quality.piotroski.tests.find((t) => t.id === 'cr').pass, null);
});
