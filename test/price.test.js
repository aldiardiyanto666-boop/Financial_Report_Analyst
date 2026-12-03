import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePriceCsv, googleFinanceSymbol, priceChanges, fetchPriceFromCsvUrl } from '../src/engine/price.js';

test('simbol GOOGLEFINANCE untuk IDX', () => {
  assert.equal(googleFinanceSymbol('bbca'), 'IDX:BBCA');
  assert.equal(googleFinanceSymbol('BBCA.JK'), 'IDX:BBCA');
  assert.equal(googleFinanceSymbol(''), null);
});

test('CSV satu sel', () => {
  assert.equal(parsePriceCsv('9875\n').price, 9875);
});

test('CSV pasangan kode,harga untuk beberapa saham', () => {
  const csv = 'Kode,Harga\nBBCA,9875\nTLKM,"2,750"\n';
  assert.equal(parsePriceCsv(csv, 'TLKM').price, 2750);
  assert.equal(parsePriceCsv(csv, 'IDX:BBCA').price, 9875);
});

test('format angka Indonesia 9.875,00', () => {
  assert.equal(parsePriceCsv('BBCA,"9.875,00"', 'BBCA').price, 9875);
});

test('tabel riwayat Date,Close -> harga terakhir + ringkasan', () => {
  const csv = 'Date,Close\n11/3/2025 16:00:00,9000\n11/10/2025 16:00:00,9500\n11/17/2025 16:00:00,9900\n';
  const r = parsePriceCsv(csv);
  assert.equal(r.history.length, 3);
  assert.equal(r.price, 9900);
  const c = priceChanges(r.history);
  assert.equal(c.high, 9900);
  assert.ok(Math.abs(c.changeOverRange - 0.1) < 1e-12);
});

test('#N/A dari riwayat GOOGLEFINANCE yang tidak ikut dipublikasikan', () => {
  const r = parsePriceCsv('Date,Close\n#N/A,#N/A\n');
  assert.equal(r.price, null);
  assert.ok(r.errors.some((e) => /#N\/A/.test(e)));
});

test('fetch hanya menerima URL Google Sheets, error jaringan ditangani', async () => {
  const bad = await fetchPriceFromCsvUrl('https://example.com/x.csv', 'BBCA', async () => ({}));
  assert.equal(bad.price, null);
  const fail = await fetchPriceFromCsvUrl('https://docs.google.com/spreadsheets/d/e/x/pub?output=csv', 'BBCA', async () => {
    throw new Error('CORS');
  });
  assert.match(fail.errors[0], /CORS/);
  const okr = await fetchPriceFromCsvUrl('https://docs.google.com/spreadsheets/d/e/x/pub?output=csv', 'BBCA', async () => ({ ok: true, text: async () => 'BBCA,9875' }));
  assert.equal(okr.price, 9875);
});
