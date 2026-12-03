import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altmanZ, altmanZDoublePrime, earningsConsistency } from '../src/engine/risk.js';

test('Altman Z: zona aman / abu-abu / tertekan', () => {
  const base = { workingCapital: 0, retainedEarnings: 0, ebit: 0, marketValueEquity: 0, totalLiabilities: 100, sales: 0, totalAssets: 100 };
  assert.equal(altmanZ({ ...base, sales: 310 }).zone, 'aman');
  assert.equal(altmanZ({ ...base, sales: 200 }).zone, 'abu-abu');
  assert.equal(altmanZ({ ...base, sales: 100 }).zone, 'tertekan');
  assert.equal(altmanZ({ ...base, totalAssets: undefined }), null);
});

test("Altman Z'': koefisien 6,56 / 3,26 / 6,72 / 1,05", () => {
  const r = altmanZDoublePrime({ workingCapital: 10, retainedEarnings: 10, ebit: 10, bookEquity: 100, totalLiabilities: 100, totalAssets: 100 });
  assert.ok(Math.abs(r.z - (0.656 + 0.326 + 0.672 + 1.05)) < 1e-12);
  assert.equal(r.zone, 'aman'); // 2,704 > 2,60
});

test('konsistensi laba', () => {
  const r = earningsConsistency([100, 90, -10, 120]);
  assert.equal(r.losses, 1);
  assert.equal(r.declines, 2);
  assert.equal(earningsConsistency([1, 2]), null);
});
