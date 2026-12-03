import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateGrowth } from '../src/engine/growth.js';
import { runAnalysis } from '../src/engine/index.js';
import { readFileSync } from 'node:fs';

const s = (pairs) => pairs.map(([year, eps]) => ({ year, eps }));

test('g otomatis: 2 tahun, EPS 100 -> 110 = 10%/th, dipakai 75% = 7,5 -> dibatasi 7', () => {
  const r = estimateGrowth(s([[2024, 100], [2025, 110]]));
  assert.equal(r.g, 7);
  assert.ok(Math.abs(r.historical - 0.1) < 1e-12);
});

test('g otomatis: 10 tahun, rata-rata 3 awal vs 3 akhir', () => {
  // EPS naik 4%/th: 100 * 1.04^i
  const r = estimateGrowth(s(Array.from({ length: 10 }, (_, i) => [2016 + i, 100 * 1.04 ** i])));
  assert.ok(Math.abs(r.historical - 0.04) < 1e-9);
  assert.equal(r.g, 3); // 4% x 0,75 = 3
});

test('g otomatis: naik-turun dipotong setengah, rugi = 0, data kurang = null', () => {
  const vol = estimateGrowth(s([[2020, 100], [2021, 80], [2022, 120], [2023, 90], [2024, 130]]));
  // CAGR 100->130 dalam 4 th = 6,78%; x0,75 = 5,08; turun 2 dari 4 tahun -> /2 = 2,54 -> 2,5
  assert.equal(vol.g, 2.5);
  assert.equal(estimateGrowth(s([[2024, 100], [2025, -5]])).g, 0);
  assert.equal(estimateGrowth(s([[2024, 100], [2025, 90]])).g, 0);
  assert.equal(estimateGrowth(s([[2025, 100]])).g, null);
});

test('analisis memakai g otomatis bila g tidak diisi, isian pengguna menang', () => {
  const tlkm = JSON.parse(readFileSync(new URL('../examples/idx/TLKM.json', import.meta.url)));
  const auto = runAnalysis([{ name: 'TLKM', data: tlkm }], { price: 3000 });
  assert.match(auto.assumptions.growthSource || '', /otomatis/);
  assert.equal(auto.valuation.growthValue.g, auto.assumptions.growthEstimate.g);
  const manual = runAnalysis([{ name: 'TLKM', data: tlkm }], { price: 3000, growthRatePct: 4 });
  assert.equal(manual.valuation.growthValue.g, 4);
  assert.equal(manual.assumptions.growthSource, 'isian pengguna');
});
