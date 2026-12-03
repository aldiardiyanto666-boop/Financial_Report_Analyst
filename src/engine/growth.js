// Perkiraan g (pertumbuhan laba tahunan 7-10 tahun ke depan) untuk V = EPS × (8,5 + 2g).
//
// Graham sendiri tidak memberi rumus g; ia menekankan perkiraan yang konservatif dan memperingatkan
// bahwa pertumbuhan di atas ±7-8% per tahun sulit dipercaya (The Intelligent Investor Bab 11 dan komentar).
// Aturan di sini transparan dan sengaja hati-hati:
//   1. Ambil EPS tahunan yang tersedia (paling banyak 10 tahun terakhir).
//   2. Pertumbuhan historis: ≥ 6 tahun -> rata-rata 3 tahun awal vs 3 tahun akhir (seperti kriteria Bab 14);
//      2-5 tahun -> EPS pertama vs terakhir. Dinyatakan per tahun (CAGR).
//   3. g = 75% dari pertumbuhan historis (diskon konservatif), dibatasi 0-7%.
//   4. Laba naik-turun (lebih dari sepertiga tahun turun) -> g dipotong setengah.
//   5. Rugi di tahun terakhir atau laba awal ≤ 0 -> g = 0.
// Hasil dibulatkan ke 0,5%. Pengguna selalu bisa menggantinya.

export const AUTO_G_CAP = 7;
export const AUTO_G_HAIRCUT = 0.75;

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const roundHalf = (x) => Math.round(x * 2) / 2;

/**
 * @param {{year:number, eps?:number}[]} series deret tahunan (mis. dari annualSeries)
 * @returns {{ g: number|null, historical: number|null, years: number, from: number|null, to: number|null, method: string, notes: string[] }}
 */
export function estimateGrowth(series) {
  const pts = (series || [])
    .filter((s) => num(s.year) && num(s.eps))
    .sort((a, b) => a.year - b.year)
    .slice(-10);
  const base = { historical: null, years: pts.length, from: pts[0]?.year ?? null, to: pts.at(-1)?.year ?? null, notes: [] };
  if (pts.length < 2) {
    return { ...base, g: null, method: 'data kurang', notes: ['Butuh EPS minimal 2 tahun buku. Unggah laporan tahunan lain, atau isi g sendiri.'] };
  }
  const eps = pts.map((p) => p.eps);
  const last = eps.at(-1);
  if (last <= 0) {
    return { ...base, g: 0, method: 'rugi tahun terakhir', notes: [`EPS ${pts.at(-1).year} negatif atau nol; pertumbuhan dianggap 0%.`] };
  }
  let start;
  let end;
  let span;
  let method;
  if (pts.length >= 6) {
    start = avg(eps.slice(0, 3));
    end = avg(eps.slice(-3));
    span = pts.at(-2).year - pts[1].year;
    method = `rata-rata 3 tahun awal (${pts[0].year}-${pts[2].year}) vs 3 tahun akhir (${pts.at(-3).year}-${pts.at(-1).year})`;
  } else {
    start = eps[0];
    end = last;
    span = pts.at(-1).year - pts[0].year;
    method = `EPS ${pts[0].year} vs ${pts.at(-1).year}`;
  }
  if (start <= 0 || span <= 0) {
    return { ...base, g: 0, method, notes: ['Laba awal negatif atau nol; pertumbuhan tidak bisa dihitung, dianggap 0%.'] };
  }
  const historical = (end / start) ** (1 / span) - 1;
  const notes = [];
  let g = Math.max(0, historical * 100 * AUTO_G_HAIRCUT);
  if (historical > 0) notes.push(`Pertumbuhan historis ${(historical * 100).toFixed(1).replace('.', ',')}% per tahun, dipakai ${Math.round(AUTO_G_HAIRCUT * 100)}%-nya supaya konservatif.`);
  else notes.push(`Laba historis turun ${(Math.abs(historical) * 100).toFixed(1).replace('.', ',')}% per tahun; g dianggap 0%.`);
  let declines = 0;
  for (let i = 1; i < eps.length; i++) if (eps[i] < eps[i - 1]) declines++;
  if (eps.length >= 3 && declines > (eps.length - 1) / 3 && g > 0) {
    g /= 2;
    notes.push(`Laba turun di ${declines} dari ${eps.length - 1} tahun (naik-turun), g dipotong setengah.`);
  }
  if (g > AUTO_G_CAP) {
    notes.push(`Dibatasi ${AUTO_G_CAP}%: Graham menilai pertumbuhan di atas ±7-8% per tahun sulit dipercaya untuk jangka panjang.`);
    g = AUTO_G_CAP;
  }
  if (pts.length < 5) notes.push(`Hanya ${pts.length} tahun data; tambahkan laporan tahun lain agar perkiraan lebih andal.`);
  return { ...base, g: roundHalf(g), historical, method, notes };
}
