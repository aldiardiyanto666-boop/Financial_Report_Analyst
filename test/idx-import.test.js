import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { idxSheetsToDocument, mergeDocuments } from '../src/importers/idx-financial-statement.js';
import { runAnalysis } from '../src/engine/index.js';

// Workbook tiruan dengan struktur sheet IDX (label Inggris di kolom terakhir).
const info = (rows) => [['[1000000] General information'], [null, 'CurrentYearInstant'],
  ...Object.entries(rows).map(([k, v]) => ['x', v, k])];
const stmt = (kind, rows) => [['[x] statement'], [null, kind === 'bs' ? 'CurrentYearInstant' : 'CurrentYearDuration',
  kind === 'bs' ? 'PriorEndYearInstant' : 'PriorYearDuration'], ...rows.map(([l, a, b]) => ['id', a, b, l])];

function workbook(period) {
  const nine = period === '9M';
  return {
    1000000: info({
      'Entity name': 'PT Contoh Tbk',
      'Entity code': 'ZZZZ',
      Sector: 'D. Consumer Non-Cyclicals',
      Subsector: 'D1. Food & Beverage',
      'Current period start date': nine ? '2026-01-01' : '2025-01-01',
      'Current period end date': nine ? '2026-09-30' : '2025-12-31',
      'Prior year end date': '2025-12-31'.replace('2025', nine ? '2025' : '2024'),
      'Prior period end date': nine ? '2025-09-30' : '2024-12-31',
      'Level of rounding used in financial statements': 'Miliaran / In Billion',
      'Type of report on financial statements': nine ? 'Tidak Diaudit / Unaudit' : 'Diaudit / Audited',
    }),
    1210000: stmt('bs', [
      ['Cash and cash equivalents', 100, 90],
      ['Trade receivables third parties', 50, 40],
      ['Other receivables third parties', 5, 4],
      ['Current inventories', 70, 60],
      ['Total current assets', 240, 210],
      ['Property, plant, and equipment', 300, 280],
      ['Goodwill', 10, 10],
      ['Total assets', 600, 550],
      ['Short term bank loans', 20, 25],
      ['Current maturities of bank loans', 15, 10],
      ['Current maturities of finance lease liabilities', 3, 2],
      ['Total current liabilities', 120, 110],
      ['Long-term bank loans', 60, 70],
      ['Long-term finance lease liabilities', 7, 8],
      ['Long-term post-employment benefit obligations', 9, 9],
      ['Total liabilities', 200, 210],
      ['Unappropriated retained earnings', 300, 250],
      ['Total equity attributable to equity owners of parent entity', 380, 320],
      ['Non-controlling interests', 20, 20],
      ['Total equity', 400, 340],
    ]),
    1220000: stmt('bs', []),
    1311000: stmt('is', [
      ['Sales and revenue', 1000, 900],
      ['Cost of sales and revenue', 600, 560],
      ['Selling expenses', 100, 90],
      ['General and administrative expenses', 80, 70],
      ['Finance income', 5, 4],
      ['Interest and finance costs', 12, 14],
      ['Total profit (loss) before tax', 213, 170],
      ['Tax benefit (expenses)', -47, -37],
      ['Total profit (loss)', 166, 133],
      ['Profit (loss) attributable to parent entity', 160, 128],
      ['Basic earnings (loss) per share from continuing operations', 1.6e-7, 1.28e-7],
    ]),
    1510000: stmt('cf', [
      ['Total net cash flows received from (used in) operating activities', 190, 150],
      ['Payments for acquisition of property, plant and equipment', 40, 35],
      ['Dividends paid from financing activities', 70, 60],
    ]),
    1410000: [[null], [null], [null, 'Common stocks', 'Equity attributable to parent entity', 'Non-controlling interests', 'Equity', null],
      ['x', 0, 50, 20, 70, 'Distributions of cash dividends']],
    '1410000PY': [[null], [null], [null, 'Common stocks', 'Equity attributable to parent entity', 'Non-controlling interests', 'Equity', null],
      ['x', 0, 45, 15, 60, 'Distributions of cash dividends']],
  };
}

test('laporan tahunan IDX: dua periode FY dengan neraca, satuan miliar', () => {
  const { doc } = idxSheetsToDocument(workbook('FY'));
  assert.equal(doc.unit, 1e9);
  assert.equal(doc.company.ticker, 'ZZZZ');
  assert.equal(doc.company.sector, 'industrial');
  assert.deepEqual(doc.periods.map((p) => p.label), ['FY2025', 'FY2024']);
  const [cur, prior] = doc.periods;
  assert.equal(cur.audited, true);
  assert.equal(cur.incomeStatement.operatingExpenses, 180);
  assert.equal(cur.incomeStatement.operatingIncome, 220);
  assert.equal(cur.incomeStatement.incomeTax, 47);
  assert.equal(cur.incomeStatement.eps, 160); // EPS yang ikut "dibulatkan" ke miliar dipulihkan
  assert.equal(cur.sharesOutstanding, 1e9);
  assert.equal(cur.balanceSheet.receivables, 55);
  assert.equal(cur.balanceSheet.shortTermDebt, 20);
  assert.equal(cur.balanceSheet.currentPortionLongTermDebt, 15);
  assert.equal(cur.balanceSheet.longTermDebt, 60); // tanpa sewa dan imbalan kerja
  assert.equal(cur.balanceSheet.leaseLiabilities, 10);
  assert.equal(cur.cashFlow.dividendsPaid, 50); // dari perubahan ekuitas, bukan arus kas (70)
  assert.equal(prior.balanceSheet.totalAssets, 550);
  assert.equal(prior.cashFlow.dividendsPaid, 45);
});

test('laporan kuartal III: 9M berjalan dengan neraca, 9M tahun lalu tanpa neraca', () => {
  const { doc } = idxSheetsToDocument(workbook('9M'));
  assert.deepEqual(doc.periods.map((p) => [p.label, p.months, !!p.balanceSheet]), [['9M2026', 9, true], ['9M2025', 9, false]]);
  assert.equal(doc.periods[0].audited, false);
});

test('gabungan FY + 9M menghasilkan basis TTM di mesin', () => {
  const merged = mergeDocuments([idxSheetsToDocument(workbook('FY')).doc, idxSheetsToDocument(workbook('9M')).doc]);
  assert.deepEqual(merged.periods.map((p) => p.label), ['FY2024', '9M2025', 'FY2025', '9M2026']);
  const r = runAnalysis([{ name: 'zzzz', data: merged }]);
  assert.equal(r.basis.method, 'TTM');
});

test('contoh data nyata IDX (examples/idx) bisa dianalisis tanpa error', () => {
  const dir = new URL('../examples/idx/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 4);
  for (const f of files) {
    const data = JSON.parse(readFileSync(new URL(f, dir)));
    const r = runAnalysis([{ name: f, data }]);
    assert.equal(r.basis.method, 'TTM', f);
    assert.ok(r.metrics.find((x) => x.id === 'eps').value > 0, f);
  }
});
