// Sumber harga saham. Default: input manual.
// Opsi otomatis gratis: Google Sheets dengan GOOGLEFINANCE("IDX:KODE", ...) yang dipublikasikan ke web sebagai CSV
// (File > Bagikan > Publikasikan ke web > CSV). Lihat docs/HARGA_SAHAM.md.
// Catatan: sejak 2016 Google tidak mengizinkan data RIWAYAT GOOGLEFINANCE diakses di luar Sheets; di CSV publikasi
// nilainya bisa muncul sebagai #N/A. Harga terkini ("price") tidak terkena batasan itu. Untuk riwayat, salin lalu
// tempel sebagai nilai (Ctrl+Shift+V) di tab lain sebelum dipublikasikan.

/** Format ticker IDX untuk GOOGLEFINANCE, mis. "bbca" -> "IDX:BBCA" */
export function googleFinanceSymbol(ticker) {
  const t = String(ticker || '').trim().toUpperCase().replace(/\.JK$/, '').replace(/^IDX:/, '');
  return t ? `IDX:${t}` : null;
}

function parseNumber(s) {
  if (s == null) return null;
  let t = String(s).trim().replace(/^"|"$/g, '').replace(/\s|Rp/gi, '');
  if (!t || /^#/.test(t)) return null;
  // "9.875,00" (format Indonesia) atau "9,875.00" (format AS)
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/**
 * Baca CSV dari Google Sheets.
 * Format yang dikenali:
 *   - satu sel berisi harga:            9875
 *   - pasangan label,nilai:             BBCA,9875   atau  price,9875
 *   - tabel riwayat (Date,Close):       Date,Close \n 1/12/2026 16:00:00,9875 ...
 * @returns {{ price: number|null, history: {date: string, close: number}[], errors: string[] }}
 */
export function parsePriceCsv(text, ticker) {
  const errors = [];
  const rows = String(text || '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .map(splitCsvLine);
  if (/#N\/A|#REF|#ERROR/i.test(text || '')) {
    errors.push('CSV berisi #N/A atau error. Data riwayat GOOGLEFINANCE tidak ikut dipublikasikan; tempel sebagai nilai dulu.');
  }
  const history = [];
  let price = null;
  const want = ticker ? String(ticker).toUpperCase().replace(/^IDX:/, '') : null;
  for (const r of rows) {
    if (r.length === 1) {
      const n = parseNumber(r[0]);
      if (n != null && price == null) price = n;
      continue;
    }
    const n = parseNumber(r[r.length - 1]);
    if (n == null) continue;
    const key = r[0].toUpperCase().replace(/^IDX:/, '');
    const looksDate = /\d{1,4}[/-]\d{1,2}[/-]\d{1,4}/.test(r[0]);
    if (looksDate) history.push({ date: r[0], close: n });
    else if (want && key === want) price = n;
    else if (!want || key === 'PRICE' || key === 'HARGA') price = price ?? n;
  }
  if (price == null && history.length) price = history[history.length - 1].close;
  if (price == null) errors.push('Harga tidak ditemukan di CSV.');
  return { price, history, errors };
}

/** Ambil harga dari URL CSV publikasi Google Sheets. Bisa gagal karena jaringan/CORS: tampilkan pesan dan pakai input manual. */
export async function fetchPriceFromCsvUrl(url, ticker, fetchImpl = globalThis.fetch) {
  if (!/^https:\/\/docs\.google\.com\/spreadsheets\//.test(String(url))) {
    return { price: null, history: [], errors: ['URL harus link CSV publikasi Google Sheets (https://docs.google.com/spreadsheets/...).'] };
  }
  try {
    const res = await fetchImpl(url, { cache: 'no-store' });
    if (!res.ok) return { price: null, history: [], errors: [`Gagal mengambil CSV (HTTP ${res.status}).`] };
    return parsePriceCsv(await res.text(), ticker);
  } catch (e) {
    return { price: null, history: [], errors: [`Gagal mengambil CSV: ${e.message}. Isi harga manual.`] };
  }
}

/**
 * Ringkas riwayat harga (tabel Date,Close urut lama -> baru, harian/mingguan/bulanan sesuai Sheet):
 * perubahan dari baris sebelumnya, perubahan sepanjang rentang, tertinggi dan terendah.
 */
export function priceChanges(history) {
  if (!history || history.length < 2) return null;
  const closes = history.map((h) => h.close);
  const last = closes[closes.length - 1];
  return {
    from: history[0].date,
    to: history[history.length - 1].date,
    last,
    changeFromPrevious: last / closes[closes.length - 2] - 1,
    changeOverRange: last / closes[0] - 1,
    high: Math.max(...closes),
    low: Math.min(...closes),
  };
}

// ---------- Harga otomatis dari GitHub Actions ----------
// Workflow .github/workflows/prices.yml menjalankan scripts/update-prices.js secara terjadwal dan menyimpan
// prices/latest.json di branch `price-data`. Halaman web membacanya lewat raw.githubusercontent.com (mengizinkan CORS).

/** URL data harga untuk repo GitHub tertentu. */
export const autoPriceUrl = (repo) => `https://raw.githubusercontent.com/${repo}/price-data/prices/latest.json`;

/**
 * Ambil satu ticker dari isi prices/latest.json.
 * @returns {{ticker, price, time, previousClose, change, currency, source, history: {date, close}[]} | null}
 */
export function autoPriceFor(data, ticker) {
  const t = String(ticker || '').toUpperCase().replace(/^IDX:/, '').replace(/\.JK$/, '');
  const q = data?.tickers?.[t];
  if (!q || typeof q.price !== 'number') return null;
  const history = (q.history || []).map(([date, close]) => ({ date, close })).filter((h) => typeof h.close === 'number');
  return {
    ticker: t,
    price: q.price,
    time: q.time || data.updatedAt || null,
    previousClose: q.previousClose ?? null,
    change: typeof q.previousClose === 'number' && q.previousClose ? q.price / q.previousClose - 1 : null,
    currency: q.currency || 'IDR',
    source: data.source || 'otomatis',
    updatedAt: data.updatedAt || null,
    history,
  };
}

/** Unduh prices/latest.json. Mengembalikan { data, error }. */
export async function fetchAutoPrices(url, fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(`${url}${url.includes('?') ? '&' : '?'}t=${Math.floor(Date.now() / 300000)}`, { cache: 'no-store' });
    if (!res.ok) return { data: null, error: `Data harga otomatis belum tersedia (HTTP ${res.status}).` };
    return { data: await res.json(), error: null };
  } catch (e) {
    return { data: null, error: `Gagal mengambil data harga otomatis: ${e.message}` };
  }
}
