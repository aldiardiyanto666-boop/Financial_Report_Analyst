import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSchema } from '../scripts/build-schema.js';

test('schema/financial-report.schema.json sinkron dengan src/engine/fields.js', () => {
  const onDisk = JSON.parse(readFileSync(new URL('../schema/financial-report.schema.json', import.meta.url)));
  assert.deepEqual(onDisk, buildSchema(), 'Jalankan: node scripts/build-schema.js');
});

test('dokumentasi menyebut setiap field', () => {
  const doc = readFileSync(new URL('../docs/SKEMA_JSON.md', import.meta.url), 'utf8');
  const s = buildSchema();
  const p = s.properties.periods.items.properties;
  for (const sec of ['incomeStatement', 'balanceSheet', 'cashFlow']) {
    for (const k of Object.keys(p[sec].properties)) assert.ok(doc.includes(`\`${k}\``), `${sec}.${k} belum ada di docs/SKEMA_JSON.md`);
  }
});
