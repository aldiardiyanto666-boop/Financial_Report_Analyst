#!/usr/bin/env node
// Ubah file Excel laporan keuangan dari IDX (FinancialStatement-<tahun>-<periode>-<KODE>.xlsx) ke JSON skema 1.0.
// Pemakaian:
//   node scripts/idx-xlsx-to-json.js file1.xlsx [file2.xlsx ...] [--out folder]
// File dari emiten yang sama digabung menjadi satu JSON per emiten: <folder>/<KODE>.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { idxXlsxToDocument, mergeDocuments } from '../src/importers/idx-financial-statement.js';

const args = process.argv.slice(2);
let outDir = '.';
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') outDir = args[++i];
  else files.push(args[i]);
}
if (!files.length) {
  console.error('Beri minimal satu file .xlsx dari IDX.');
  process.exit(1);
}
const byTicker = new Map();
const notes = new Map();
for (const f of files) {
  const { doc, notes: n, meta } = await idxXlsxToDocument(readFileSync(f), { fileName: basename(f) });
  const t = doc.company.ticker;
  if (!byTicker.has(t)) byTicker.set(t, []);
  byTicker.get(t).push(doc);
  notes.set(t, new Set([...(notes.get(t) || []), ...n]));
  console.error(`${basename(f)}: ${t} ${doc.periods.map((p) => p.label).join(', ')} (sheet ${Object.values(meta.statements).join('/')})`);
}
mkdirSync(outDir, { recursive: true });
for (const [t, docs] of byTicker) {
  const merged = mergeDocuments(docs);
  const file = join(outDir, `${t}.json`);
  writeFileSync(file, JSON.stringify(merged, null, 2) + '\n');
  console.error(`Disimpan: ${file} (${merged.periods.length} periode)`);
  for (const n of notes.get(t)) console.error(`  catatan: ${n}`);
}
