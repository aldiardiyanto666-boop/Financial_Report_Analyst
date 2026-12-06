// Harga sekarang vs harga wajar, dalam satu keterangan yang gamblang.
// Harga wajar = patokan Graham yang paling hati-hati (terendah) dari:
//   V = EPS × (8,5 + 2g)            The Intelligent Investor Bab 11, hlm. PDF 262
//   √(22,5 × EPS × nilai buku)      batas P/E × P/B ≤ 22,5, Bab 14, hlm. PDF 306-307
// Harga beli aman = 2/3 harga wajar: Graham menyebut saham "bargain" bila nilainya ≥ 150% harga (Bab 7, hlm. PDF 160),
// yaitu ada margin of safety sekitar sepertiga (Bab 20).
// Harga murah saja tidak cukup: perusahaan yang rugi, keuangannya lemah, atau risikonya tinggi bisa murah karena memang bermasalah.

const num = (x) => typeof x === 'number' && Number.isFinite(x);
export const SAFETY = 2 / 3;

export const FAIR_STATUS = {
  beli: { label: 'Layak dipertimbangkan untuk dibeli', tone: 'lulus' },
  diskon: { label: 'Lebih murah dari harga wajar, tetapi diskonnya belum cukup aman', tone: 'na' },
  jebakan: { label: 'Lebih murah dari harga wajar, tetapi belum direkomendasikan', tone: 'gagal' },
  mahal: { label: 'Di atas harga wajar: sebaiknya tunggu dulu', tone: 'gagal' },
  na: { label: 'Harga wajar belum bisa dihitung', tone: 'na' },
};

/** Alasan yang membuat harga murah tidak direkomendasikan (blockers) dan catatan yang perlu diperhatikan (notes). */
function quality(r, verdicts) {
  const blockers = [];
  const notes = [];
  const eps = r.metrics?.find((m) => m.id === 'eps')?.value;
  if (num(eps) && eps <= 0) blockers.push('perusahaan sedang rugi');
  const recent = (r.series || []).filter((s) => num(s.eps)).slice(-5);
  const loss = recent.filter((s) => s.eps <= 0).map((s) => s.year);
  if (loss.length && !(num(eps) && eps <= 0)) blockers.push(`pernah rugi dalam 5 tahun terakhir (${loss.join(', ')})`);
  if (r.company?.sector === 'financial') {
    if (r.sector?.level === 'lemah') blockers.push(`ukuran khusus ${String(r.sector.label).toLowerCase()} lemah`);
  } else if (verdicts?.strength === false) blockers.push('keuangan belum memenuhi standar Graham');
  if (r.sector && r.company?.sector !== 'financial' && r.sector.level === 'lemah') blockers.push(`ukuran khusus ${String(r.sector.label).toLowerCase()} lemah`);
  if (r.risk?.level === 'tinggi') blockers.push(`skor risiko tinggi (${r.risk.score}/100)`);
  const q = r.quality;
  if (q?.piotroski?.level === 'lemah') notes.push(`Piotroski F-score rendah (${q.piotroski.score}/${q.piotroski.available}), fundamental memburuk`);
  if (q?.earnings?.level === 'lemah') notes.push('laba belum didukung arus kas operasi');
  if (r.valuation?.growthValue?.g > 8) notes.push('perkiraan pertumbuhan g di atas 8%, nilai V bisa terlalu optimistis');
  return { blockers, notes };
}

/**
 * @param {object} r hasil analyze()
 * @param {object} [verdicts] conclusion.verdicts (untuk kekuatan keuangan)
 */
export function fairValueVerdict(r, verdicts) {
  const v = r.valuation || {};
  const price = r.price?.value;
  const refs = [];
  if (num(v.growthValue?.value) && v.growthValue.value > 0) refs.push({ id: 'growthValue', label: `V = EPS × (8,5 + 2g), g ${String(v.growthValue.g).replace('.', ',')}%`, value: v.growthValue.value });
  if (num(v.grahamNumber?.value) && v.grahamNumber.value > 0) refs.push({ id: 'grahamNumber', label: '√(22,5 × EPS × nilai buku per saham)', value: v.grahamNumber.value });
  const { blockers, notes } = quality(r, verdicts);
  const base = { price: num(price) ? price : null, refs, blockers, notes, source: 'The Intelligent Investor Bab 7, 11, 14, 20' };
  if (!refs.length) {
    const why = blockers.includes('perusahaan sedang rugi') ? 'Perusahaan sedang rugi, jadi rumus Graham tidak memberi harga wajar. Sebaiknya jangan dulu.' : 'Butuh EPS dan nilai buku per saham yang positif.';
    const status = blockers.includes('perusahaan sedang rugi') ? 'jebakan' : 'na';
    return { ...base, status, ...FAIR_STATUS[status], fairValue: null, buyBelow: null, diff: null, upside: null, text: why };
  }
  const pick = refs.reduce((a, b) => (b.value < a.value ? b : a));
  const fairValue = pick.value;
  const buyBelow = fairValue * SAFETY;
  const out = { ...base, fairValue, method: pick.label, methodId: pick.id, buyBelow };
  if (!num(price)) return { ...out, status: 'na', ...FAIR_STATUS.na, diff: null, upside: null, text: 'Harga saham belum tersedia.' };
  const diff = price / fairValue - 1; // negatif = diskon
  const upside = fairValue / price - 1;
  let status;
  if (price >= fairValue) status = 'mahal';
  else if (blockers.length) status = 'jebakan';
  else if (price <= buyBelow) status = 'beli';
  else status = 'diskon';
  return { ...out, status, ...FAIR_STATUS[status], diff, upside, text: explain(status, { price, fairValue, buyBelow, diff, upside, blockers, notes }) };
}

const rp = (x) => `Rp ${Math.round(x).toLocaleString('id-ID')}`;
const pc = (x) => `${Math.abs(x * 100).toLocaleString('id-ID', { maximumFractionDigits: 0 })}%`;

function explain(status, { price, fairValue, buyBelow, diff, upside, blockers, notes }) {
  const note = notes.length ? ` Catatan: ${notes.join('; ')}.` : '';
  if (status === 'beli')
    return `Harga ${rp(price)} lebih murah ${pc(diff)} dari harga wajar ${rp(fairValue)}, dan sudah di bawah harga beli aman ${rp(buyBelow)}. Keuangan tidak menunjukkan tanda bahaya menurut uji yang tersedia. Bila harga kembali ke harga wajar, potensi kenaikannya sekitar ${pc(upside)}.${note}`;
  if (status === 'diskon')
    return `Harga ${rp(price)} lebih murah ${pc(diff)} dari harga wajar ${rp(fairValue)}, tetapi Graham meminta diskon sekitar sepertiga sebagai bantalan bila perkiraan meleset. Harga beli aman: ${rp(buyBelow)} atau lebih rendah. Potensi kenaikan ke harga wajar sekitar ${pc(upside)}.${note}`;
  if (status === 'jebakan')
    return `Harga ${rp(price)} lebih murah ${pc(diff)} dari harga wajar ${rp(fairValue)}, tetapi belum direkomendasikan karena ${blockers.join('; ')}. Harga murah bisa jadi cerminan masalah itu.${note}`;
  return `Harga ${rp(price)} lebih mahal ${pc(diff)} dari harga wajar ${rp(fairValue)}. Menurut Graham, membeli di atas nilai berarti tidak ada margin of safety. Harga beli aman: ${rp(buyBelow)} atau lebih rendah.${note}`;
}

export const SHORT_LABEL = { beli: 'layak dibeli', diskon: 'diskon tipis', jebakan: 'belum disarankan', mahal: 'mahal', na: '—' };

/**
 * Versi ringkas untuk Screener (data Yahoo ±4 tahun, tanpa g): harga wajar = √(22,5 × EPS × nilai buku per saham).
 * @param {object} m screenMetrics()
 */
export function screenFairValue(m) {
  const fair = num(m.grahamNumber) && m.grahamNumber > 0 ? m.grahamNumber : null;
  if (fair == null || !num(m.price)) return { status: num(m.eps) && m.eps <= 0 ? 'jebakan' : 'na', fairValue: fair, diff: null, buyBelow: fair == null ? null : fair * SAFETY };
  const diff = m.price / fair - 1;
  const blocked = m.lossYears > 0 || (num(m.roe) && m.roe < 0); // rugi di salah satu tahun, atau laba tahun buku terakhir negatif
  const status = m.price >= fair ? 'mahal' : blocked ? 'jebakan' : m.price <= fair * SAFETY ? 'beli' : 'diskon';
  return { status, fairValue: fair, diff, buyBelow: fair * SAFETY };
}
