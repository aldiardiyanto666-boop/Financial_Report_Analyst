import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAnalysis, fairValueVerdict } from '../src/engine/index.js';
import { screenFairValue } from '../src/engine/fair-value.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
// Hasil analisis tiruan: hanya bagian yang dibaca fairValueVerdict.
const report = ({ price, v, gn, eps = 100, series = [], strength = true, risk = 'rendah', g = 5 }) => ({
  price: { value: price },
  valuation: { growthValue: { value: v, g }, grahamNumber: { value: gn } },
  metrics: [{ id: 'eps', value: eps }],
  series,
  company: { sector: 'industrial' },
  risk: { level: risk, score: 20 },
  quality: null,
  verdicts: { strength },
});
const run = (o) => fairValueVerdict(report(o), { strength: o.strength ?? true });

test('harga wajar = patokan Graham terendah; harga beli aman = 2/3', () => {
  const f = run({ price: 1000, v: 1800, gn: 1500 });
  assert.equal(f.fairValue, 1500);
  assert.equal(f.buyBelow, 1000);
  assert.equal(f.status, 'beli');
  assert.ok(Math.abs(f.upside - 0.5) < 1e-9);
  assert.match(f.text, /potensi kenaikannya sekitar 50%/);
});

test('diskon kurang dari sepertiga: murah, tetapi belum aman', () => {
  const f = run({ price: 1300, v: 1500, gn: 1600 });
  assert.equal(f.status, 'diskon');
  assert.match(f.text, /Harga beli aman: Rp 1\.000/);
});

test('murah tetapi pernah rugi atau keuangan lemah: belum direkomendasikan', () => {
  assert.equal(run({ price: 500, v: 1500, gn: 1500, series: [{ year: 2023, eps: -5 }, { year: 2024, eps: 50 }] }).status, 'jebakan');
  const weak = run({ price: 500, v: 1500, gn: 1500, strength: false });
  assert.equal(weak.status, 'jebakan');
  assert.match(weak.text, /keuangan belum memenuhi standar Graham/);
  assert.equal(run({ price: 500, v: 1500, gn: 1500, risk: 'tinggi' }).status, 'jebakan');
});

test('di atas harga wajar: tunggu dulu', () => {
  const f = run({ price: 2000, v: 1500, gn: 1600 });
  assert.equal(f.status, 'mahal');
  assert.match(f.text, /lebih mahal 33%/);
});

test('rugi atau tanpa harga: harga wajar tidak bisa dihitung', () => {
  assert.equal(run({ price: 1000, v: null, gn: null, eps: -10 }).label, 'Lebih murah dari harga wajar, tetapi belum direkomendasikan');
  assert.equal(run({ price: null, v: 1500, gn: 1500 }).status, 'na');
});

test('masuk ke kesimpulan analisis lengkap', () => {
  const r = runAnalysis([{ name: 'TLKM', data: load('../examples/idx/TLKM.json') }], { price: 3000 });
  const f = r.conclusion.fairValue;
  assert.equal(f.status, 'mahal');
  assert.ok(f.fairValue > 0 && f.fairValue < 3000);
});

test('screener: Graham Number dan riwayat rugi', () => {
  assert.equal(screenFairValue({ price: 600, grahamNumber: 1000, eps: 50, lossYears: 0 }).status, 'beli');
  assert.equal(screenFairValue({ price: 800, grahamNumber: 1000, eps: 50, lossYears: 0 }).status, 'diskon');
  assert.equal(screenFairValue({ price: 600, grahamNumber: 1000, eps: 50, lossYears: 1 }).status, 'jebakan');
  assert.equal(screenFairValue({ price: 1200, grahamNumber: 1000, eps: 50, lossYears: 0 }).status, 'mahal');
  assert.equal(screenFairValue({ price: 100, grahamNumber: null, eps: -1, lossYears: 1 }).status, 'jebakan');
});

test('screener: laba tahun buku terakhir negatif ikut menahan rekomendasi', () => {
  assert.equal(screenFairValue({ price: 300, grahamNumber: 1000, eps: 50, lossYears: 0, roe: -0.2 }).status, 'jebakan');
});
