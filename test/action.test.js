import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAnalysis } from '../src/engine/index.js';

// Perusahaan fiktif: keuangan kuat, laba naik 10 tahun, EPS 400, nilai buku 1.900 -> harga wajar √(22,5×400×1900) ≈ 4.135, beli aman ≈ 2.757.
const base = (over = {}) => ({
  schemaVersion: '1.0', unit: 1e6,
  company: { name: 'PT Uji', ticker: 'USNT', sector: 'industrial', currency: 'IDR' },
  market: { price: 4000 },
  assumptions: { growthRatePct: 5 },
  periods: [{ label: 'FY2025', type: 'FY', months: 12, endDate: '2025-12-31', sharesOutstanding: 1e9,
    balanceSheet: { cash: 400000, receivables: 300000, inventory: 500000, totalCurrentAssets: 1300000, totalAssets: 3000000, shortTermDebt: 150000, currentPortionLongTermDebt: 50000, totalCurrentLiabilities: 500000, longTermDebt: 400000, totalLiabilities: 1000000, retainedEarnings: 1200000, equityParent: 1900000, minorityInterest: 100000, totalEquity: 2000000 },
    incomeStatement: { revenue: 4000000, operatingIncome: 600000, interestExpense: 50000, pretaxIncome: 560000, netIncome: 436800, netIncomeParent: 400000 },
    cashFlow: { operatingCashFlow: 520000, dividendsPaid: 160000 } }],
  historicalSummary: [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024].map((year, i) => ({ year, eps: 200 + 20 * i })),
  ...over,
});
const act = (d) => runAnalysis([{ name: 'x', data: d }]).conclusion.action;

test('kuat tetapi belum murah -> Pantau, dengan harga target dan persen turun', () => {
  const a = act(base());
  assert.equal(a.action, 'pantau');
  assert.ok(Math.abs(a.target - Math.sqrt(22.5 * 400 * 1900) * 2 / 3) < 1e-6);
  assert.ok(Math.abs(a.dropNeeded - (1 - a.target / 4000)) < 1e-9);
  assert.deepEqual(a.conditions.map((c) => c.pass), [true, true, false]);
  assert.equal(a.confidence.level, 'tinggi');
});

test('kuat dan di bawah harga beli aman -> Beli', () => {
  assert.equal(act(base({ market: { price: 2500 } })).action, 'beli');
});

test('keuangan lemah -> Tinggalkan, murah atau mahal', () => {
  const weak = (price) => {
    const d = base({ market: { price } });
    d.periods[0].balanceSheet = { ...d.periods[0].balanceSheet, totalCurrentLiabilities: 900000, shortTermDebt: 700000 };
    return act(d);
  };
  assert.equal(weak(6000).action, 'tinggalkan');
  assert.equal(weak(1000).action, 'tinggalkan');
});

test('rugi -> Tinggalkan', () => {
  const d = base();
  d.periods[0].incomeStatement = { ...d.periods[0].incomeStatement, netIncomeParent: -60000, netIncome: -50000 };
  assert.equal(act(d).action, 'tinggalkan');
});

test('harga belum ada -> Pantau, keyakinan turun', () => {
  const d = base();
  delete d.market;
  const a = act(d);
  assert.equal(a.action, 'pantau');
  assert.notEqual(a.confidence.level, 'tinggi');
  assert.equal(a.conditions[2].pass, null);
});
