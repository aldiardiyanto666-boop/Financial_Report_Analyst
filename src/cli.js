#!/usr/bin/env node
// Pemakaian:
//   node src/cli.js data1.json [data2.json ...] [--price 9875] [--g 5 (tanpa --g: otomatis dari riwayat EPS)] [--bond 6.5] [--aaa 7] [--json] [--save history]
// Cocok dipakai oleh AI agent (mis. Claude di Antigravity): agent mengubah PDF ke JSON, lalu menjalankan perintah ini
// supaya angka dihitung oleh kode, bukan ditebak oleh AI.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { runAnalysis, summarizeForHistory } from './engine/index.js';
import { renderText } from './render-text.js';

const args = process.argv.slice(2);
const files = [];
const opts = {};
let asJson = false;
let saveDir = null;
const flags = { '--price': 'price', '--g': 'growthRatePct', '--bond': 'bondYieldPct', '--aaa': 'aaaYieldPct', '--min-revenue': 'minRevenueForSize' };
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--json') asJson = true;
  else if (args[i] === '--save') saveDir = args[++i];
  else if (flags[args[i]]) opts[flags[args[i]]] = Number(args[++i]);
  else if (args[i] === '-h' || args[i] === '--help') {
    console.log(readFileSync(new URL(import.meta.url)).toString().split('\n').slice(1, 5).join('\n'));
    process.exit(0);
  } else files.push(args[i]);
}
if (!files.length) {
  console.error('Beri minimal satu file JSON. Contoh: node src/cli.js examples/bethlehem-steel-1928.json');
  process.exit(1);
}
try {
  const report = runAnalysis(
    files.map((f) => ({ name: basename(f), data: JSON.parse(readFileSync(f, 'utf8')) })),
    opts,
  );
  console.log(asJson ? JSON.stringify(report, null, 2) : renderText(report));
  if (saveDir) {
    const dir = join(saveDir, (report.company.ticker || 'TANPA-KODE').toUpperCase());
    mkdirSync(dir, { recursive: true });
    const stamp = report.generatedAt.replace(/[:.]/g, '-');
    const file = join(dir, `${report.asOf}_${stamp}.json`);
    writeFileSync(file, JSON.stringify({ summary: summarizeForHistory(report), report }, null, 2));
    console.error(`Disimpan: ${file}`);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
