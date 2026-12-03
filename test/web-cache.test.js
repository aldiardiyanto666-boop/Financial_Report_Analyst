import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, webModules } from '../scripts/cache-bust.js';
import { serializeCompanies, deserializeCompanies } from '../src/ui/saved-files.js';
import { runAnalysis, buildConclusion } from '../src/engine/index.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('index.html: penanda versi terbaru untuk app.js, style.css, dan semua modul (jalankan node scripts/cache-bust.js)', () => {
  assert.equal(html, buildIndex(html), 'index.html belum diperbarui: jalankan  node scripts/cache-bust.js');
});

test('import map mencakup setiap modul browser dan muncul sebelum skrip modul', () => {
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  for (const p of webModules()) assert.match(map.imports[`./${p}`], new RegExp(`^\\./${p.replace(/\./g, '\\.')}\\?v=[0-9a-f]{8}$`), p);
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"'));
});

test('data unggahan: simpan lalu pulihkan dari browser', () => {
  const tlkm = JSON.parse(readFileSync(new URL('../examples/idx/TLKM.json', import.meta.url)));
  const companies = new Map([['TLKM', { name: 'Telkom', files: [{ name: 'TLKM.json', kind: 'json', doc: tlkm, extra: 'dibuang' }] }]]);
  const back = deserializeCompanies(structuredClone(serializeCompanies(companies, 'TLKM')));
  assert.equal(back.active, 'TLKM');
  assert.deepEqual(back.companies.get('TLKM').files[0], { name: 'TLKM.json', kind: 'json', doc: tlkm });
  const r = runAnalysis([{ name: 'TLKM', data: back.companies.get('TLKM').files[0].doc }], { price: 3000 });
  assert.ok(r.quality.piotroski);
});

test('data unggahan rusak atau kosong diabaikan', () => {
  assert.equal(deserializeCompanies(null), null);
  assert.equal(deserializeCompanies({ version: 2, companies: [] }), null);
  assert.equal(deserializeCompanies({ version: 1, companies: [['X', { files: [{ name: 'a' }] }]] }), null);
  const ok = deserializeCompanies({ version: 1, active: 'HILANG', companies: [['ASII', { files: [{ name: 'a.pdf', kind: 'pdf', doc: {} }] }]] });
  assert.equal(ok.active, 'ASII');
});

test('hasil lama tanpa rasio kualitas (riwayat sebelum fitur ini) tetap bisa disimpulkan', () => {
  const tlkm = JSON.parse(readFileSync(new URL('../examples/idx/TLKM.json', import.meta.url)));
  const r = runAnalysis([{ name: 'TLKM', data: tlkm }], { price: 3000 });
  delete r.quality;
  const c = buildConclusion(r);
  assert.match(c.paragraphs.quality, /belum bisa dihitung/);
  assert.equal(c.verdicts.quality, 'data kurang');
});
