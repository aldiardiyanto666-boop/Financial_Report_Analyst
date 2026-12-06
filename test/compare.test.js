import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareStocks, median, sectorMedians, MAX_COMPARE } from '../src/engine/compare.js';
import { compareSummary } from '../src/ui/compare.js';

const data = JSON.parse(readFileSync(new URL('./fixtures/fundamentals-sample.json', import.meta.url)));
// Tambah 2 saham sektor yang sama supaya median sektor bermakna.
data.tickers.SAMA = { ...data.tickers.MURA, name: 'Sama 1', eps: 30 };
data.tickers.SAMB = { ...data.tickers.MURA, name: 'Sama 2', eps: 20 };
const prices = { ASII: { price: 5575 }, BBCA: { price: 5950 }, MURA: { price: 400 }, RUGI: { price: 50 }, SAMA: { price: 600 }, SAMB: { price: 600 } };

test('median', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([null, undefined]), null);
});

test('perbandingan: kolom saham + median sektor, terbaik ditandai', () => {
  const r = compareStocks(data, prices, ['MURA', 'ASII', 'XXXX']);
  assert.deepEqual(r.stocks.map((s) => s.ticker), ['MURA', 'ASII', 'XXXX']);
  assert.equal(r.stocks[2].missing, true);
  assert.deepEqual(r.sectors.map((s) => s.sector), ['Consumer Defensive', 'Industrials']);
  const pe = r.rows.find((x) => x.id === 'pe');
  assert.equal(pe.cells.length, 5);
  assert.equal(pe.best, 1); // ASII P/E 7,5 < MURA 8
  const sec = r.sectors[0].values;
  assert.equal(sec.count, 3);
  assert.equal(sec.pe, 20); // P/E MURA 8, SAMA 20, SAMB 30 -> median 20
  assert.equal(r.rows.find((x) => x.id === 'defensive').cells[0], '7/7');
});

test('maksimal 4 saham; P/E negatif tidak dianggap terbaik', () => {
  const r = compareStocks(data, prices, ['MURA', 'ASII', 'BBCA', 'RUGI', 'SAMA']);
  assert.equal(r.stocks.length, MAX_COMPARE);
  assert.notEqual(r.rows.find((x) => x.id === 'pe').best, 3);
  assert.equal(sectorMedians(data, prices, 'Technology').count, 1);
});

test('ringkasan bahasa sehari-hari', () => {
  const lines = compareSummary(compareStocks(data, prices, ['MURA', 'ASII']));
  assert.ok(lines.some((l) => /^Termurah menurut P\/E: ASII/.test(l)));
  assert.ok(lines.some((l) => /^MURA: P\/E lebih rendah dari median sektor/.test(l)));
});
