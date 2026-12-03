// Ambil teks PDF per baris memakai pdf.js (vendor/pdfjs, dimuat hanya saat ada file PDF).
// PDF hasil scan (gambar) tidak punya teks; untuk itu pakai opsi AI (docs/PROMPT_PDF_KE_JSON.md).

let pdfjsPromise = null;

/** Muat pdf.js di browser dari folder vendor/ (tanpa CDN, tetap jalan offline). */
export function loadPdfjs(base = new URL('../../vendor/pdfjs/', import.meta.url)) {
  if (!pdfjsPromise) {
    pdfjsPromise = import(new URL('pdf.min.mjs', base).href).then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', base).href;
      return m;
    });
  }
  return pdfjsPromise;
}

/**
 * Susun potongan teks satu halaman menjadi baris (urut atas ke bawah, kiri ke kanan).
 * items: [{ str, transform: [a,b,c,d,x,y], width }]
 */
export function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    const s = String(it.str ?? '');
    if (!s.trim()) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.transform[3]) || 8;
    let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, h * 0.35));
    if (!row) rows.push((row = { y, parts: [] }));
    row.parts.push({ x, s, w: it.width || 0 });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.parts.sort((a, b) => a.x - b.x);
    let out = '';
    let end = null;
    for (const p of r.parts) {
      if (end != null) out += p.x - end > 1.5 ? '  ' : '';
      out += p.s;
      end = p.x + p.w;
    }
    return out.replace(/\s+$/, '');
  });
}

/**
 * @param {ArrayBuffer|Uint8Array} data isi file PDF
 * @param {{ pdfjs?: any, maxPages?: number, onProgress?: (done:number,total:number)=>void }} [opts]
 * @returns {Promise<string[][]>} baris teks per halaman
 */
export async function pdfToLines(data, opts = {}) {
  const pdfjs = opts.pdfjs || (await loadPdfjs());
  const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice() : new Uint8Array(data);
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, verbosity: 0 }).promise;
  const n = Math.min(doc.numPages, opts.maxPages || Infinity);
  const pages = [];
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    pages.push(itemsToLines(tc.items));
    opts.onProgress?.(i, n);
  }
  await doc.destroy();
  return pages;
}
