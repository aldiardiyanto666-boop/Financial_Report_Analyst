import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dividendStreak, dividendsByYear, marketHistoryRows, supplementWithMarketData } from '../src/engine/market-data.js';
import { parseSpark, parseWikiTickers, parseChart, parseCnbcQuote } from '../scripts/update-prices.js';
import { runAnalysis } from '../src/engine/index.js';
import { readFileSync } from 'node:fs';

const today = new Date('2026-12-03T00:00:00Z');

test('dividen per tahun dan rangkaian berturut-turut', () => {
  const div = [['2019-05-10', 100], ['2021-05-10', 110], ['2022-05-10', 120], ['2023-05-02', 60], ['2023-11-20', 65], ['2024-05-10', 130], ['2025-05-10', 140], ['2026-05-10', 150]];
  assert.equal(dividendsByYear(div).get(2023), 125);
  const s = dividendStreak(div, { today });
  assert.deepEqual([s.years, s.from, s.to, s.broken], [6, 2021, 2026, false]);
  // tahun berjalan belum membayar: tidak memutus
  const s2 = dividendStreak(div.slice(0, -1), { today });
  assert.deepEqual([s2.years, s2.from, s2.to], [5, 2021, 2025]);
  // terakhir membayar 2023: putus
  assert.equal(dividendStreak(div.slice(0, 5), { today }).broken, true);
  // rangkaian sampai awal data: dibatasi data
  assert.equal(dividendStreak(div.slice(1), { today, dataFrom: 2021 }).cappedByData, true);
  assert.equal(dividendStreak([], { today }).years, 0);
});

test('baris riwayat dari data pasar: tahun berjalan tidak dihitung, mata uang harus sama', () => {
  const m = { currency: 'IDR', dividends: [['2025-05-01', 200], ['2026-05-01', 250]], fundamentals: { currency: 'IDR', annual: [{ year: 2024, eps: 400 }, { year: 2025, eps: 450 }] } };
  assert.deepEqual(marketHistoryRows(m, { today }), [{ year: 2024, eps: 400 }, { year: 2025, dividendsPerShare: 200, eps: 450 }]);
  assert.deepEqual(marketHistoryRows(m, { currency: 'USD', today }), []);
});

test('data pasar melengkapi, laporan tetap menang', () => {
  const tlkm = JSON.parse(readFileSync(new URL('../examples/idx/TLKM.json', import.meta.url)));
  const files = [{ name: 'TLKM', data: tlkm }];
  const fy = tlkm.periods.find((p) => p.months === 12);
  const fyYear = Number(fy.endDate.slice(0, 4));
  const market = { currency: tlkm.company.currency || 'IDR', dividends: Array.from({ length: 22 }, (_, i) => [`${2004 + i}-06-01`, 50 + i]), fundamentals: { annual: [{ year: fyYear, eps: 1 }, { year: 2015, eps: 140 }] } };
  const { files: out, used } = supplementWithMarketData(files, market, { today });
  assert.equal(used.dividendStreak.years, 22);
  const r = runAnalysis(out, {});
  const c = r.checks.defensive.find((x) => x.id === 'div20');
  assert.equal(c.status, 'lulus');
  // EPS FY dari laporan, bukan angka 1 dari data pasar
  const s = r.series.find((x) => x.year === fyYear);
  assert.notEqual(s.eps, 1);
  // isian manual menang
  const manual = [{ name: 'TLKM', data: { ...tlkm, company: { ...tlkm.company, consecutiveDividendYears: 3 } } }];
  assert.equal(supplementWithMarketData(manual, market, { today }).files[0].data.company.consecutiveDividendYears, 3);
});

test('parser respons Yahoo dan Wikipedia', () => {
  const v8 = { 'BBCA.JK': { symbol: 'BBCA.JK', timestamp: [1764720000, 1764806400], close: [9000, 9100], chartPreviousClose: 8900 } };
  assert.deepEqual(parseSpark(v8).BBCA.price, 9100);
  const v7 = { spark: { result: [{ symbol: 'TLKM.JK', response: [{ meta: { regularMarketPrice: 3000, previousClose: 2950, regularMarketTime: 1764806400 }, timestamp: [1], indicators: { quote: [{ close: [2990] }] } }] }] } };
  assert.deepEqual([parseSpark(v7).TLKM.price, parseSpark(v7).TLKM.previousClose], [3000, 2950]);
  const wiki = `{| class="wikitable"\n! No !! Kode !! Nama\n|-\n| 1 || [[AALI]] || [[Astra Agro Lestari]]\n|-\n| 2 || '''BBCA''' || Bank Central Asia\n|-\n| 3 || PT || bukan\n|}\nLihat {{IDX|TLKM}}`;
  const m = parseWikiTickers(wiki);
  assert.deepEqual([...m.keys()].sort(), ['AALI', 'BBCA', 'TLKM']);
  assert.equal(m.get('AALI'), 'Astra Agro Lestari');
  const ch = parseChart({ chart: { result: [{ meta: { regularMarketPrice: 10, currency: 'IDR', gmtoffset: 25200 }, timestamp: [1717200000], indicators: { quote: [{ close: [10] }] }, events: { dividends: { 1717200000: { amount: 5, date: 1717200000 } } } }] } });
  assert.deepEqual(ch.dividends, [['2024-06-01', 5]]);
});

test('parser yield SBN dari quote CNBC', () => {
  const q = parseCnbcQuote({ FormattedQuoteResult: { FormattedQuote: [{ symbol: 'ID10Y-ID', last: '7.786%', last_time: '2026-12-03T16:30:00.000+0700', change: '+0.01' }] } });
  assert.deepEqual([q.value, q.symbol], [7.786, 'ID10Y-ID']);
  assert.equal(parseCnbcQuote({ FormattedQuoteResult: { FormattedQuote: [{ symbol: 'X', last: 'N/A' }] } }), null);
  assert.equal(parseCnbcQuote({}), null);
});

test('perubahan harian memakai penutupan kemarin, bukan chartPreviousClose (harga awal rentang grafik)', () => {
  // range=1y: chartPreviousClose = harga setahun lalu (100). Perubahan harian harus dari 1.000 -> 1.010.
  const day = 86400;
  const t0 = 1764720000;
  const q = parseChart({ chart: { result: [{ meta: { regularMarketPrice: 1010, chartPreviousClose: 100, regularMarketTime: t0 + 2 * day + 3600, gmtoffset: 25200 }, timestamp: [t0, t0 + day, t0 + 2 * day], indicators: { quote: [{ close: [990, 1000, 1010] }] } }] } });
  assert.equal(q.previousClose, 1000);
  const v8 = { 'MKNT.JK': { symbol: 'MKNT.JK', timestamp: [1, 2, 3], close: [30, 31, 32], chartPreviousClose: 1 } };
  assert.equal(parseSpark(v8).MKNT.previousClose, 31);
});
