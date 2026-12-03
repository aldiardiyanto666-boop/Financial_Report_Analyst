// Aturan analisis khusus sektor. Uji neraca Graham (current ratio, modal kerja, NCAV) dirancang untuk
// perusahaan industri; untuk bank, asuransi, pembiayaan, dan properti dipakai ukuran yang lazim di sektor itu.
// Patokan bersumber dari regulator Indonesia (BI/OJK) atau kebiasaan analis; selalu dicantumkan.

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const first = (...xs) => xs.find(num);
const avg2 = (a, b) => (num(a) && num(b) ? (a + b) / 2 : first(a, b));
const ratio = (a, b) => (num(a) && num(b) && b !== 0 ? a / b : null);

export const SUBSECTORS = {
  bank: 'Bank',
  insurance: 'Asuransi',
  multifinance: 'Pembiayaan (multifinance)',
  securities: 'Sekuritas',
  property: 'Properti & real estat',
};

/** Tentukan jenis usaha untuk aturan khusus: dari company.subsector, atau perkiraan dari isi neraca. */
export function detectSubsector(company, bs = {}) {
  if (company?.subsector && SUBSECTORS[company.subsector]) return company.subsector;
  if (company?.sector === 'financial') {
    if (num(bs.customerDeposits) && bs.customerDeposits > 0) return 'bank';
    return 'financial';
  }
  if (num(bs.realEstateAssets) && num(bs.totalAssets) && bs.realEstateAssets / bs.totalAssets > 0.3) return 'property';
  return null;
}

/** Tingkat untuk nilai: higher = makin besar makin baik; band = baik di dalam rentang. */
function level(v, { good, ok, higher = true, band }) {
  if (!num(v)) return 'data kurang';
  if (band) {
    if (v >= band[0] && v <= band[1]) return 'baik';
    if (v >= band[2] && v <= band[3]) return 'cukup';
    return 'lemah';
  }
  if (higher) return v >= good ? 'baik' : v >= ok ? 'cukup' : 'lemah';
  return v <= good ? 'baik' : v <= ok ? 'cukup' : 'lemah';
}

const show = (m) => (m.format === 'pct' ? `${(m.value * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` : `${m.value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}x`);

/**
 * @param {{ company, latest, before, flows, derived, opts }} ctx
 *   latest/before: periode neraca terakhir dan setahun sebelumnya (bisa null); flows: basis setahun (TTM/FY)
 *   opts.bankCarPct / opts.bankNplPct: angka CAR dan NPL dari laporan tahunan (isian pengguna, opsional)
 */
export function sectorAnalysis({ company, latest, before, flows, derived: d, opts = {} }) {
  const bs = latest?.balanceSheet || {};
  const bb = before?.balanceSheet || {};
  const is = flows?.incomeStatement || {};
  const type = detectSubsector(company, bs);
  if (!type) return null;
  const metrics = [];
  const add = (id, label, value, format, lv, threshold, meaning, source) => metrics.push({ id, label, value: num(value) ? value : null, format, level: lv, threshold, meaning, source });
  const ni = first(is.netIncome, d?.netParent);
  const assetsAvg = avg2(bs.totalAssets, bb.totalAssets);
  const equity = first(bs.totalEquity, bs.equityParent);
  const roa = ratio(ni, assetsAvg);
  const eqAssets = ratio(equity, bs.totalAssets);
  const basisNote = num(bb.totalAssets) ? 'rata-rata awal dan akhir tahun' : 'akhir periode';

  if (type === 'bank') {
    const ldr = ratio(bs.grossLoans, bs.customerDeposits);
    add('ldr', 'Loan to deposit ratio (LDR)', ldr, 'pct', level(ldr, { band: [0.75, 0.92, 0.6, 1.0] }), 'sehat 75-92%; 60-100% masih wajar', 'Berapa bagian dana nasabah yang disalurkan jadi kredit. Terlalu tinggi: likuiditas ketat. Terlalu rendah: dana menganggur.', 'Bank Indonesia (rentang LDR/RIM)');
    const coc = ratio(is.creditLossExpense, avg2(bs.grossLoans, bb.grossLoans));
    add('costOfCredit', 'Biaya kredit (beban penurunan nilai / kredit)', coc, 'pct', level(coc, { good: 0.01, ok: 0.025, higher: false }), 'baik ≤ 1%, ≤ 2,5% cukup', 'Bagian kredit yang dicadangkan karena berisiko macet tahun ini. Makin rendah makin bersih kualitas kreditnya.', 'Kebiasaan analis perbankan');
    const cover = ratio(bs.loanLossAllowance, bs.grossLoans);
    add('reserve', 'Cadangan kerugian / kredit', cover, 'pct', num(cover) ? 'info' : 'data kurang', 'dibandingkan dengan NPL: cadangan > NPL berarti bantalan cukup', 'Bantalan yang sudah disiapkan untuk kredit bermasalah.', 'Laporan posisi keuangan');
    const nii = num(is.interestIncome) && num(is.interestExpense) ? is.interestIncome - is.interestExpense : null;
    const niiA = ratio(nii, assetsAvg);
    add('niiAssets', 'Pendapatan bunga bersih / aset (pendekatan NIM)', niiA, 'pct', level(niiA, { good: 0.04, ok: 0.03 }), 'baik ≥ 4%, 3-4% cukup', 'Selisih bunga yang diterima dan dibayar dibanding aset. Tanda kemampuan bank menghasilkan pendapatan inti.', `Laba rugi; aset ${basisNote}`);
    add('roa', 'ROA (laba / total aset)', roa, 'pct', level(roa, { good: 0.015, ok: 0.005 }), 'sehat > 1,5%', 'Laba yang dihasilkan dari setiap rupiah aset bank.', 'SE BI 13/24/DPNP/2011 (penilaian kesehatan bank)');
    add('eqAssets', 'Ekuitas / total aset (pendekatan kecukupan modal)', eqAssets, 'pct', level(eqAssets, { good: 0.12, ok: 0.08 }), 'baik ≥ 12%, 8-12% cukup', 'Bantalan modal sendiri. CAR resmi (memakai aset tertimbang risiko) ada di laporan tahunan; isi di pengaturan lanjutan bila ingin dinilai.', 'Pendekatan; CAR resmi lebih tepat');
    const car = num(Number(opts.bankCarPct)) && opts.bankCarPct !== '' ? Number(opts.bankCarPct) / 100 : null;
    add('car', 'CAR (isian Anda dari laporan tahunan)', car, 'pct', num(car) ? level(car, { good: 0.15, ok: 0.1 }) : 'data kurang', 'minimum OJK 8% + bantalan; baik ≥ 15%', 'Rasio kecukupan modal terhadap aset berisiko.', 'POJK 11/POJK.03/2016');
    const npl = num(Number(opts.bankNplPct)) && opts.bankNplPct !== '' ? Number(opts.bankNplPct) / 100 : null;
    add('npl', 'NPL gross (isian Anda dari laporan tahunan)', npl, 'pct', num(npl) ? level(npl, { good: 0.02, ok: 0.05, higher: false }) : 'data kurang', 'batas OJK 5%; baik ≤ 2%', 'Bagian kredit yang macet atau bermasalah.', 'POJK 15/POJK.03/2017');
  } else if (type === 'insurance') {
    const cr = ratio(is.insuranceClaims, is.insurancePremiums);
    add('claims', 'Rasio klaim (klaim / premi)', cr, 'pct', level(cr, { good: 0.6, ok: 0.8, higher: false }), 'baik ≤ 60%, ≤ 80% cukup', 'Berapa bagian premi yang habis untuk membayar klaim. Makin rendah makin besar ruang laba dari underwriting.', 'Kebiasaan analis asuransi');
    add('roa', 'ROA (laba / total aset)', roa, 'pct', level(roa, { good: 0.02, ok: 0.01 }), 'baik ≥ 2%', 'Laba dari setiap rupiah aset (sebagian besar investasi dana premi).', `Laba rugi; aset ${basisNote}`);
    add('eqAssets', 'Ekuitas / total aset', eqAssets, 'pct', level(eqAssets, { good: 0.2, ok: 0.1 }), 'baik ≥ 20%, 10-20% cukup', 'Bantalan modal terhadap kewajiban kepada pemegang polis. RBC resmi ada di laporan tahunan (minimum OJK 120%).', 'Pendekatan; RBC resmi lebih tepat (POJK 71/2016)');
  } else if (type === 'multifinance' || type === 'securities' || type === 'financial') {
    add('roa', 'ROA (laba / total aset)', roa, 'pct', level(roa, { good: 0.02, ok: 0.01 }), 'baik ≥ 2%', 'Laba dari setiap rupiah aset.', `Laba rugi; aset ${basisNote}`);
    add('eqAssets', 'Ekuitas / total aset', eqAssets, 'pct', level(eqAssets, { good: 0.2, ok: 0.1 }), 'baik ≥ 20%, 10-20% cukup', 'Bantalan modal sendiri.', 'Laporan posisi keuangan');
    if (type === 'multifinance') {
      const gearing = ratio(d?.debt ?? (num(bs.totalLiabilities) ? bs.totalLiabilities : null), equity);
      add('gearing', 'Gearing ratio (utang / ekuitas)', gearing, 'x', level(gearing, { good: 4, ok: 7, higher: false }), 'batas OJK 10x; baik ≤ 4x', 'Berapa kali modal sendiri dilipatgandakan dengan utang untuk disalurkan sebagai pembiayaan.', 'POJK 35/POJK.05/2018');
      const coc = ratio(is.creditLossExpense, avg2(bs.grossLoans, bb.grossLoans));
      if (num(coc)) add('costOfCredit', 'Biaya kredit', coc, 'pct', level(coc, { good: 0.02, ok: 0.04, higher: false }), 'baik ≤ 2%', 'Bagian piutang pembiayaan yang dicadangkan karena berisiko macet.', 'Kebiasaan analis');
    }
  } else if (type === 'property') {
    const de = ratio(d?.debt, bs.equityParent);
    add('de', 'Utang berbunga / ekuitas', de, 'x', level(de, { good: 0.5, ok: 1, higher: false }), 'baik ≤ 0,5x, ≤ 1x cukup', 'Pengembang properti butuh modal besar dan arus kasnya tidak rata; utang tinggi berbahaya saat penjualan melambat.', 'Graham & Meredith 1937, hlm. 86-87 (struktur modal)');
    const icr = ratio(num(is.pretaxIncome) && num(is.interestExpense) ? is.pretaxIncome + is.interestExpense : null, is.interestExpense);
    add('icr', 'Laba sebelum bunga dan pajak / beban bunga', icr, 'x', level(icr, { good: 3, ok: 1.5 }), 'baik ≥ 3x', 'Berapa kali laba menutup bunga utang.', 'The Intelligent Investor Bab 11');
    const reShare = ratio(bs.realEstateAssets, bs.totalAssets);
    add('reShare', 'Aset real estat / total aset', reShare, 'pct', num(reShare) ? 'info' : 'data kurang', 'informasi', 'Porsi tanah dan persediaan properti. Nilai tercatatnya biaya perolehan, sering jauh di bawah nilai pasar (landbank), jadi P/B rendah lazim di sektor ini.', 'Laporan posisi keuangan');
    add('roa', 'ROA (laba / total aset)', roa, 'pct', level(roa, { good: 0.05, ok: 0.02 }), 'baik ≥ 5%', 'Laba dari setiap rupiah aset.', `Laba rugi; aset ${basisNote}`);
  }

  const scored = metrics.filter((m) => m.level === 'baik' || m.level === 'cukup' || m.level === 'lemah');
  const good = scored.filter((m) => m.level === 'baik');
  const weak = scored.filter((m) => m.level === 'lemah');
  const name = type === 'financial' ? 'Lembaga keuangan' : SUBSECTORS[type];
  const intro =
    type === 'property'
      ? 'Untuk properti, uji Graham tetap dihitung, tetapi persediaan (tanah, rumah) baru menjadi kas dalam beberapa tahun, jadi current ratio terlihat lebih baik dari kenyataannya. Ukuran berikut lebih tepat.'
      : 'Uji neraca Graham untuk perusahaan industri (current ratio, modal kerja, NCAV) tidak berlaku bagi lembaga keuangan. Dipakai ukuran yang lazim di sektornya.';
  let summary = `${name}: `;
  if (!scored.length) summary += 'ukuran khusus sektor belum bisa dihitung karena data kurang.';
  else {
    summary += `${good.length} dari ${scored.length} ukuran khusus sektor baik`;
    summary += weak.length ? `, perlu perhatian: ${weak.map((m) => `${m.label.split(' (')[0]} ${show(m)}`).join('; ')}.` : '.';
  }
  return { type, label: name, intro, metrics, summary, level: !scored.length ? 'data kurang' : weak.length ? (weak.length > good.length ? 'lemah' : 'cukup') : good.length === scored.length ? 'baik' : 'cukup' };
}
