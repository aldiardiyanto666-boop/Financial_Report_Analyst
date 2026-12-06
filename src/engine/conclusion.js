// Kesimpulan dalam bahasa sehari-hari dari hasil perhitungan. Hanya merangkum angka yang sudah dihitung;
// tidak menambah penilaian di luar kriteria Graham dan skor risiko.

import { fmt } from '../format.js';
import { fairValueVerdict } from './fair-value.js';
import { actionVerdict } from './action.js';

const STRENGTH = ['cr2', 'quick1', 'ncaCover', 'capDebt', 'coverage', 'bank'];
// "Keuangan kuat" baru disimpulkan bila minimal 3 dari 6 uji kekuatan bisa dinilai dan semuanya lulus.
const MIN_STRENGTH_TESTS = 3;
const pct = (x) => `${Math.abs(x * 100).toLocaleString('id-ID', { maximumFractionDigits: 0 })}%`;

function groupVerdict(all, who) {
  const items = all.filter((c) => c.status !== 'tidak berlaku');
  if (!items.length) return { status: 'data kurang', text: `Kriteria investor ${who} tidak berlaku untuk jenis usaha ini.` };
  const fail = items.filter((c) => c.status === 'gagal');
  const na = items.filter((c) => c.status === 'data kurang');
  const pass = items.filter((c) => c.status === 'lulus');
  if (fail.length) {
    return { status: 'gagal', text: `Belum memenuhi kriteria investor ${who}: gagal di ${fail.map((c) => c.label).join('; ')}.` };
  }
  if (na.length) {
    return { status: 'data kurang', text: `Tidak ada kriteria investor ${who} yang gagal, tetapi ${na.length} dari ${items.length} uji belum bisa dinilai karena data kurang (${pass.length} lulus).` };
  }
  return { status: 'lulus', text: `Memenuhi semua ${items.length} kriteria investor ${who}.` };
}

export function buildConclusion(r) {
  const cur = r.company.currency || 'IDR';
  const name = r.company.ticker || r.company.name || 'Saham ini';
  const isFin = r.company.sector === 'financial';
  const price = r.price.value;
  const v = r.valuation;
  const m = Object.fromEntries(r.metrics.map((x) => [x.id, x.value]));
  const strengths = [];
  const weaknesses = [];
  const missing = [];

  // Kekuatan keuangan (1937)
  const g = Object.fromEntries(r.checks.graham1937.map((c) => [c.id, c]));
  const strengthChecks = STRENGTH.map((id) => g[id]).filter(Boolean);
  const sFail = strengthChecks.filter((c) => c.status === 'gagal');
  const sPass = strengthChecks.filter((c) => c.status === 'lulus');
  let financial;
  if (isFin && r.sector) financial = `Uji neraca Graham untuk perusahaan industri tidak berlaku bagi lembaga keuangan, jadi dipakai ukuran khusus sektor. ${r.sector.summary}`;
  else if (isFin) financial = 'Sebagai lembaga keuangan, uji neraca Graham untuk perusahaan industri (current ratio, modal kerja, NCAV) tidak berlaku; penilaian bertumpu pada laba, P/E, P/B, dan dividen.';
  else if (!sFail.length && sPass.length >= MIN_STRENGTH_TESTS) financial = `Keuangan kuat menurut standar Graham: ${sPass.map((c) => c.label).join('; ')}.`;
  else if (!sFail.length && sPass.length) financial = `Belum ada uji kekuatan keuangan yang gagal, tetapi baru ${sPass.length} dari ${strengthChecks.length} uji yang bisa dinilai (${sPass.map((c) => c.label).join('; ')}), jadi belum bisa disebut kuat. Lengkapi data neraca.`;
  else if (sFail.length) financial = `Keuangan belum sekuat standar Graham: ${sFail.map((c) => `${c.label} (${fmt(c.value, c.format, cur)})`).join('; ')}.`;
  else financial = 'Kekuatan keuangan belum bisa dinilai karena data neraca kurang.';
  if (!isFin && r.sector) financial += ` ${r.sector.summary}`;
  sPass.forEach((c) => strengths.push(c.label));
  sFail.forEach((c) => weaknesses.push(`${c.label}: ${fmt(c.value, c.format, cur)}`));

  // Valuasi
  let valuation;
  const refs = [];
  if (typeof v.grahamNumber.value === 'number') refs.push(['batas harga P/E × P/B 22,5', v.grahamNumber.value]);
  if (typeof v.growthValue.value === 'number') refs.push([`nilai V = EPS × (8,5 + 2g) dengan g ${String(v.growthValue.g).replace('.', ',')}%${v.growthValue.gSource ? ` (${v.growthValue.gSource})` : ''}`, v.growthValue.value]);
  if (typeof price !== 'number') {
    valuation = `Harga saham belum tersedia, jadi belum bisa dikatakan murah atau mahal.${refs.length ? ` Sebagai patokan: ${refs.map(([k, x]) => `${k} ${fmt(x, 'perShare', cur)}`).join(', ')}.` : ''}`;
    missing.push('Harga saham terkini');
  } else if (refs.length) {
    const parts = refs.map(([k, x]) => `${price <= x ? `${pct(1 - price / x)} di bawah` : `${pct(price / x - 1)} di atas`} ${k} (${fmt(x, 'perShare', cur)})`);
    const cheap = refs.every(([, x]) => price <= x);
    const dear = refs.every(([, x]) => price > x);
    valuation = `Harga ${fmt(price, 'perShare', cur)} berada ${parts.join(', dan ')}. ${cheap ? 'Menurut patokan Graham harga ini tergolong wajar sampai murah.' : dear ? 'Menurut patokan Graham harga ini tergolong mahal.' : 'Patokan Graham memberi sinyal campuran.'}`;
    if (v.bargain.value === true) strengths.push('Nilai minimal 150% dari harga (bargain menurut Bab 7)');
    if (cheap) strengths.push('Harga di bawah patokan valuasi Graham');
    if (dear) weaknesses.push('Harga di atas patokan valuasi Graham');
  } else {
    valuation = 'Valuasi belum bisa dihitung (EPS atau nilai buku tidak positif atau tidak tersedia).';
  }
  if (typeof m.ncavps === 'number' && typeof price === 'number' && m.ncavps > 0 && price < m.ncavps) {
    valuation += ` Harga bahkan di bawah NCAV per saham (${fmt(m.ncavps, 'perShare', cur)}), situasi "net-net" yang menurut Graham layak diteliti.`;
  }
  if (typeof m.pe === 'number') valuation += ` P/E ${fmt(m.pe, 'x')}, P/B ${fmt(m.pb, 'x')}.`;
  if (typeof v.earningsYieldSpread.value === 'number') {
    const pp = Math.abs(v.earningsYieldSpread.value * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 });
    valuation += ` Earnings yield ${v.earningsYieldSpread.value >= 0 ? 'lebih tinggi' : 'lebih rendah'} ${pp} poin persentase dibanding imbal hasil obligasi.`;
  }

  const defensive = groupVerdict(r.checks.defensive, 'defensive');
  const enterprising = groupVerdict(r.checks.enterprising, 'enterprising');

  const risk =
    r.risk.score == null
      ? 'Skor risiko belum bisa dihitung karena data kurang.'
      : `Skor risiko berbasis aturan ${r.risk.score}/100 (${r.risk.level}; ${r.risk.coverage}).` +
        (r.risk.altman ? ` Altman ${r.risk.altman.model.split(' ')[0]} = ${r.risk.altman.z.toLocaleString('id-ID', { maximumFractionDigits: 2 })} (zona ${r.risk.altman.zone}).` : '') +
        (r.risk.components.filter((c) => c.points != null).length < 3 ? ' Skor ini dihitung dari sedikit komponen, jadi belum bisa diandalkan.' : '');

  // Kualitas bisnis (pelengkap, bukan kriteria Graham)
  const q = r.quality;
  let quality = 'Rasio kualitas bisnis belum bisa dihitung karena data kurang.';
  if (q) {
    const pc = (x) => `${(x * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
    const xx = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 1 });
    const parts = [];
    if (typeof q.roe.value === 'number') parts.push(`ROE ${pc(q.roe.value)} (${q.roe.level})`);
    if (typeof q.roic.value === 'number') parts.push(`ROIC ${pc(q.roic.value)} (${q.roic.level})`);
    const sentences = [];
    if (parts.length) sentences.push(`Imbal hasil atas modal: ${parts.join(', ')}.`);
    const e = q.earnings;
    if (e.level !== 'data kurang') {
      const basis = e.multi ? `${xx(e.multi.ratio)}x laba bersih (gabungan ${e.multi.years[0]}-${e.multi.years.at(-1)})` : typeof e.ratio === 'number' ? `${xx(e.ratio)}x laba bersih` : null;
      sentences.push(`Kualitas laba ${e.level}${basis ? `: arus kas operasi ${basis}` : ''}. ${e.meaning}`);
    }
    const f = q.piotroski;
    if (f.score != null) sentences.push(`Piotroski F-score ${f.score} dari ${f.available} uji (${f.years[0]} vs ${f.years[1]}, ${f.level}). ${f.meaning || 'Sebagian uji belum bisa dinilai.'}`);
    if (sentences.length) quality = sentences.join(' ');
    if (q.roe.level === 'baik') strengths.push(`ROE tinggi (${pc(q.roe.value)})`);
    if (q.roe.level === 'lemah') weaknesses.push(`ROE rendah (${pc(q.roe.value)})`);
    if (q.roic.level === 'baik') strengths.push(`ROIC tinggi (${pc(q.roic.value)})`);
    if (q.roic.level === 'lemah') weaknesses.push(`ROIC rendah (${pc(q.roic.value)})`);
    if (e.level === 'baik') strengths.push('Laba didukung arus kas operasi');
    if (e.level === 'lemah') weaknesses.push('Arus kas operasi jauh di bawah laba bersih');
    if (f.level === 'baik') strengths.push(`Piotroski F-score ${f.score}/${f.available}`);
    if (f.level === 'lemah') weaknesses.push(`Piotroski F-score ${f.score}/${f.available}`);
    if (f.score == null) missing.push('Dua laporan tahunan berurutan untuk Piotroski F-score');
  }

  // Data yang kurang
  if (r.basis.method === 'ANNUALIZED') missing.push('Laporan tahunan terakhir dan periode yang sama tahun lalu (laba saat ini disetahunkan)');
  const years = r.series.filter((s) => typeof s.eps === 'number').length;
  if (years < 10) missing.push(`Riwayat laba tahunan (baru ${years} tahun, Graham memakai 10 tahun)`);
  if (r.valuation.growthValue.g == null) missing.push('Perkiraan pertumbuhan laba g untuk nilai V');

  // Judul
  let headline;
  const priceVerdict = typeof price !== 'number' ? null : refs.length && refs.every(([, x]) => price <= x) ? 'murah' : refs.length && refs.every(([, x]) => price > x) ? 'mahal' : 'campuran';
  const strong = isFin ? null : sFail.length ? false : sPass.length >= MIN_STRENGTH_TESTS ? true : null;
  if (strong === true && priceVerdict === 'murah') headline = `${name}: keuangan kuat dan harga di bawah patokan Graham.`;
  else if (strong === true && priceVerdict === 'mahal') headline = `${name}: keuangan kuat, tetapi harga di atas patokan Graham.`;
  else if (strong === false && priceVerdict === 'murah') headline = `${name}: harga di bawah patokan Graham, tetapi keuangan belum memenuhi standarnya.`;
  else if (strong === false && priceVerdict === 'mahal') headline = `${name}: keuangan belum memenuhi standar Graham dan harga di atas patokannya.`;
  else if (strong === false) headline = `${name}: keuangan belum memenuhi standar Graham.`;
  else if (strong === true) headline = `${name}: keuangan kuat menurut standar Graham.`;
  else if (priceVerdict) headline = `${name}: harga ${priceVerdict === 'campuran' ? 'memberi sinyal campuran' : `tergolong ${priceVerdict}`} menurut patokan Graham.`;
  else headline = `${name}: data belum cukup untuk kesimpulan Graham yang utuh.`;

  const verdicts = { defensive: defensive.status, enterprising: enterprising.status, price: priceVerdict, strength: strong, quality: q ? q.piotroski.level : 'data kurang' };
  const fairValue = fairValueVerdict(r, verdicts);
  return {
    headline,
    action: actionVerdict(r, verdicts, fairValue),
    fairValue,
    paragraphs: { financial, valuation, defensive: defensive.text, enterprising: enterprising.text, risk, quality },
    verdicts,
    strengths,
    weaknesses,
    missing,
    disclaimer: 'Kesimpulan dihasilkan otomatis dari kriteria Graham, skor aturan, dan rasio kualitas pelengkap. Bukan saran investasi.',
  };
}
