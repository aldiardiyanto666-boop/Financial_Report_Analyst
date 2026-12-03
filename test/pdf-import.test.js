import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';
import { pdfToLines } from '../src/importers/pdf-text.js';
import { parseStatementPages, pdfFieldsToDocument, splitLine, findDates, parseAmount } from '../src/importers/pdf-statement.js';
import { runAnalysis } from '../src/engine/index.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

test('baris PDF: label, nomor catatan, angka dalam kurung, strip', () => {
  assert.deepEqual(splitLine('Beban keuangan  23  (150.000)  (140.000)  Finance costs', 'id'), { label: 'beban keuangan', values: [-150000, -140000] });
  assert.deepEqual(splitLine('Aset tetap - neto  9  5.900.000  -', 'id'), { label: 'aset tetap - neto', values: [5900000, 0] });
  assert.deepEqual(splitLine('Penjualan neto  2l,20  10.000.000  9.000.000', 'id').label, 'penjualan neto');
  assert.deepEqual(splitLine('Total current assets  5  3,200,000  2,830,000', 'en').values, [3200000, 2830000]);
  assert.deepEqual(splitLine('Basic earnings per share  25  85.00  70.00', 'en', { eps: true }).values, [85, 70]);
  assert.deepEqual(splitLine('Laba per saham dasar  25  85  70', 'id', { eps: true }).values, [85, 70]);
  assert.equal(parseAmount('(1.234,5)', 'id'), -1234.5);
  assert.deepEqual(findDates('31 Desember 2025 dan December 31, 2024'), ['2025-12-31', '2024-12-31']);
});

test('PDF contoh dua bahasa -> angka neraca, laba rugi, arus kas, satuan, tanggal', async () => {
  const pages = await pdfToLines(readFileSync(new URL('./fixtures/contoh-laporan-CNTH.pdf', import.meta.url)), { pdfjs });
  const parsed = parseStatementPages(pages, { fileName: 'contoh-laporan-CNTH.pdf' });
  const f = Object.fromEntries(parsed.fields.map((x) => [x.key, [x.cur, x.prior]]));
  assert.deepEqual(parsed.meta.unit, 1e6);
  assert.equal(parsed.meta.endDate, '2025-12-31');
  assert.equal(parsed.meta.months, 12);
  assert.equal(parsed.meta.ticker, 'CNTH');
  assert.equal(parsed.meta.name, 'PT CONTOH MAKMUR Tbk');
  // Ikhtisar 5 tahun di depan dilewati; yang dipakai laporan posisi keuangan.
  assert.deepEqual(f.totalAssets, [9500000, 8200000]);
  assert.deepEqual(f.totalCurrentAssets, [3200000, 2830000]);
  assert.deepEqual(f.receivables, [850000, 800000]); // piutang usaha + lain-lain
  assert.deepEqual(f.netFixedAssets, [5900000, 5100000]);
  assert.deepEqual(f.currentPortionLongTermDebt, [200000, 180000]); // label terlipat dua baris
  assert.deepEqual(f.retainedEarnings, [4000000, 3500000]);
  assert.deepEqual(f.totalEquity, [6200000, 5200000]);
  assert.deepEqual(f.revenue, [10000000, 9000000]);
  assert.deepEqual(f.costOfRevenue, [7000000, 6400000]);
  assert.deepEqual(f.interestExpense, [150000, 140000]);
  assert.deepEqual(f.incomeTax, [300000, 250000]);
  assert.deepEqual(f.netIncomeParent, [850000, 700000]);
  assert.deepEqual(f.eps, [85, 70]);
  assert.deepEqual(f.operatingCashFlow, [1400000, 1100000]);
  assert.deepEqual(f.capitalExpenditure, [1100000, 900000]);
  assert.deepEqual(f.dividendsPaid, [350000, 300000]); // dari arus kas, bukan laporan perubahan ekuitas

  const doc = pdfFieldsToDocument(parsed, { fileName: 'contoh.pdf' });
  assert.equal(doc.periods.length, 2);
  assert.equal(doc.periods[0].sharesOutstanding, 10000000000); // 850.000 juta / 85
  const r = runAnalysis([{ name: 'pdf', data: doc }], { price: 1000 });
  const cr = r.metrics.find((m) => m.id === 'currentRatio');
  assert.equal(cr.value, 2);
  assert.equal(r.assumptions.growthEstimate.years, 2);
});

test('PDF tanpa teks (scan) memberi pesan jelas', () => {
  assert.throws(() => parseStatementPages([[''], ['']]), /scan/);
});
