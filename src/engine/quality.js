// Rasio kualitas bisnis pelengkap Graham: ROE, ROIC, Piotroski F-score, dan kualitas laba (arus kas vs laba).
// Bukan dari buku Graham; sumber tiap rumus dicantumkan. Semua dihitung dari laporan yang diunggah,
// dan setiap angka disertai penjelasan dalam bahasa sehari-hari.

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const first = (...xs) => xs.find(num);
const avg2 = (a, b) => (num(a) && num(b) ? (a + b) / 2 : first(a, b));
const pctTxt = (x) => `${(x * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;

/** Tarif pajak Indonesia untuk badan usaha (UU HPP 2021), dipakai bila tarif efektif tidak bisa dihitung. */
export const DEFAULT_TAX_RATE = 0.22;

const hasBs = (p) => p && Object.keys(p.balanceSheet || {}).length > 0;
/** Neraca setahun sebelum periode ini (tanggal akhir sama, tahun sebelumnya). */
export function yearAgo(periods, p) {
  return periods.find((x) => x.endYm === p.endYm - 12 && hasBs(x)) || null;
}

const grade = (v, good, ok) => (!num(v) ? 'data kurang' : v >= good ? 'baik' : v >= ok ? 'cukup' : 'lemah');

/** ROE = laba milik induk / rata-rata ekuitas induk. */
export function returnOnEquity(netParent, equityNow, equityBefore) {
  const eq = avg2(equityNow, equityBefore);
  if (!num(netParent) || !num(eq) || eq <= 0) return null;
  return netParent / eq;
}

/** Tarif pajak efektif, dibatasi 0-50%; default 22% bila tidak bisa dihitung. */
export function effectiveTaxRate(incomeTax, pretaxIncome) {
  if (num(incomeTax) && num(pretaxIncome) && pretaxIncome > 0) return Math.min(0.5, Math.max(0, incomeTax / pretaxIncome));
  return DEFAULT_TAX_RATE;
}

/** Modal yang diinvestasikan = utang berbunga + total ekuitas - kas. */
export function investedCapital(bs, debt) {
  const eq = first(bs.totalEquity, bs.equityParent);
  if (!num(eq)) return null;
  return (num(debt) ? debt : 0) + eq - first(bs.cash, 0);
}

/** ROIC = laba usaha setelah pajak (NOPAT) / rata-rata modal yang diinvestasikan. */
export function returnOnInvestedCapital(nopat, icNow, icBefore) {
  const ic = avg2(icNow, icBefore);
  if (!num(nopat) || !num(ic) || ic <= 0) return null;
  return nopat / ic;
}

const DEBT_KEYS = ['shortTermDebt', 'currentPortionLongTermDebt', 'longTermDebt', 'leaseLiabilities'];
const debtOf = (bs) => (DEBT_KEYS.some((k) => num(bs[k])) ? DEBT_KEYS.reduce((s, k) => s + (num(bs[k]) ? bs[k] : 0), 0) : null);

/** Angka satu tahun buku untuk Piotroski. */
function fyFacts(p, before) {
  const is = p.incomeStatement;
  const cf = p.cashFlow;
  const bs = p.balanceSheet;
  const rev = is.revenue;
  const gm = num(rev) && rev > 0 && num(is.costOfRevenue) ? (rev - is.costOfRevenue) / rev : null;
  const opInc = first(is.operatingIncome, num(rev) && num(is.costOfRevenue) && num(is.operatingExpenses) ? rev - is.costOfRevenue - is.operatingExpenses : undefined);
  const om = num(rev) && rev > 0 && num(opInc) ? opInc / rev : null;
  const assetsBegin = before?.balanceSheet.totalAssets;
  return {
    year: Number(String(p.endDate).slice(0, 4)),
    label: p.label,
    ni: first(is.netIncome, is.netIncomeParent),
    cfo: cf.operatingCashFlow,
    assets: bs.totalAssets,
    assetsBegin,
    ltDebt: first(bs.longTermDebt),
    cr: num(bs.totalCurrentAssets) && num(bs.totalCurrentLiabilities) && bs.totalCurrentLiabilities > 0 ? bs.totalCurrentAssets / bs.totalCurrentLiabilities : null,
    shares: p.sharesOutstanding,
    gm,
    om,
    rev,
  };
}

/**
 * Piotroski F-score (Piotroski 2000, "Value Investing: The Use of Historical Financial Statement Information").
 * 9 uji, masing-masing 1 poin, membandingkan tahun buku terakhir (t) dengan tahun sebelumnya (t-1).
 * Aset awal tahun dipakai bila neraca 2 tahun lalu ada; bila tidak, aset akhir tahun untuk kedua tahun.
 */
export function piotroski(periods, { sector } = {}) {
  const fys = periods.filter((p) => p.months === 12 && hasBs(p)).sort((a, b) => a.endYm - b.endYm);
  let t = null;
  let t1 = null;
  for (let i = fys.length - 1; i > 0 && !t; i--) {
    const prev = fys.find((p) => p.endYm === fys[i].endYm - 12);
    if (prev) {
      t = fys[i];
      t1 = prev;
    }
  }
  const src = 'Piotroski 2000, Journal of Accounting Research';
  if (!t) {
    return { score: null, available: 0, tests: [], level: 'data kurang', source: src, note: 'Butuh 2 laporan tahunan berurutan (neraca, laba rugi, arus kas). Laporan tahunan IDX biasanya sudah memuat tahun pembanding.' };
  }
  const t2 = fys.find((p) => p.endYm === t1.endYm - 12);
  const a = fyFacts(t, t1);
  const b = fyFacts(t1, t2);
  const useBegin = num(a.assetsBegin) && num(b.assetsBegin);
  const baseA = useBegin ? a.assetsBegin : a.assets;
  const baseB = useBegin ? b.assetsBegin : b.assets;
  const ratio = (x, y) => (num(x) && num(y) && y > 0 ? x / y : null);
  const roaA = ratio(a.ni, baseA);
  const roaB = ratio(b.ni, baseB);
  const levA = num(a.ltDebt) || num(b.ltDebt) ? ratio(first(a.ltDebt, 0), a.assets) : null;
  const levB = num(a.ltDebt) || num(b.ltDebt) ? ratio(first(b.ltDebt, 0), b.assets) : null;
  const marginKind = num(a.gm) && num(b.gm) ? 'kotor' : num(a.om) && num(b.om) ? 'usaha' : null;
  const mA = marginKind === 'kotor' ? a.gm : marginKind === 'usaha' ? a.om : null;
  const mB = marginKind === 'kotor' ? b.gm : marginKind === 'usaha' ? b.om : null;
  const turnA = ratio(a.rev, baseA);
  const turnB = ratio(b.rev, baseB);
  const yrs = `${b.year} → ${a.year}`;
  const isFin = sector === 'financial';
  const tests = [];
  const add = (id, group, label, pass, detail, meaning) => tests.push({ id, group, label, pass: pass == null ? null : Boolean(pass), detail, meaning });
  const p2 = (x) => (num(x) ? pctTxt(x) : '—');
  const x2 = (x) => (num(x) ? `${x.toLocaleString('id-ID', { maximumFractionDigits: 2 })}x` : '—');

  add('roa', 'Laba', 'Laba bersih positif (ROA > 0)', num(roaA) ? roaA > 0 : null, `ROA ${a.year}: ${p2(roaA)}`, 'Perusahaan untung tahun ini.');
  add('cfo', 'Laba', 'Arus kas operasi positif', num(a.cfo) ? a.cfo > 0 : null, num(a.cfo) ? `CFO ${a.year} ${a.cfo > 0 ? 'positif' : 'negatif'}` : 'CFO tidak ada', 'Bisnis inti menghasilkan uang tunai, bukan hanya laba di atas kertas.');
  add('droa', 'Laba', 'ROA naik dari tahun lalu', num(roaA) && num(roaB) ? roaA > roaB : null, `${yrs}: ${p2(roaB)} → ${p2(roaA)}`, 'Aset dipakai makin menguntungkan.');
  add('accrual', 'Laba', 'Arus kas operasi lebih besar dari laba bersih', num(a.cfo) && num(a.ni) ? a.cfo > a.ni : null, num(a.cfo) && num(a.ni) && a.ni !== 0 ? `CFO / laba = ${x2(a.cfo / a.ni)}` : '—', 'Laba didukung uang tunai yang benar-benar masuk.');
  add('lev', 'Utang & likuiditas', 'Utang jangka panjang / aset turun', isFin ? null : num(levA) && num(levB) ? levA <= levB : null, isFin ? 'Tidak berlaku untuk sektor keuangan' : `${yrs}: ${p2(levB)} → ${p2(levA)}`, 'Ketergantungan pada utang berkurang.');
  add('cr', 'Utang & likuiditas', 'Current ratio naik', isFin ? null : num(a.cr) && num(b.cr) ? a.cr > b.cr : null, isFin ? 'Tidak berlaku untuk sektor keuangan' : `${yrs}: ${x2(b.cr)} → ${x2(a.cr)}`, 'Kemampuan membayar kewajiban jangka pendek membaik.');
  add('shares', 'Utang & likuiditas', 'Tidak menerbitkan saham baru', num(a.shares) && num(b.shares) ? a.shares <= b.shares * 1.001 : null, num(a.shares) && num(b.shares) ? `${yrs}: ${b.shares.toLocaleString('id-ID')} → ${a.shares.toLocaleString('id-ID')} lembar` : '—', 'Kepemilikan pemegang saham lama tidak diencerkan.');
  add('margin', 'Efisiensi', `Margin ${marginKind || 'kotor'} naik`, num(mA) && num(mB) ? mA > mB : null, marginKind ? `${yrs}: ${p2(mB)} → ${p2(mA)}${marginKind === 'usaha' ? ' (margin usaha, beban pokok tidak tersedia)' : ''}` : 'Butuh beban pokok atau laba usaha', 'Harga jual atau biaya membaik.');
  add('turn', 'Efisiensi', 'Perputaran aset naik (penjualan / aset)', num(turnA) && num(turnB) ? turnA > turnB : null, `${yrs}: ${x2(turnB)} → ${x2(turnA)}`, 'Setiap rupiah aset menghasilkan penjualan lebih banyak.');

  const scored = tests.filter((x) => x.pass != null);
  const score = scored.filter((x) => x.pass).length;
  const missing = tests.length - scored.length;
  const level = scored.length < 7 ? 'data kurang' : score >= 7 ? 'baik' : score >= 4 ? 'cukup' : 'lemah';
  return {
    score,
    available: scored.length,
    max: 9,
    years: [b.year, a.year],
    beginAssets: useBegin,
    tests,
    level,
    source: src,
    note:
      (missing ? `${missing} uji belum bisa dinilai (data kurang atau tidak berlaku), jadi skor dihitung dari ${scored.length} uji. ` : '') +
      (useBegin ? '' : 'ROA dan perputaran memakai aset akhir tahun karena neraca 2 tahun lalu tidak ada. ') +
      (isFin ? 'Piotroski dirancang untuk perusahaan non-keuangan; untuk bank/asuransi pakai sebagai gambaran kasar saja.' : ''),
  };
}

/**
 * Kualitas laba: arus kas operasi dibanding laba bersih (periode terakhir dan rata-rata beberapa tahun),
 * plus rasio akrual Sloan (1996) = (laba bersih - arus kas operasi) / rata-rata total aset.
 */
export function earningsQuality(periods, { latest, flows, assetsBefore }) {
  const cfo = flows.cashFlow.operatingCashFlow;
  const ni = first(flows.incomeStatement.netIncome, flows.incomeStatement.netIncomeParent);
  const ratio = num(cfo) && num(ni) && ni > 0 ? cfo / ni : null;
  const ta = avg2(latest.balanceSheet.totalAssets, assetsBefore);
  const accruals = num(cfo) && num(ni) && num(ta) && ta > 0 ? (ni - cfo) / ta : null;
  const fys = periods
    .filter((p) => p.months === 12 && num(p.cashFlow.operatingCashFlow) && num(first(p.incomeStatement.netIncome, p.incomeStatement.netIncomeParent)))
    .sort((a, b) => a.endYm - b.endYm)
    .slice(-5);
  const sumCfo = fys.reduce((s, p) => s + p.cashFlow.operatingCashFlow, 0);
  const sumNi = fys.reduce((s, p) => s + first(p.incomeStatement.netIncome, p.incomeStatement.netIncomeParent), 0);
  const multi = fys.length >= 2 && sumNi > 0 ? { years: fys.map((p) => Number(String(p.endDate).slice(0, 4))), ratio: sumCfo / sumNi } : null;
  const basisRatio = multi ? multi.ratio : ratio;
  let level = grade(basisRatio, 1, 0.8);
  if (num(ni) && ni <= 0) level = num(cfo) && cfo > 0 ? 'cukup' : 'lemah';
  return {
    cfo: num(cfo) ? cfo : null,
    netIncome: num(ni) ? ni : null,
    ratio,
    multi,
    accruals,
    level: num(cfo) && num(ni) ? level : 'data kurang',
    source: 'Sloan 1996, The Accounting Review (rasio akrual); Piotroski 2000 (CFO > laba)',
  };
}

const ROE_TEXT = {
  baik: 'Tinggi: setiap Rp100 modal pemegang saham menghasilkan laba Rp15 atau lebih per tahun.',
  cukup: 'Wajar: sedikit di atas imbal hasil obligasi pemerintah, tetapi belum istimewa.',
  lemah: 'Rendah: modal pemegang saham menghasilkan laba kecil, bahkan bisa kalah dari menyimpan uang di obligasi.',
};
const ROIC_TEXT = {
  baik: 'Tinggi: bisnis menghasilkan imbal hasil besar atas seluruh modal yang ditanam (utang + ekuitas), tanda keunggulan bersaing.',
  cukup: 'Wajar: kira-kira menutup biaya modal.',
  lemah: 'Rendah: imbal hasil atas modal yang ditanam kemungkinan di bawah biaya modal (bunga utang dan harapan pemegang saham).',
};
const EQ_TEXT = {
  baik: 'Laba didukung penuh oleh uang tunai yang masuk dari operasi.',
  cukup: 'Sebagian besar laba berupa uang tunai, tetapi ada selisih yang perlu dicek (piutang atau persediaan naik?).',
  lemah: 'Laba jauh lebih besar dari uang tunai yang masuk. Cek apakah piutang atau persediaan menumpuk, atau ada laba non-tunai (revaluasi, penjualan aset).',
};

/** Hitung semua rasio kualitas dari dokumen yang sudah digabung. */
export function qualityRatios({ periods, latest, flows, derived: d, sector }) {
  const is = flows.incomeStatement;
  const bs = latest.balanceSheet;
  const before = yearAgo(periods, latest);
  const bsB = before?.balanceSheet || {};
  const isFin = sector === 'financial';

  // ROE
  const roeV = returnOnEquity(d.netParent, bs.equityParent, bsB.equityParent);
  const roeLevel = num(roeV) ? grade(roeV, 0.15, 0.08) : 'data kurang';
  const roe = {
    value: roeV,
    level: roeLevel,
    formula: 'Laba milik induk / rata-rata ekuitas induk (awal dan akhir tahun)',
    detail: num(roeV) ? (num(bsB.equityParent) ? `Rata-rata ekuitas ${before.label} dan ${latest.label}` : `Ekuitas akhir ${latest.label} saja (neraca setahun sebelumnya tidak ada)`) : num(bs.equityParent) && bs.equityParent <= 0 ? 'Ekuitas negatif: ROE tidak bermakna' : 'Butuh laba dan ekuitas induk',
    meaning: num(roeV) ? ROE_TEXT[roeLevel] : null,
    threshold: '≥ 15% baik · 8-15% cukup · < 8% lemah',
    source: 'DuPont; Buffett, surat pemegang saham Berkshire 1979',
  };

  // ROIC
  const ebit = first(d.operatingIncome, num(is.pretaxIncome) && num(is.interestExpense) ? is.pretaxIncome + is.interestExpense : undefined);
  const tax = effectiveTaxRate(is.incomeTax, is.pretaxIncome);
  const nopat = num(ebit) ? ebit * (1 - tax) : null;
  const icNow = investedCapital(bs, d.debt);
  const icBefore = before ? investedCapital(bsB, debtOf(bsB)) : null;
  const roicV = isFin ? null : returnOnInvestedCapital(nopat, icNow, icBefore);
  const roicLevel = num(roicV) ? grade(roicV, 0.15, 0.08) : 'data kurang';
  const roic = {
    value: roicV,
    level: roicLevel,
    formula: 'Laba usaha × (1 - pajak) / rata-rata (utang berbunga + ekuitas - kas)',
    detail: isFin
      ? 'Tidak berlaku untuk sektor keuangan (simpanan nasabah bukan modal yang ditanam); pakai ROE.'
      : num(roicV)
        ? `Pajak ${pctTxt(tax)}${num(is.incomeTax) && num(is.pretaxIncome) && is.pretaxIncome > 0 ? ' (tarif efektif)' : ' (tarif umum, beban pajak tidak tersedia)'}; ${num(icBefore) ? `rata-rata ${before.label} dan ${latest.label}` : `modal akhir ${latest.label} saja`}`
        : 'Butuh laba usaha (atau laba sebelum pajak + beban bunga) dan ekuitas',
    meaning: num(roicV) ? ROIC_TEXT[roicLevel] : null,
    threshold: '≥ 15% baik · 8-15% cukup · < 8% lemah',
    source: 'McKinsey, Valuation (Koller dkk.); Greenblatt 2005 (return on capital)',
  };

  const eq = earningsQuality(periods, { latest, flows, assetsBefore: bsB.totalAssets });
  eq.meaning = eq.level === 'data kurang' ? null : num(eq.netIncome) && eq.netIncome <= 0 ? (num(eq.cfo) && eq.cfo > 0 ? 'Rugi di atas kertas, tetapi operasi tetap menghasilkan uang tunai.' : 'Rugi dan arus kas operasi juga negatif: bisnis sedang membakar uang.') : EQ_TEXT[eq.level];
  eq.threshold = 'Arus kas operasi / laba: ≥ 1 baik · 0,8-1 cukup · < 0,8 lemah';
  eq.formula = 'Arus kas operasi / laba bersih; rasio akrual = (laba - arus kas operasi) / rata-rata aset';

  const f = piotroski(periods, { sector });
  f.meaning =
    f.level === 'baik'
      ? 'Kondisi fundamental membaik di banyak sisi sekaligus (laba, arus kas, utang, efisiensi).'
      : f.level === 'cukup'
        ? 'Campuran: sebagian membaik, sebagian memburuk dibanding tahun lalu.'
        : f.level === 'lemah'
          ? 'Banyak sisi fundamental memburuk dibanding tahun lalu; hati-hati walau harganya terlihat murah.'
          : null;
  f.threshold = '7-9 baik · 4-6 cukup · 0-3 lemah';

  return { roe, roic, earnings: eq, piotroski: f, isFinancial: isFin };
}
