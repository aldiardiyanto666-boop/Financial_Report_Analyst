// Uji ketepatan pembaca PDF dengan 4 PDF fiktif bertata letak berbeda (dibuat oleh test/fixtures/make-pdf-uji.py),
// lalu uji ujung-ke-ujung: PDF A -> dokumen -> rumus Graham, dibandingkan dengan hitungan tangan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';
import { pdfToLines } from '../src/importers/pdf-text.js';
import { parseStatementPages, pdfFieldsToDocument } from '../src/importers/pdf-statement.js';
import { runAnalysis } from '../src/engine/index.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const read = async (file) => parseStatementPages(await pdfToLines(readFileSync(new URL(`./fixtures/${file}`, import.meta.url)), { pdfjs }), { fileName: file });

const TRUTH = {
  'uji-A-USNT-tahunan-2025.pdf': { meta: { unit: 1e6, endDate: '2025-12-31', months: 12, ticker: 'USNT', name: 'PT UJI SENTOSA Tbk', sector: 'industrial' }, f: {
    cash: [400000, 350000], shortTermInvestments: [100000, 80000], receivables: [300000, 280000], inventory: [500000, 470000], totalCurrentAssets: [1300000, 1180000], netFixedAssets: [1600000, 1500000], intangibleAssets: [100000, 100000], totalAssets: [3000000, 2780000], shortTermDebt: [150000, 160000], currentPortionLongTermDebt: [50000, 40000], totalCurrentLiabilities: [500000, 480000], longTermDebt: [400000, 450000], totalLiabilities: [1000000, 1000000], retainedEarnings: [1200000, 1040000], equityParent: [1900000, 1700000], minorityInterest: [100000, 80000], totalEquity: [2000000, 1780000],
    revenue: [4000000, 3700000], costOfRevenue: [2800000, 2620000], operatingIncome: [600000, 520000], interestExpense: [50000, 48000], interestIncome: [10000, 48000], pretaxIncome: [560000, 520000], incomeTax: [123200, 114400], netIncome: [436800, 405600], netIncomeParent: [400000, 370000], eps: [400, 370],
    operatingCashFlow: [520000, 470000], capitalExpenditure: [150000, 140000], dividendsPaid: [160000, 150000] } },
  'uji-B-BMCE-interim-9M2026.pdf': { meta: { unit: 1e3, endDate: '2026-09-30', months: 9, ticker: 'BMCE', name: 'PT BUMI CONTOH ENERGI Tbk', sector: 'industrial', locale: 'en' }, f: {
    cash: [812450, 640300], receivables: [1295500, 1138200], inventory: [980700, 1020400], totalCurrentAssets: [3148650, 2850900], netFixedAssets: [5420000, 5300000], totalAssets: [8778650, 8380900], shortTermDebt: [600000, 750000], currentPortionLongTermDebt: [300000, 300000], totalCurrentLiabilities: [1640000, 1745000], longTermDebt: [2100000, 2250000], totalLiabilities: [3890000, 4165000], retainedEarnings: [3638650, 3015900], equityParent: [4638650, 4015900], minorityInterest: [250000, 200000], totalEquity: [4888650, 4215900],
    revenue: [6300000, 5800000], costOfRevenue: [4410000, 4118000], operatingIncome: [1110000, 952000], interestExpense: [198000, 215000], interestIncome: [18000, 15000], pretaxIncome: [930000, 752000], incomeTax: [204600, 165440], netIncome: [725400, 586560], netIncomeParent: [672750, 545000], eps: [67.28, 54.5],
    operatingCashFlow: [1050000, 880000], capitalExpenditure: [420000, 390000], dividendsPaid: [50000, 45000] } },
  'uji-C-TKSR-tahunan-2025.pdf': { meta: { unit: 1, endDate: '2025-12-31', months: 12, ticker: 'TKSR', name: 'PT TEKSTIL SARI RAYA Tbk', sector: 'industrial' }, f: {
    cash: [25.4e9, 19.8e9], receivables: [48e9, 45e9], inventory: [96.5e9, 88e9], totalCurrentAssets: [173e9, 155.7e9], netFixedAssets: [210e9, 205e9], totalAssets: [383e9, 360.7e9], shortTermDebt: [95e9, 80e9], currentPortionLongTermDebt: [12e9, 12e9], totalCurrentLiabilities: [148e9, 131e9], longTermDebt: [60e9, 72e9], totalLiabilities: [208e9, 203e9], retainedEarnings: [75e9, 57.7e9], totalEquity: [175e9, 157.7e9],
    revenue: [412e9, 390e9], costOfRevenue: [350e9, 333e9], operatingIncome: [38e9, 34e9], interestExpense: [14.8e9, 14.3e9], pretaxIncome: [23.2e9, 19.7e9], incomeTax: [5.104e9, 4.334e9], netIncome: [18.096e9, 15.366e9], eps: [18.1, 15.37],
    operatingCashFlow: [21.5e9, 17.2e9], capitalExpenditure: [15e9, 16e9], dividendsPaid: [0.796e9, 1.166e9] } },
};

for (const [file, t] of Object.entries(TRUTH)) {
  test(`PDF ${file}: semua pos dan metadata terbaca tepat`, async () => {
    const p = await read(file);
    const got = Object.fromEntries(p.fields.map((x) => [x.key, [x.cur, x.prior]]));
    for (const [k, v] of Object.entries(t.f)) assert.deepEqual(got[k], v, `${k} (baris: ${p.fields.find((x) => x.key === k)?.line})`);
    for (const [k, v] of Object.entries(t.meta)) assert.equal(p.meta[k], v, `meta.${k}`);
    assert.deepEqual(p.warnings, []);
  });
}

test('PDF hasil scan: pesan jelas, bukan angka keliru', async () => {
  await assert.rejects(read('uji-D-scan-tanpa-teks.pdf'), /tidak berisi teks/);
});

test('PDF A -> analisis: rumus Graham sama dengan hitungan tangan', async () => {
  const file = 'uji-A-USNT-tahunan-2025.pdf';
  const data = pdfFieldsToDocument(await read(file), { fileName: file });
  data.market = { price: 4000 };
  data.assumptions = { growthRatePct: 5, bondYieldPct: 7 };
  const r = runAnalysis([{ name: file, data }]);
  const m = Object.fromEntries(r.metrics.map((x) => [x.id, x.value]));
  const near = (a, e, k) => assert.ok(Math.abs(a - e) <= Math.abs(e) * 1e-9, `${k}: harap ${e}, dapat ${a}`);
  const U = 1e6;
  const expected = {
    workingCapital: 800000 * U, currentRatio: 2.6, quickRatio: 1.6, debt: 600000 * U, capDebt: 0.24, capCommon: 0.76,
    bvps: 1900, tbvps: 1800, ncav: 200000 * U, ncavps: 200, eps: 400, dps: 160, marginOfProfit: 0.15, roic: 610 / 2500,
    tfce: 9, tfcePre: 12.2, retention: 0.6, invTurnSales: 8, invTurnCost: 5.6, receivableDays: 300000 / (4000000 / 365),
    roe: 400 / 1800, pe: 10, pb: 4000 / 1900, ey: 0.1, dy: 0.04,
  };
  for (const [k, e] of Object.entries(expected)) near(m[k], e, k);
  near(r.valuation.growthValue.value, 400 * (8.5 + 2 * 5), 'V');
  near(r.valuation.grahamNumber.value, Math.sqrt(22.5 * 400 * 1900), 'batas P/E x P/B');
  near(r.valuation.earningsYieldSpread.value, 0.03, 'selisih earnings yield');
  // Saldo laba dirinci (telah + belum ditentukan) harus dijumlah: Altman Z memakai saldo laba / total aset.
  const z = 1.2 * 800 / 3000 + 1.4 * 1200 / 3000 + 3.3 * 610 / 3000 + 0.6 * 4000e9 / 1000000e6 + 4000 / 3000;
  near(r.risk.altman.z, z, 'Altman Z');
  assert.equal(r.conclusion.fairValue.status, 'diskon');
});

test('perusahaan rugi: status harga wajar "belum disarankan", bukan kosong', () => {
  const data = { schemaVersion: '1.0', unit: 1, company: { name: 'Rugi', sector: 'industrial' }, market: { price: 100 },
    periods: [{ label: 'FY2025', type: 'FY', months: 12, endDate: '2025-12-31', sharesOutstanding: 1000,
      balanceSheet: { totalCurrentAssets: 500, totalCurrentLiabilities: 200, equityParent: 1000 }, incomeStatement: { netIncomeParent: -50 }, cashFlow: {} }] };
  assert.equal(runAnalysis([{ name: 'x', data }]).conclusion.fairValue.status, 'jebakan');
});

test('"keuangan kuat" butuh minimal 3 uji kekuatan yang bisa dinilai', () => {
  const data = { schemaVersion: '1.0', unit: 1, company: { name: 'Minim', sector: 'industrial' },
    periods: [{ label: 'FY2025', type: 'FY', months: 12, endDate: '2025-12-31',
      balanceSheet: { totalCurrentAssets: 100, totalCurrentLiabilities: 0, equityParent: 100 }, incomeStatement: { netIncomeParent: 10, interestExpense: 0 }, cashFlow: {} }] };
  const c = runAnalysis([{ name: 'x', data }]).conclusion;
  assert.equal(c.verdicts.strength, null);
  assert.doesNotMatch(c.headline, /keuangan kuat/);
});

test('perusahaan tanpa utang berbunga: uji utang dinilai, bukan "data kurang"', () => {
  const data = { schemaVersion: '1.0', unit: 1, company: { name: 'Bebas utang', sector: 'industrial', currency: 'IDR' }, market: { price: 100 },
    periods: [{ label: 'FY2025', type: 'FY', months: 12, endDate: '2025-12-31', sharesOutstanding: 1000,
      balanceSheet: { cash: 300, receivables: 200, inventory: 100, totalCurrentAssets: 600, totalCurrentLiabilities: 200, totalLiabilities: 250, equityParent: 1000 },
      incomeStatement: { revenue: 20e12, netIncomeParent: 100 }, cashFlow: {} }] };
  const r = runAnalysis([{ name: 'x', data }]);
  const st = (g, id) => r.checks[g].find((c) => c.id === id).status;
  for (const [g, id] of [['graham1937', 'bank'], ['graham1937', 'ncaCover'], ['graham1937', 'capDebt'], ['defensive', 'ltDebt'], ['enterprising', 'debt110']]) assert.equal(st(g, id), 'lulus', `${g}.${id}`);
  // Ukuran memadai memakai patokan otomatis Rp 15 triliun
  assert.equal(st('defensive', 'size'), 'lulus');
});

test('bank: uji neraca industri "tidak berlaku", bukan "data kurang"', () => {
  const data = { schemaVersion: '1.0', unit: 1, company: { name: 'Bank Uji', sector: 'financial' },
    periods: [{ label: 'FY2025', type: 'FY', months: 12, endDate: '2025-12-31', sharesOutstanding: 1000,
      balanceSheet: { totalAssets: 1000, totalLiabilities: 850, equityParent: 150 }, incomeStatement: { netIncomeParent: 20 }, cashFlow: {} }] };
  const r = runAnalysis([{ name: 'x', data }]);
  for (const id of ['cr2', 'quick1', 'capDebt']) assert.equal(r.checks.graham1937.find((c) => c.id === id).status, 'tidak berlaku');
});
