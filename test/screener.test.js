import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runScreen, screenMetrics, PRESETS, sectorsIn, sectorLabel } from '../src/engine/screener.js';
import { parseYahooQuotes, parseTimeseries, parseProfile } from '../scripts/update-prices.js';

const data = JSON.parse(readFileSync(new URL('./fixtures/fundamentals-sample.json', import.meta.url)));
const prices = { ASII: { price: 5575 }, BBCA: { price: 5950 }, MURA: { price: 400 }, RUGI: { price: 50 } };
const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('metrik screener dari harga terkini', () => {
  const m = screenMetrics(data.tickers.MURA, 400);
  close(m.pe, 8);
  close(m.pb, 400 / 900);
  close(m.currentRatio, 1600 / 300);
  close(m.ncavps, 1200);
  close(m.grahamNumber, Math.sqrt(22.5 * 50 * 900));
  close(m.epsGrowth, 0.25);
  close(m.roe, 50 / 900);
  close(m.dy, 10 / 400);
});

test('saringan defensive: saham murah fiktif lolos, saham rugi gagal, bank tanpa uji current ratio', () => {
  const rows = runScreen(data, prices, { preset: 'defensive' });
  assert.equal(rows[0].ticker, 'MURA');
  assert.equal(rows[0].failed, 0);
  assert.equal(rows[0].passed, rows[0].total);
  const rugi = rows.find((r) => r.ticker === 'RUGI');
  assert.ok(rugi.failed >= 2);
  const bbca = rows.find((r) => r.ticker === 'BBCA');
  assert.equal(bbca.tests.find((t) => t.id === 'cr').pass, null);
  const only = runScreen(data, prices, { preset: 'defensive', onlyPassing: true }).map((r) => r.ticker);
  assert.ok(only.includes('MURA') && !only.includes('RUGI'));
});

test('net-net: harga di bawah 2/3 NCAV', () => {
  const rows = runScreen(data, prices, { preset: 'netnet', onlyPassing: true });
  assert.deepEqual(rows.map((r) => r.ticker), ['MURA']);
});

test('filter sektor, P/E, dividen, tanpa keuangan, dan saham tanpa harga dilewati', () => {
  assert.deepEqual(runScreen(data, prices, { sector: 'Financial Services' }).map((r) => r.ticker), ['BBCA']);
  assert.ok(!runScreen(data, prices, { excludeFinancial: true }).some((r) => r.ticker === 'BBCA'));
  assert.deepEqual(runScreen(data, prices, { maxPe: 10 }).map((r) => r.ticker).sort(), ['ASII', 'MURA']);
  assert.ok(runScreen(data, prices, { minDy: 0.05 }).every((r) => r.metrics.dy >= 0.05));
  assert.equal(runScreen(data, { MURA: { price: 400 } }).length, 1);
  assert.equal(Object.keys(PRESETS).length, 4);
  assert.equal(sectorLabel('Financial Services'), 'Keuangan');
  assert.equal(sectorsIn(data).length, 4);
});

test('parser Yahoo: quote, timeseries, profil', () => {
  const q = parseYahooQuotes({ quoteResponse: { result: [{ symbol: 'ASII.JK', longName: 'PT Astra', epsTrailingTwelveMonths: 746, bookValue: 5999.4, trailingAnnualDividendRate: 292, sharesOutstanding: 3.9e10, marketCap: 2.2e14 }, { symbol: '^JKSE' }] } });
  assert.deepEqual(Object.keys(q), ['ASII']);
  assert.equal(q.ASII.eps, 746);
  assert.equal(q.ASII.dps, 292);
  const ts = parseTimeseries({
    timeseries: {
      result: [
        { meta: { type: ['annualDilutedEPS'] }, annualDilutedEPS: [{ asOfDate: '2024-12-31', reportedValue: { raw: 840 } }, { asOfDate: '2025-12-31', reportedValue: { raw: 841 } }] },
        { meta: { type: ['annualCurrentAssets'] }, annualCurrentAssets: [{ asOfDate: '2025-12-31', reportedValue: { raw: 1.88e14 } }, null] },
        { meta: { type: ['annualCashDividendsPaid'] }, annualCashDividendsPaid: [{ asOfDate: '2025-12-31', reportedValue: { raw: -1.2e13 } }] },
      ],
    },
  });
  assert.deepEqual(ts, [{ year: 2024, eps: 840 }, { year: 2025, eps: 841, currentAssets: 1.88e14, dividendsPaid: 1.2e13 }]);
  assert.deepEqual(parseProfile({ quoteSummary: { result: [{ assetProfile: { sector: 'Industrials', industry: 'Conglomerates' } }] } }), { sector: 'Industrials', industry: 'Conglomerates' });
  assert.equal(parseProfile({}), null);
});
