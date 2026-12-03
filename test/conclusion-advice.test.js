import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAnalysis, mergeDocuments, uploadAdvice, latestPublishedInterim, latestPublishedAnnual, autoPriceFor } from '../src/engine/index.js';
import { parseChart } from '../scripts/update-prices.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));

test('kesimpulan: emiten fiktif kuat dan murah', () => {
  const r = runAnalysis([{ name: 'x', data: load('../examples/contoh-tbk-fiktif.json') }]);
  assert.match(r.conclusion.headline, /keuangan kuat dan harga di bawah patokan Graham/);
  assert.equal(r.conclusion.verdicts.defensive, 'gagal');
  assert.ok(r.conclusion.paragraphs.valuation.includes('di bawah batas harga P/E'));
});

test('kesimpulan: tanpa harga menyebut harga belum tersedia', () => {
  const d = load('../examples/contoh-tbk-fiktif.json');
  delete d.market;
  const r = runAnalysis([{ name: 'x', data: d }]);
  assert.match(r.conclusion.paragraphs.valuation, /belum tersedia/);
  assert.ok(r.conclusion.missing.includes('Harga saham terkini'));
});

test('kesimpulan: data IDX nyata TLKM, keuangan belum memenuhi standar', () => {
  const r = runAnalysis([{ name: 'TLKM', data: load('../examples/idx/TLKM.json') }], { price: 3000 });
  assert.equal(r.conclusion.verdicts.strength, false);
  assert.match(r.conclusion.headline, /^TLKM: keuangan belum memenuhi standar Graham/);
});

test('kesimpulan: bank tidak dinilai dengan uji neraca industri', () => {
  const r = runAnalysis([{ name: 'BBCA', data: load('../examples/idx/BBCA.json') }]);
  assert.equal(r.conclusion.verdicts.strength, null);
  assert.match(r.conclusion.paragraphs.financial, /tidak berlaku/);
  assert.match(r.conclusion.paragraphs.risk, /belum bisa diandalkan/);
});

test('jadwal terbit laporan', () => {
  assert.deepEqual(latestPublishedInterim(new Date('2026-12-03')), { year: 2026, part: 'III', months: 9 });
  assert.deepEqual(latestPublishedInterim(new Date('2026-08-15')), { year: 2026, part: 'II', months: 6 });
  assert.deepEqual(latestPublishedInterim(new Date('2026-02-01')), { year: 2025, part: 'III', months: 9 });
  assert.equal(latestPublishedAnnual(new Date('2026-12-03')), 2025);
  assert.equal(latestPublishedAnnual(new Date('2026-02-01')), 2024);
});

test('rekomendasi unggah: satu file tahunan menutup dua tahun', () => {
  const { doc } = mergeDocuments([{ name: 'BBCA', data: load('../examples/idx/BBCA.json') }]);
  const a = uploadAdvice(doc, { today: new Date('2026-12-03') });
  assert.equal(a.items.find((i) => i.id === 'annual').status, 'ada');
  assert.equal(a.items.find((i) => i.id === 'interim').status, 'ada');
  assert.deepEqual(a.downloads.map((d) => d.file), [
    'FinancialStatement-2023-Tahunan-BBCA.xlsx',
    'FinancialStatement-2021-Tahunan-BBCA.xlsx',
    'FinancialStatement-2019-Tahunan-BBCA.xlsx',
    'FinancialStatement-2017-Tahunan-BBCA.xlsx',
  ]);
});

test('rekomendasi unggah: hanya laporan tahunan lama -> minta tahunan terbaru dan kuartal terbaru', () => {
  const { doc } = mergeDocuments([{ name: 'x', data: { company: { ticker: 'ZZZZ' }, periods: [{ type: 'FY', endDate: '2023-12-31', incomeStatement: { netIncomeParent: 10, eps: 1 } }] } }]);
  const a = uploadAdvice(doc, { today: new Date('2026-12-03') });
  const files = a.downloads.map((d) => d.file);
  assert.ok(files.includes('FinancialStatement-2025-Tahunan-ZZZZ.xlsx'));
  assert.ok(files.includes('FinancialStatement-2026-III-ZZZZ.xlsx'));
});

test('harga otomatis: format Yahoo chart -> latest.json -> autoPriceFor', () => {
  const q = parseChart({
    chart: {
      result: [
        {
          meta: { regularMarketPrice: 9875, chartPreviousClose: 9800, currency: 'IDR', regularMarketTime: 1764745200, gmtoffset: 25200 },
          timestamp: [1764572400, 1764658800, 1764745200],
          indicators: { quote: [{ close: [9700, 9800, 9875] }] },
        },
      ],
    },
  });
  assert.equal(q.price, 9875);
  assert.equal(q.history.length, 3);
  const p = autoPriceFor({ updatedAt: '2026-12-03T03:00:00Z', tickers: { BBCA: q } }, 'bbca.jk');
  assert.equal(p.price, 9875);
  assert.ok(Math.abs(p.change - (9875 / 9800 - 1)) < 1e-12);
  assert.equal(autoPriceFor({ tickers: {} }, 'TLKM'), null);
  assert.throws(() => parseChart({ chart: { result: null, error: { description: 'No data found' } } }), /No data/);
});
