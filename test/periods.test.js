import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDocument, mergeDocuments } from '../src/engine/normalize.js';
import { annualBasis } from '../src/engine/periods.js';

const P = (label, type, endDate, revenue, extra = {}) => ({ label, type, endDate, incomeStatement: { revenue, netIncome: revenue / 10 }, ...extra });

function periodsOf(list) {
  const { doc, errors } = normalizeDocument({ unit: 1, periods: list });
  assert.deepEqual(errors, []);
  return doc.periods;
}

test('FY dipakai apa adanya', () => {
  const ps = periodsOf([P('FY2024', 'FY', '2024-12-31', 1200)]);
  const b = annualBasis(ps, ps[0]);
  assert.equal(b.method, 'FY');
  assert.equal(b.flows.incomeStatement.revenue, 1200);
});

test('TTM = FY lalu + YTD sekarang - YTD tahun lalu', () => {
  const ps = periodsOf([P('FY2024', 'FY', '2024-12-31', 1200), P('H1 2024', 'H1', '2024-06-30', 500), P('H1 2025', 'H1', '2025-06-30', 700)]);
  const target = ps.find((p) => p.label === 'H1 2025');
  const b = annualBasis(ps, target);
  assert.equal(b.method, 'TTM');
  assert.equal(b.flows.incomeStatement.revenue, 1200 + 700 - 500);
  assert.equal(b.warnings.length, 0);
});

test('TTM gabungan empat kuartal berdiri sendiri', () => {
  const ps = periodsOf([
    P('Q4 2024', 'Q4', '2024-12-31', 330),
    P('Q1 2025', 'Q1', '2025-03-31', 300),
    P('Q2 2025', 'Q2', '2025-06-30', 310),
    P('Q3 2025', 'Q3', '2025-09-30', 320),
  ]);
  const b = annualBasis(ps, ps[ps.length - 1]);
  assert.equal(b.method, 'TTM_CHAIN');
  assert.equal(b.flows.incomeStatement.revenue, 1260);
});

test('tanpa data pembanding: disetahunkan x12/bulan dan diberi peringatan', () => {
  const ps = periodsOf([P('9M2025', '9M', '2025-09-30', 900)]);
  const b = annualBasis(ps, ps[0]);
  assert.equal(b.method, 'ANNUALIZED');
  assert.equal(b.flows.incomeStatement.revenue, 1200);
  assert.match(b.warnings[0], /DISETAHUNKAN/);
});

test('bulanan disetahunkan x12', () => {
  const ps = periodsOf([P('Okt 2025', 'M', '2025-10-31', 100)]);
  assert.equal(annualBasis(ps, ps[0]).flows.incomeStatement.revenue, 1200);
});

test('unit dikalikan untuk angka rupiah, tidak untuk lembar saham dan angka per saham', () => {
  const { doc } = normalizeDocument({
    unit: 1_000_000,
    periods: [{ type: 'FY', endDate: '2024-12-31', sharesOutstanding: 1000, dividendsPerShare: 50, incomeStatement: { revenue: 5, eps: 12 }, balanceSheet: { cash: 2 } }],
  });
  const p = doc.periods[0];
  assert.equal(p.incomeStatement.revenue, 5_000_000);
  assert.equal(p.balanceSheet.cash, 2_000_000);
  assert.equal(p.incomeStatement.eps, 12);
  assert.equal(p.sharesOutstanding, 1000);
  assert.equal(p.dividendsPerShare, 50);
});

test('angka berupa teks dibaca dengan format Indonesia dan diberi peringatan', () => {
  const cases = { '1,234': 1234, '1.234.567': 1234567, '(2.500)': -2500, '12,5': 12.5, '1,234,567.5': 1234567.5, '-750': -750 };
  for (const [txt, want] of Object.entries(cases)) {
    const { doc, warnings } = normalizeDocument({ periods: [{ type: 'FY', endDate: '2024-12-31', incomeStatement: { revenue: txt } }] });
    assert.equal(doc.periods[0].incomeStatement.revenue, want, txt);
    assert.ok(warnings.some((w) => /berupa teks/.test(w)));
  }
});

test('validasi: endDate dan months wajib', () => {
  const { errors } = normalizeDocument({ periods: [{ type: 'CUSTOM', endDate: '2024-12-31' }, { type: 'FY' }] });
  assert.equal(errors.length, 2);
});

test('gabung beberapa file: satuan berbeda per file, periode duplikat diganti versi terakhir', () => {
  const a = { unit: 1_000_000, company: { ticker: 'ZZZZ' }, periods: [P('FY2024', 'FY', '2024-12-31', 5)] };
  const b = { unit: 1, periods: [P('FY2024 revisi', 'FY', '2024-12-31', 6_000_000), P('H1 2025', 'H1', '2025-06-30', 3_000_000)] };
  const { doc, warnings } = mergeDocuments([
    { name: 'a.json', data: a },
    { name: 'b.json', data: b },
  ]);
  assert.equal(doc.periods.length, 2);
  assert.equal(doc.periods[0].incomeStatement.revenue, 6_000_000);
  assert.equal(doc.company.ticker, 'ZZZZ');
  assert.ok(warnings.some((w) => /lebih dari sekali/.test(w)));
});
