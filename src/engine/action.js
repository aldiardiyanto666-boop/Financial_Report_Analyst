// Satu label aksi di atas kesimpulan: Beli / Pantau / Tinggalkan, dari angka yang sudah dihitung.
// Tiga syarat Graham untuk membeli (The Intelligent Investor Bab 14, 15, 20):
//   1. Keuangan kuat     (uji kekuatan Graham 1937 / ukuran khusus sektor keuangan)
//   2. Laba positif dan stabil (tidak rugi di tahun yang tersedia, minimal 3 tahun data)
//   3. Harga <= harga beli aman (2/3 harga wajar, margin of safety sekitar sepertiga)
// Beli       = ketiga syarat terpenuhi dan tidak ada tanda bahaya.
// Tinggalkan = ada syarat 1 atau 2 yang gagal, atau tanda bahaya (rugi, risiko tinggi): harga murah pun tidak menolong.
// Pantau     = perusahaannya lolos, tetapi harga belum cukup murah (beri harga target) atau data belum lengkap.

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const rp = (x, cur) => `${cur === 'IDR' ? 'Rp ' : `${cur} `}${Math.round(x).toLocaleString('id-ID')}`;
const pc = (x) => `${Math.abs(x * 100).toLocaleString('id-ID', { maximumFractionDigits: 0 })}%`;

export const ACTIONS = {
  beli: { label: 'Beli', tone: 'lulus' },
  pantau: { label: 'Pantau', tone: 'na' },
  tinggalkan: { label: 'Tinggalkan', tone: 'gagal' },
  data: { label: 'Data belum cukup', tone: 'na' },
};

function strengthCondition(r, verdicts) {
  if (r.company?.sector === 'financial') {
    const lvl = r.sector?.level;
    return { pass: lvl === 'baik' ? true : lvl === 'lemah' ? false : null, detail: r.sector ? `ukuran khusus ${String(r.sector.label).toLowerCase()}: ${lvl}` : 'ukuran khusus sektor keuangan belum bisa dinilai' };
  }
  const g = (r.checks?.graham1937 || []).filter((c) => ['cr2', 'quick1', 'ncaCover', 'capDebt', 'coverage', 'bank'].includes(c.id));
  const fail = g.filter((c) => c.status === 'gagal');
  const pass = g.filter((c) => c.status === 'lulus');
  const s = verdicts?.strength;
  return {
    pass: s === true ? true : s === false ? false : null,
    detail: fail.length ? `gagal: ${fail.map((c) => c.label.toLowerCase()).join('; ')}` : `${pass.length} dari ${g.length} uji lulus${s == null ? ', sisanya data kurang' : ''}`,
  };
}

function earningsCondition(r) {
  const eps = r.metrics?.find((m) => m.id === 'eps')?.value;
  const years = (r.series || []).filter((s) => num(s.eps));
  const loss = years.filter((s) => s.eps <= 0).map((s) => s.year);
  if (num(eps) && eps <= 0) return { pass: false, detail: 'sedang rugi' };
  if (loss.length) return { pass: false, detail: `rugi pada ${loss.join(', ')}` };
  if (years.length >= 3) return { pass: true, detail: `laba positif ${years.length} tahun berturut-turut (${years[0].year}-${years.at(-1).year})` };
  return { pass: null, detail: `baru ${years.length} tahun data laba, butuh minimal 3` };
}

function priceCondition(f, cur) {
  if (!f || !num(f.buyBelow)) return { pass: null, detail: 'harga wajar belum bisa dihitung' };
  if (!num(f.price)) return { pass: null, detail: `harga saham belum ada; harga beli aman ${rp(f.buyBelow, cur)}` };
  return f.price <= f.buyBelow
    ? { pass: true, detail: `${rp(f.price, cur)} di bawah harga beli aman ${rp(f.buyBelow, cur)}` }
    : { pass: false, detail: `${rp(f.price, cur)} di atas harga beli aman ${rp(f.buyBelow, cur)}` };
}

/** Seberapa bisa diandalkan kesimpulan ini, dari kelengkapan data. */
export function dataConfidence(r) {
  const reasons = [];
  let points = 0;
  const years = (r.series || []).filter((s) => num(s.eps)).length;
  if (years >= 7) points += 2;
  else if (years >= 3) { points += 1; reasons.push(`riwayat laba baru ${years} tahun (ideal 7-10)`); }
  else reasons.push(`riwayat laba baru ${years} tahun`);
  const assessed = (r.checks?.graham1937 || []).filter((c) => ['cr2', 'quick1', 'ncaCover', 'capDebt', 'coverage', 'bank'].includes(c.id) && (c.status === 'lulus' || c.status === 'gagal')).length;
  if (r.company?.sector === 'financial' ? r.sector?.level && r.sector.level !== 'data kurang' : assessed >= 5) points += 2;
  else if (assessed >= 3) { points += 1; reasons.push(`baru ${assessed} dari 6 uji neraca bisa dinilai`); }
  else reasons.push('data neraca kurang lengkap');
  if (r.basis?.method === 'ANNUALIZED') reasons.push('laba disetahunkan dari laporan kurang dari 12 bulan');
  else points += 1;
  if (!num(r.price?.value)) reasons.push('harga saham belum ada');
  const level = points >= 4 && num(r.price?.value) ? 'tinggi' : points >= 2 ? 'sedang' : 'rendah';
  return { level, reasons };
}

/**
 * @param {object} r hasil analyze()
 * @param {object} verdicts conclusion.verdicts
 * @param {object} f conclusion.fairValue (fairValueVerdict)
 */
export function actionVerdict(r, verdicts, f) {
  const cur = r.company?.currency || 'IDR';
  const conditions = [
    { id: 'strength', label: 'Keuangan kuat', ...strengthCondition(r, verdicts) },
    { id: 'earnings', label: 'Laba positif dan stabil', ...earningsCondition(r) },
    { id: 'price', label: 'Harga di bawah harga beli aman', ...priceCondition(f, cur) },
  ];
  const [cs, ce, cp] = conditions;
  const blockers = f?.blockers || [];
  const confidence = dataConfidence(r);
  const target = num(f?.buyBelow) ? f.buyBelow : null;
  const dropNeeded = num(target) && num(f?.price) && f.price > target ? 1 - target / f.price : null;

  let action;
  let reason;
  if (cs.pass === false || ce.pass === false || blockers.length) {
    action = 'tinggalkan';
    const why = [...new Set([...(cs.pass === false ? ['keuangan belum memenuhi standar Graham'] : []), ...(ce.pass === false ? [ce.detail === 'sedang rugi' ? 'perusahaan sedang rugi' : `laba tidak stabil (${ce.detail})`] : []), ...blockers.filter((b) => !/rugi|keuangan belum/.test(b))])];
    reason = `Tinggalkan: ${why.join('; ')}.${cp.pass === false ? ' Harganya pun di atas harga beli aman.' : ' Menurut Graham, harga murah tidak menolong perusahaan yang bermasalah.'}`;
  } else if (cs.pass && ce.pass && cp.pass) {
    action = 'beli';
    reason = `Ketiga syarat Graham terpenuhi: keuangan kuat, laba stabil, dan harga sudah di bawah harga beli aman ${rp(target, cur)}.`;
  } else if (cs.pass && ce.pass && cp.pass === false) {
    action = 'pantau';
    reason = `Perusahaannya lolos uji Graham, tetapi harganya belum cukup murah. Pantau dan beli bila harga turun ke ${rp(target, cur)} atau lebih rendah${dropNeeded != null ? ` (perlu turun sekitar ${pc(dropNeeded)})` : ''}.`;
  } else if (cs.pass == null && ce.pass == null && cp.pass == null) {
    action = 'data';
    reason = 'Belum ada syarat yang bisa dinilai. Unggah laporan tahunan dan pastikan harga saham tersedia.';
  } else {
    action = 'pantau';
    const unknown = conditions.filter((c) => c.pass == null).map((c) => c.label.toLowerCase());
    reason = `Belum ada tanda bahaya, tetapi ${unknown.join(' dan ')} belum bisa dinilai. Lengkapi datanya sebelum memutuskan${target != null && cp.pass === false ? `; harga beli aman ${rp(target, cur)}` : ''}.`;
  }
  if (action === 'beli' && confidence.level === 'rendah') reason += ' Namun data masih sedikit, jadi anggap ini kesimpulan sementara.';
  return { action, ...ACTIONS[action], reason, conditions, target, dropNeeded, confidence, disclaimer: 'Hasil aturan dari rumus Graham, bukan saran investasi.' };
}
