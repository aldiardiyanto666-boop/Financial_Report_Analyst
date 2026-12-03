// Studi kasus metode rasio Bethlehem Steel 1928 [IFS hlm. 81-88], dijalankan lewat mesin lengkap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAnalysis } from '../src/engine/index.js';

const data = JSON.parse(readFileSync(new URL('../examples/bethlehem-steel-1928.json', import.meta.url)));
const r = runAnalysis([{ name: 'bethlehem', data }]);
const m = (id) => r.metrics.find((x) => x.id === id).value;
const near = (actual, expected, tol, label) => assert.ok(Math.abs(actual - expected) <= tol, `${label}: buku ${expected}, mesin ${actual}`);

test('basis laba setahun penuh, tanpa annualisasi', () => {
  assert.equal(r.basis.method, 'FY');
});

test('rasio (a)-(o) sesuai tabel buku', () => {
  near(m('marginOfProfit'), 0.092, 0.001, '(a) margin laba 9,2%'); // 9,25%; buku membulatkan ke bawah
  near(m('roic'), 0.0495, 0.0001, '(b) laba atas modal 4,95%');
  near(m('tfce'), 2.65, 0.005, '(c) times interest earned 2,65');
  near(m('prefCoverage'), 1.65, 0.005, '(d) bunga + dividen preferen 1,65');
  near(m('eps'), 6.52, 0.005, '(e) EPS $6,52');
  near(m('depGross'), 0.0209, 0.0001, '(f) penyusutan / aset tetap bruto 2,09%');
  near(m('depNet'), 0.0301, 0.0001, "(f') penyusutan / aset tetap bersih 3,01%");
  near(m('depSales'), 0.0463, 0.0001, '(g) penyusutan / penjualan 4,63%');
  near(m('retention'), 0.535, 0.0005, '(h) laba ditahan 53,5%');
  // (i) buku menulis 4,7 dan 4,15; hitungan dari angka buku 4,79 dan 4,125 (buku membulatkan/menyederhanakan)
  near(m('invTurnSales'), 4.79, 0.01, '(i) perputaran persediaan');
  near(m('invTurnCost'), 4.15, 0.03, '(i) perputaran fisik');
  near(m('receivableDays'), 52, 0.5, '(j) umur piutang 52 hari');
  near(m('capDebt'), 0.344, 0.001, '(k1) kapitalisasi obligasi 34,4%');
  near(m('capCommon'), 0.49, 0.001, '(k3) saham biasa + surplus 49,0%');
  near(m('currentRatio'), 5.04, 0.01, '(l) current ratio 5,04');
  near(m('quickRatio'), 3.2, 0.01, '(m) quick ratio 3,2');
  near(m('bvps'), 164, 0.2, '(n) nilai buku $164');
  near(m('pe'), 16.2, 0.05, '(o) P/E 16,2');
});

test('kesimpulan buku: likuiditas kuat, porsi obligasi di atas batas 25-30%, coverage di bawah 3x', () => {
  const g = Object.fromEntries(r.checks.graham1937.map((c) => [c.id, c.status]));
  assert.equal(g.cr2, 'lulus');
  assert.equal(g.quick1, 'lulus');
  assert.equal(g.capDebt, 'gagal');
  assert.equal(g.capCommon, 'gagal'); // 48,9% sedikit di bawah separuh
  assert.equal(g.coverage, 'gagal');
});
