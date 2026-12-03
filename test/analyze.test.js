import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAnalysis, summarizeForHistory, addToHistory } from '../src/engine/index.js';

const data = JSON.parse(readFileSync(new URL('../examples/contoh-tbk-fiktif.json', import.meta.url)));
const r = runAnalysis([{ name: 'fiktif', data }]);
const m = (id) => r.metrics.find((x) => x.id === id).value;
const st = (group, id) => r.checks[group].find((c) => c.id === id).status;
const near = (a, e, tol = 1e-6) => assert.ok(Math.abs(a - e) <= tol, `expected ${e}, got ${a}`);

test('basis TTM dari FY2024 + 9M2025 - 9M2024', () => {
  assert.equal(r.basis.method, 'TTM');
  near(m('revenue'), 5_400_000e6);
  near(m('netParent'), 675_000e6);
  near(m('eps'), 337.5);
  near(m('dps'), 120);
});

test('neraca memakai periode terakhir (30 Sep 2025), tidak disetahunkan', () => {
  assert.equal(r.asOf, '2025-09-30');
  near(m('currentRatio'), 2_450_000 / 850_000);
  near(m('bvps'), 1445);
  near(m('tbvps'), 1395);
  // NCAV = aset lancar - total liabilitas - kepentingan nonpengendali
  near(m('ncav'), (2_450_000 - 1_600_000 - 110_000) * 1e6);
});

test('valuasi Graham', () => {
  near(r.valuation.noGrowthValue.value, 337.5 * 8.5);
  near(r.valuation.growthValue.value, 337.5 * 18.5);
  near(r.valuation.grahamNumber.value, Math.sqrt(22.5 * 337.5 * 1445));
  near(r.valuation.earningsYieldSpread.value, 337.5 / 3000 - 0.065);
});

test('kriteria defensive dengan riwayat 10 tahun', () => {
  assert.equal(st('defensive', 'eps10'), 'lulus');
  assert.equal(st('defensive', 'growth'), 'lulus'); // (230+260+290)/3 vs (150+165+170)/3 = +60,8%
  assert.equal(st('defensive', 'div20'), 'gagal'); // hanya 12 tahun
  assert.equal(st('defensive', 'pe15'), 'lulus'); // 3000 / 260 = 11,5
  assert.equal(st('defensive', 'pb'), 'gagal'); // 11,5 x 2,08 = 24 > 22,5
  assert.equal(st('enterprising', 'pe9'), 'lulus');
  assert.equal(st('enterprising', 'growth4'), 'lulus');
});

test('skor risiko: Altman Z manufaktur dihitung dari TTM dan harga pasar', () => {
  const alt = r.risk.altman;
  const ta = 4_600_000;
  const expected = 1.2 * (1_600_000 / ta) + 1.4 * (2_150_000 / ta) + 3.3 * (940_000 / ta) + 0.6 * (6_000_000 / 1_600_000) + 1.0 * (5_400_000 / ta);
  near(alt.z, expected, 1e-9);
  assert.equal(alt.zone, 'aman');
  assert.equal(r.risk.level, 'rendah');
});

test('tanpa harga: kriteria harga "data kurang", bukan gagal', () => {
  const d2 = structuredClone(data);
  delete d2.market;
  const r2 = runAnalysis([{ name: 'x', data: d2 }]);
  assert.equal(r2.checks.enterprising.find((c) => c.id === 'pe9').status, 'data kurang');
  assert.ok(r2.warnings.some((w) => /Harga saham belum diisi/.test(w)));
});

test('harga dari opsi menimpa harga di file', () => {
  const r3 = runAnalysis([{ name: 'x', data }], { price: 2000 });
  near(r3.metrics.find((x) => x.id === 'pe').value, 2000 / 337.5);
  assert.equal(r3.price.date, null); // tanggal harga dari file tidak ikut terbawa
});

test('catatan berita ikut ke laporan dan riwayat', () => {
  assert.equal(r.newsNotes.length, 2);
  const s = summarizeForHistory(r);
  assert.equal(s.ticker, 'ZZZZ');
  assert.equal(s.newsNotes, 2);
  const list = addToHistory(addToHistory([], s), s);
  assert.equal(list.length, 1);
});

test('sektor keuangan: rasio lancar tidak dinilai', () => {
  const d4 = structuredClone(data);
  d4.company.sector = 'financial';
  const r4 = runAnalysis([{ name: 'x', data: d4 }]);
  assert.equal(r4.checks.graham1937.find((c) => c.id === 'cr2').status, 'data kurang');
  assert.equal(r4.risk.altman, null);
  assert.equal(r4.risk.components.find((c) => c.id === 'debtTrend').points, null);
});

test('tren utang: neraca tanpa field utang dianggap data kurang, bukan 0x', () => {
  const d5 = structuredClone(data);
  for (const p of d5.periods) if (p.balanceSheet) for (const k of ['shortTermDebt', 'currentPortionLongTermDebt', 'longTermDebt', 'leaseLiabilities']) delete p.balanceSheet[k];
  const c = runAnalysis([{ name: 'x', data: d5 }]).risk.components.find((x) => x.id === 'debtTrend');
  assert.equal(c.points, null);
});

test('NCAV negatif: harga beli net-net tidak ditampilkan negatif', () => {
  const d6 = structuredClone(data);
  d6.periods[2].balanceSheet.totalLiabilities = 3_000_000;
  const r6 = runAnalysis([{ name: 'x', data: d6 }]);
  assert.equal(r6.valuation.netNetBuyLimit.value, null);
  assert.match(r6.valuation.netNetBuyLimit.note, /tidak memenuhi/);
});

test('input tidak valid melempar error yang jelas', () => {
  assert.throws(() => runAnalysis([{ name: 'kosong', data: { periods: [] } }]), /tidak ada periode/);
});
