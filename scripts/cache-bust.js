// Pasang penanda versi (?v=hash isi file) pada style.css, app.js, dan semua modul src/ lewat import map di index.html.
// Tanpa ini, browser bisa memakai app.js baru dengan modul mesin lama dari cache (GitHub Pages menyimpan cache ±10 menit),
// sehingga muncul error seperti "Cannot read properties of undefined".
// Jalankan setelah mengubah file web:  node scripts/cache-bust.js   (test memeriksa bahwa ini sudah dijalankan)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const hash = (p) => createHash('sha1').update(readFileSync(join(ROOT, p))).digest('hex').slice(0, 8);

function walk(dir) {
  return readdirSync(join(ROOT, dir)).flatMap((n) => {
    const p = join(dir, n);
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : p.endsWith('.js') ? [p.split(sep).join('/')] : [];
  });
}

/** Modul browser yang dimuat lewat import (tanpa CLI Node). */
export function webModules() {
  return walk('src').filter((p) => p !== 'src/cli.js').sort();
}

export function buildIndex(html) {
  const map = { imports: Object.fromEntries(webModules().map((p) => [`./${p}`, `./${p}?v=${hash(p)}`])) };
  const block = `<script type="importmap">\n${JSON.stringify(map, null, 2)}\n</script>`;
  let out = html
    .replace(/href="style\.css(\?v=[^"]*)?"/, `href="style.css?v=${hash('style.css')}"`)
    .replace(/src="app\.js(\?v=[^"]*)?"/, `src="app.js?v=${hash('app.js')}"`)
    // Logo dan ikon juga diberi penanda versi, agar logo baru langsung tampil (bukan salinan lama dari cache).
    .replace(/(href|src)="assets\/(logo\.svg|icons\/apple-touch-icon\.png)(\?v=[^"]*)?"/g, (_, a, f) => `${a}="assets/${f}?v=${hash(`assets/${f}`)}"`);
  if (/<script type="importmap">[\s\S]*?<\/script>/.test(out)) out = out.replace(/<script type="importmap">[\s\S]*?<\/script>/, block);
  else out = out.replace('</head>', `${block}\n</head>`);
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const p = join(ROOT, 'index.html');
  const before = readFileSync(p, 'utf8');
  const after = buildIndex(before);
  writeFileSync(p, after);
  console.log(before === after ? 'index.html sudah terbaru.' : `index.html diperbarui (${webModules().length} modul).`);
}
