// Menyusun laporan analisis Graham dari dokumen yang sudah dinormalisasi dan digabung.

import * as F from './formulas.js';
import { annualBasis } from './periods.js';
import { riskScore } from './risk.js';
import { estimateGrowth } from './growth.js';
import { qualityRatios, yearAgo } from './quality.js';
import { sectorAnalysis } from './sector-rules.js';

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const first = (...xs) => xs.find(num);
const sumAvail = (...xs) => (xs.some(num) ? xs.reduce((s, x) => s + (num(x) ? x : 0), 0) : null);
const avg = (xs) => (xs.length && xs.every(num) ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const yearOf = (p) => Number(String(p.endDate).slice(0, 4));

const SRC = {
  IFS: (p) => `Graham & Meredith 1937, hlm. ${p}`,
  II: (bab, p) => `The Intelligent Investor Bab ${bab}, hlm. PDF ${p}`,
};

/** Angka per periode yang diturunkan dari neraca + arus setahun. */
export function derive(period, flows, sharesFallback) {
  const is = flows.incomeStatement;
  const cf = flows.cashFlow;
  const bs = period.balanceSheet;
  const shares = first(period.sharesOutstanding, sharesFallback);
  const netParent = first(is.netIncomeParent, is.netIncome);
  const prefDiv = first(is.preferredDividends, 0);
  const adjustedNet = num(netParent) ? netParent - first(is.nonRecurringItems, 0) : null;
  const operatingIncome = first(
    is.operatingIncome,
    num(is.revenue) && num(is.costOfRevenue) && num(is.operatingExpenses) ? is.revenue - is.costOfRevenue - is.operatingExpenses : undefined,
  );
  const depreciation = first(is.depreciationAmortization, cf.depreciationAmortization);
  const fixedCharges = first(is.interestExpense);
  // Neraca lengkap tanpa satu pun pos utang berbunga = perusahaan tanpa utang berbunga (0), bukan "data kurang".
  const debt = sumAvail(bs.shortTermDebt, bs.currentPortionLongTermDebt, bs.longTermDebt, bs.leaseLiabilities) ?? (num(bs.totalLiabilities) ? 0 : null);
  const prefCarrying = first(bs.preferredStockCarrying, 0);
  const prefLiq = first(bs.preferredLiquidationValue, bs.preferredStockCarrying, 0);
  const commonEquity = num(bs.equityParent) ? bs.equityParent - prefCarrying : null;
  const tangibleCommon = F.tangibleCommonEquity({
    equityParent: bs.equityParent,
    intangibleAssets: first(bs.intangibleAssets, 0),
    deferredCharges: first(bs.deferredCharges, 0),
    preferredLiquidationValue: prefLiq,
    preferredDividendArrears: first(bs.preferredDividendArrears, 0),
  });
  const bookCommon = num(bs.equityParent) ? bs.equityParent - prefLiq - first(bs.preferredDividendArrears, 0) : null;
  const ncav = F.ncav({ ...bs, preferredLiquidationValue: prefLiq });
  const wc = F.workingCapital(bs.totalCurrentAssets, bs.totalCurrentLiabilities);
  const eps = num(adjustedNet) && num(shares) && shares > 0 ? (adjustedNet - prefDiv) / shares : null;
  const dividendsTotal = num(cf.dividendsPaid) ? cf.dividendsPaid + prefDiv : null;
  const dps = first(flows.dividendsPerShare, num(cf.dividendsPaid) && num(shares) && shares > 0 ? cf.dividendsPaid / shares : undefined);
  return {
    shares,
    netParent,
    adjustedNet,
    prefDiv,
    operatingIncome,
    depreciation,
    fixedCharges,
    debt,
    prefCarrying,
    prefLiq,
    commonEquity,
    tangibleCommon,
    bookCommon,
    ncav,
    wc,
    eps,
    dps,
    dividendsTotal,
    totalCapital: num(debt) && num(bs.equityParent) ? debt + bs.equityParent : null,
    incomeBeforeInterest: num(is.pretaxIncome) && num(fixedCharges) ? is.pretaxIncome + fixedCharges : null,
  };
}

/** Deret tahunan (FY dari periods + historicalSummary) untuk kriteria multi-tahun. */
export function annualSeries(doc) {
  const byYear = new Map();
  for (const h of doc.history) byYear.set(h.year, { year: h.year, ...h, origin: 'ringkasan' });
  for (const p of doc.periods.filter((x) => x.months === 12)) {
    const basis = annualBasis(doc.periods, p);
    const d = derive(p, basis.flows, undefined);
    const is = basis.flows.incomeStatement;
    const prev = byYear.get(yearOf(p)) || {};
    byYear.set(yearOf(p), {
      ...prev,
      year: yearOf(p),
      eps: first(d.eps, p.incomeStatement.eps, prev.eps),
      dividendsPerShare: first(d.dps, prev.dividendsPerShare),
      revenue: first(is.revenue, prev.revenue),
      netIncomeParent: first(d.netParent, prev.netIncomeParent),
      pretaxIncome: first(is.pretaxIncome, prev.pretaxIncome),
      interestExpense: first(is.interestExpense, prev.interestExpense),
      origin: 'laporan',
    });
  }
  return [...byYear.values()].sort((a, b) => a.year - b.year);
}

/** n tahun terakhir yang berurutan (tanpa lubang). */
function lastContiguous(series, n) {
  const out = [];
  for (let i = series.length - 1; i >= 0 && out.length < n; i--) {
    if (out.length && series[i].year !== out[0].year - 1) break;
    out.unshift(series[i]);
  }
  return out;
}

const CHECK_FORMAT = { capDebt: 'pct', capCommon: 'pct', depreciation: 'pct', growth: 'pct', debt110: 'pct', ltDebt: 'money', size: 'money', someDiv: 'perShare' };

function check(id, label, { value = null, pass = null, na = false, threshold, source, note }) {
  const status = pass === true ? 'lulus' : pass === false ? 'gagal' : na ? 'tidak berlaku' : 'data kurang';
  return { id, label, value, format: CHECK_FORMAT[id] || 'x', status, threshold, source, note };
}

/** Patokan ukuran default (Rupiah): $100 juta tahun 1972 [II Bab 14 hlm. 306] x inflasi AS ±8 kali (CPI 1972-2026) x kurs ±Rp18.400 (Des 2026) ≈ Rp 15 triliun. */
export const DEFAULT_MIN_REVENUE_IDR = 15e12;

function pickLatest(periods) {
  const withBs = periods.filter((p) => Object.keys(p.balanceSheet).length > 0);
  const pool = withBs.length ? withBs : periods;
  return [...pool].sort((a, b) => b.endYm - a.endYm || b.months - a.months)[0];
}

/**
 * @param {object} doc hasil mergeDocuments(...).doc
 * @param {object} opts { price, priceDate, priceSource, growthRatePct, bondYieldPct, aaaYieldPct, minRevenueForSize }
 */
export function analyze(doc, opts = {}) {
  const warnings = [];
  const a = { ...doc.assumptions, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined && v !== null && v !== '')) };
  const price = first(Number(a.price), Number(doc.market.price));
  const sector = doc.company.sector || 'industrial';
  if (!doc.periods.length) throw new Error('Tidak ada periode untuk dianalisis.');

  const latest = pickLatest(doc.periods);
  const sharesFallback = [...doc.periods].reverse().map((p) => p.sharesOutstanding).find(num);
  const basis = annualBasis(doc.periods, latest);
  warnings.push(...basis.warnings);
  const fl = basis.flows;
  const is = fl.incomeStatement;
  const bs = latest.balanceSheet;
  const d = derive(latest, fl, sharesFallback);

  if (sector === 'financial') {
    warnings.push(
      'Sektor keuangan (bank/asuransi/multifinance): neraca tidak dibagi lancar/tidak lancar seperti industri, ' +
        'jadi current ratio, quick ratio, NCAV, dan kapitalisasi utang Graham tidak bermakna. Dipakai ukuran khusus sektor (lihat tab Kriteria), ditambah P/E, P/B, dan dividen.',
    );
  }
  if (!num(d.shares)) warnings.push('Jumlah saham beredar tidak ada: angka per saham dan valuasi tidak bisa dihitung.');
  if (!num(price)) warnings.push('Harga saham belum diisi: P/E, P/B, earnings yield, dan kriteria harga ditandai "data kurang".');
  if (num(is.nonRecurringItems) && is.nonRecurringItems !== 0) {
    warnings.push(`Laba dikoreksi dengan pos tidak berulang (${is.nonRecurringItems.toLocaleString('id-ID')}) [${SRC.IFS(112)}].`);
  }
  if (num(latest.incomeStatement.eps) && num(d.eps) && latest.months === 12) {
    const diff = Math.abs(latest.incomeStatement.eps - d.eps) / Math.abs(latest.incomeStatement.eps || 1);
    if (diff > 0.05 && !num(is.nonRecurringItems)) {
      warnings.push(`EPS hitungan (${d.eps.toFixed(2)}) beda >5% dari EPS laporan (${latest.incomeStatement.eps}). Cek jumlah saham atau satuan (unit).`);
    }
  }

  // ---------- Metrik ----------
  const pershare = (x) => F.perShare(x, d.shares);
  const bvps = pershare(d.bookCommon);
  const tbvps = pershare(d.tangibleCommon);
  const ncavps = pershare(d.ncav);
  const cap = F.capitalizationRatios(d.debt, d.prefCarrying, d.commonEquity);
  const earnAvailAfterTax = F.earningsAvailableAfterTax(first(is.netIncomeParent, is.netIncome), d.fixedCharges);
  const earnAvailPreTax = F.earningsAvailablePreTax(is.pretaxIncome, d.fixedCharges);
  const tfce = F.timesFixedChargesEarned(earnAvailAfterTax, d.fixedCharges);
  const tfcePre = F.timesFixedChargesEarned(earnAvailPreTax, d.fixedCharges);
  const pe = F.priceEarnings(price, d.eps);
  const pb = F.priceToBook(price, bvps);
  const ey = F.earningsYield(d.eps, price);
  const bondYield = num(Number(a.bondYieldPct)) ? Number(a.bondYieldPct) / 100 : null;

  const m = [];
  const add = (id, label, value, format, source, note) => m.push({ id, label, value: num(value) ? value : value ?? null, format, source, note });
  add('workingCapital', 'Modal kerja (aset lancar - liabilitas lancar)', d.wc, 'money', SRC.IFS('31-32'));
  add('currentRatio', 'Current ratio', F.currentRatio(bs.totalCurrentAssets, bs.totalCurrentLiabilities), 'x', SRC.IFS(34), 'Industri minimal 2');
  add('quickRatio', 'Quick ratio', F.quickRatio(bs.totalCurrentAssets, bs.inventory, bs.totalCurrentLiabilities), 'x', SRC.IFS(87), 'Sekitar 1 wajar');
  add('debt', 'Total utang berbunga (termasuk pinjaman bank & sewa)', d.debt, 'money', SRC.II(5, 123));
  add('capDebt', 'Porsi utang dalam kapitalisasi', cap?.debt, 'pct', SRC.IFS('86-87'), 'Industri <= 25-30%');
  add('capCommon', 'Porsi ekuitas biasa dalam kapitalisasi', cap?.common, 'pct', SRC.IFS('86-87'), 'Sekitar 50% atau lebih');
  add('bvps', 'Nilai buku per saham', bvps, 'perShare', SRC.IFS('48-51'));
  add('tbvps', 'Nilai buku berwujud per saham', tbvps, 'perShare', SRC.IFS('50-54'), 'Tanpa goodwill, takberwujud, biaya ditangguhkan, klaim preferen');
  add('ncav', 'Net current asset value (NCAV)', d.ncav, 'money', SRC.IFS('55-56'));
  add('ncavps', 'NCAV per saham', ncavps, 'perShare', SRC.IFS('55-56'));
  add('revenue', `Pendapatan (${basis.method})`, is.revenue, 'money');
  add('netParent', `Laba diatribusikan ke induk (${basis.method})`, d.netParent, 'money');
  add('eps', `EPS (${basis.method}, setelah koreksi pos tidak berulang & dividen preferen)`, d.eps, 'perShare', SRC.IFS(84));
  add('dps', `Dividen per saham (${basis.method})`, d.dps, 'perShare');
  add('marginOfProfit', 'Margin laba usaha', F.marginOfProfit(d.operatingIncome, is.revenue), 'pct', SRC.IFS(83));
  add('roic', 'Laba sebelum bunga / modal yang ditanam', F.returnOnInvestedCapital(d.incomeBeforeInterest, d.totalCapital), 'pct', SRC.IFS(83));
  add('tfce', 'Times fixed charges earned (setelah pajak, over-all)', tfce, 'x', SRC.IFS('64-66'));
  add('tfcePre', 'Times fixed charges earned (sebelum pajak)', tfcePre, 'x', SRC.II(11, 253));
  add('prefCoverage', 'Coverage beban tetap + dividen preferen (over-all)', d.prefDiv > 0 ? F.preferredCoverageOverall(earnAvailAfterTax, d.fixedCharges, d.prefDiv) : null, 'x', SRC.IFS('65-66'));
  add('mosIFS', 'Margin of safety bunga (arti 1937) = (coverage-1)/coverage', F.marginOfSafetyIFS(tfce), 'pct', SRC.IFS(110));
  add('retention', 'Laba ditahan / laba bersih', F.retentionRatio(d.netParent, d.dividendsTotal), 'pct', SRC.IFS(85), 'Industri lazim 30-40%');
  add('invTurnSales', 'Perputaran persediaan (penjualan / persediaan)', F.inventoryTurnover(is.revenue, bs.inventory), 'x', SRC.IFS(85));
  add('invTurnCost', 'Perputaran persediaan fisik (beban pokok / persediaan)', F.inventoryTurnover(is.costOfRevenue, bs.inventory), 'x', SRC.IFS(85));
  add('receivableDays', 'Umur piutang (hari)', F.receivableDays(bs.receivables, is.revenue), 'days', SRC.IFS('85-86'));
  add('depGross', 'Penyusutan / aset tetap bruto', F.depreciationRate(d.depreciation, bs.grossFixedAssets), 'pct', SRC.IFS(84));
  add('depNet', 'Penyusutan / aset tetap neto', F.depreciationRate(d.depreciation, bs.netFixedAssets), 'pct', SRC.IFS(69), 'Patokan non-ekstraktif sekitar 5%');
  add('depSales', 'Penyusutan / penjualan', F.depreciationRate(d.depreciation, is.revenue), 'pct', SRC.IFS(84));
  const quality = qualityRatios({ periods: doc.periods, latest, flows: fl, derived: d, sector });
  add('roe', 'ROE (laba induk / rata-rata ekuitas induk)', quality.roe.value, 'pct', quality.roe.source, 'Pelengkap, bukan rumus Graham');
  add('roicNopat', 'ROIC (laba usaha setelah pajak / modal yang diinvestasikan)', quality.roic.value, 'pct', quality.roic.source, 'Pelengkap, bukan rumus Graham');
  add('cfoToNi', 'Arus kas operasi / laba bersih', quality.earnings.ratio, 'x', quality.earnings.source);
  add('accruals', 'Rasio akrual (laba - arus kas operasi) / rata-rata aset', quality.earnings.accruals, 'pct', quality.earnings.source, 'Makin rendah (negatif) makin baik');
  add('fscore', 'Piotroski F-score', quality.piotroski.score == null ? null : `${quality.piotroski.score} dari ${quality.piotroski.available}`, 'x', quality.piotroski.source);
  const sectorRules = sectorAnalysis({ company: doc.company, latest, before: yearAgo(doc.periods, latest), flows: fl, derived: d, opts: a });
  add('price', 'Harga saham', price, 'perShare', num(Number(opts.price)) ? opts.priceSource || 'input manual' : doc.market.source || 'input manual');
  add('pe', 'P/E (harga / EPS)', pe, 'x', SRC.IFS(103));
  add('pb', 'P/B (harga / nilai buku)', pb, 'x');
  add('ptb', 'Harga / nilai buku berwujud', F.priceToBook(price, tbvps), 'x', SRC.II(8, 185), 'Konservatif <= 1,33');
  add('peXpb', 'P/E x P/B', num(pe) && num(pb) ? pe * pb : null, 'x', SRC.II(14, '306-307'), 'Defensive <= 22,5');
  add('ey', 'Earnings yield (EPS / harga)', ey, 'pct', SRC.IFS(102));
  add('dy', 'Dividend yield', F.dividendYield(d.dps, price), 'pct', SRC.IFS(102));
  add('marketCap', 'Kapitalisasi pasar', num(price) && num(d.shares) ? price * d.shares : null, 'money');

  // ---------- Valuasi ----------
  // g: isian pengguna, atau perkiraan otomatis dari riwayat EPS (growth.js) bila tidak diisi / 'auto'.
  const growthEstimate = estimateGrowth(annualSeries(doc));
  const gManual = a.growthRatePct !== 'auto' && a.growthRatePct !== '' && a.growthRatePct != null && num(Number(a.growthRatePct));
  const g = gManual ? Number(a.growthRatePct) : growthEstimate.g;
  const gSource = gManual ? 'isian pengguna' : growthEstimate.g == null ? null : `otomatis dari EPS ${growthEstimate.from}-${growthEstimate.to}`;
  const v0 = F.grahamGrowthValue(d.eps, 0);
  const vg = F.grahamGrowthValue(d.eps, g ?? NaN);
  const vRev = F.grahamGrowthValueRevised(d.eps, g ?? NaN, Number(a.aaaYieldPct));
  const gNum = F.grahamNumber(d.eps, bvps);
  const valuation = {
    noGrowthValue: { value: v0, source: SRC.II(11, 262), note: 'EPS x 8,5 (perusahaan tanpa pertumbuhan)' },
    growthValue: {
      value: vg,
      g,
      gSource,
      source: SRC.II(11, 262),
      note: g == null ? 'Isi perkiraan pertumbuhan g (%/tahun, 7-10 tahun ke depan).' : g > 8 ? 'g > 8%: Graham mengingatkan valuasi tidak realistis (hlm. PDF 263).' : undefined,
    },
    growthValueRevised: { value: vRev, source: 'Graham 1974 (bukan dari buku), x 4,4 / Y', note: 'Isi imbal hasil obligasi AAA/korporat (Y, %) untuk menghitung.' },
    grahamNumber: { value: gNum, source: SRC.II(14, '306-307'), note: 'Harga maksimum agar P/E x P/B <= 22,5 (EPS & nilai buku)' },
    netNetBuyLimit: {
      value: num(ncavps) && ncavps > 0 ? F.netNetBuyLimit(ncavps) : null,
      source: SRC.II(15, 333),
      note: num(ncavps) && ncavps <= 0 ? 'NCAV nol/negatif: tidak memenuhi syarat saham net-net' : '2/3 NCAV per saham',
    },
    tangibleBook120: { value: num(tbvps) ? 1.2 * tbvps : null, source: SRC.II(15, '336-337'), note: 'Enterprising: harga < 120% aset bersih berwujud' },
    earningsYieldSpread: {
      value: F.earningsYieldSpread(ey, bondYield),
      bondYield,
      source: SRC.II(20, '456-458'),
      note: bondYield == null ? 'Isi imbal hasil obligasi (mis. SBN 10 tahun, %) untuk menghitung.' : 'Kelebihan earnings yield di atas obligasi per tahun',
    },
    maxPEFromBondYield: { value: F.maxPEFromBondYield(bondYield), source: SRC.II(14, '307-308') },
  };
  const refValue = first(vg, gNum);
  valuation.discountToValue = {
    value: F.discountToValue(refValue, price),
    basis: num(vg) ? 'V = EPS x (8,5 + 2g)' : 'batas P/E x P/B 22,5',
    note: 'Selisih nilai dan harga dibanding nilai (ringkasan, bukan rumus persis Graham)',
  };
  valuation.bargain = { value: F.isBargain(refValue, price), source: SRC.II(7, 160), note: 'Nilai >= 150% harga' };

  // ---------- Kriteria ----------
  const series = annualSeries(doc);
  const last10 = lastContiguous(series, 10);
  const last5 = lastContiguous(series, 5);
  const epsYears = series.filter((s) => num(s.eps));
  const cr = F.currentRatio(bs.totalCurrentAssets, bs.totalCurrentLiabilities);
  const bsComplete = num(bs.totalLiabilities);
  const zeroIfBs = (x) => (num(x) ? x : bsComplete ? 0 : null);
  const ltDebt = zeroIfBs(sumAvail(bs.longTermDebt));
  const isFin = sector === 'financial';
  const isUtil = sector === 'utility';

  // 1937
  const g1937 = [];
  const crMin = sector === 'railroad' || isUtil ? null : 2;
  g1937.push(
    check('cr2', 'Current ratio minimal 2 (industri)', {
      value: cr,
      pass: isFin || crMin == null ? null : num(cr) ? cr >= crMin : null,
      threshold: '>= 2',
      source: SRC.IFS(34),
      note: isFin ? 'Tidak berlaku untuk sektor keuangan' : crMin == null ? 'Rel/utilitas boleh lebih rendah' : undefined,
    }),
  );
  const qr = F.quickRatio(bs.totalCurrentAssets, bs.inventory, bs.totalCurrentLiabilities);
  g1937.push(check('quick1', 'Quick ratio sekitar 1 atau lebih', { value: qr, pass: isFin ? null : num(qr) ? qr >= 1 : null, threshold: '>= 1', source: SRC.IFS(87) }));
  const bankDep = F.bankLoanExceedsCashAndReceivables(zeroIfBs(bs.shortTermDebt), bs.cash, bs.receivables);
  g1937.push(
    check('bank', 'Pinjaman bank tidak melebihi kas + piutang', {
      value: bankDep == null ? null : bankDep ? 'melebihi' : 'tidak melebihi',
      pass: isFin || bankDep == null ? null : !bankDep,
      threshold: 'pinjaman bank <= kas + piutang',
      source: SRC.IFS('43-44'),
    }),
  );
  const debtBesidesCurrent = zeroIfBs(sumAvail(bs.longTermDebt, bs.leaseLiabilities));
  g1937.push(
    check('ncaCover', 'Utang jangka panjang tertutup penuh oleh modal kerja', {
      value: num(d.wc) && num(debtBesidesCurrent) ? (debtBesidesCurrent === 0 ? null : d.wc / debtBesidesCurrent) : null,
      pass: isFin ? null : num(d.wc) && num(debtBesidesCurrent) ? d.wc >= debtBesidesCurrent : null,
      na: isFin,
      threshold: 'modal kerja >= utang jangka panjang',
      source: SRC.IFS(32),
      note: debtBesidesCurrent === 0 ? 'Tidak ada utang jangka panjang di neraca' : 'Nilai = modal kerja / utang jangka panjang',
    }),
  );
  // Coverage rata-rata multi-tahun
  const covYears = series.filter((s) => num(s.netIncomeParent) && num(s.interestExpense));
  const covAvg = covYears.length
    ? covYears.reduce((s, y) => s + y.netIncomeParent + y.interestExpense, 0) / covYears.reduce((s, y) => s + y.interestExpense, 0)
    : null;
  const covMin = F.IFS_COVERAGE_MIN[sector] || F.IFS_COVERAGE_MIN.other;
  const noInterest = covYears.length > 0 && covYears.every((y) => y.interestExpense === 0);
  g1937.push(
    check('coverage', `Coverage bunga rata-rata minimal ${covMin.bonds}x (${sector})`, {
      value: noInterest ? null : covYears.length ? covAvg : tfce,
      pass: isFin ? null : noInterest ? true : covYears.length ? covAvg >= covMin.bonds : num(tfce) ? tfce >= covMin.bonds : d.fixedCharges === 0 ? true : null,
      threshold: `>= ${covMin.bonds}x (rata-rata 10 tahun)`,
      source: SRC.IFS(70),
      note: noInterest
        ? 'Tidak ada beban bunga'
        : covYears.length >= 10
          ? `Rata-rata ${covYears.length} tahun`
          : covYears.length
            ? `Hanya ${covYears.length} tahun data; Graham meminta rata-rata 10 tahun`
            : 'Memakai basis terakhir saja',
    }),
  );
  g1937.push(
    check('capDebt', 'Porsi utang dalam kapitalisasi tidak lebih dari 30%', {
      value: cap?.debt ?? null,
      pass: isFin || !cap ? null : cap.debt <= 0.3,
      threshold: '<= 25-30%',
      source: SRC.IFS('86-87'),
    }),
  );
  g1937.push(
    check('capCommon', 'Ekuitas biasa sekitar separuh kapitalisasi atau lebih', {
      value: cap?.common ?? null,
      pass: isFin || !cap ? null : cap.common >= 0.5,
      threshold: '>= ~50%',
      source: SRC.IFS('86-87'),
    }),
  );
  const depNet = F.depreciationRate(d.depreciation, bs.netFixedAssets);
  g1937.push(
    check('depreciation', 'Penyusutan wajar (sekitar 5% aset tetap neto)', {
      value: depNet,
      pass: isFin || !num(depNet) ? null : depNet >= 0.025 && depNet <= 0.1,
      threshold: '2,5%-10% (patokan ~5%)',
      source: SRC.IFS('67-69'),
      note: 'Jauh di luar kisaran berarti laba mungkin perlu dikoreksi; industri ekstraktif lebih tinggi (~7%)',
    }),
  );
  g1937.push(
    check('ncavPrice', 'Harga di bawah NCAV per saham', {
      value: num(price) && num(ncavps) && ncavps > 0 ? price / ncavps : null,
      pass: isFin || !num(price) || !num(ncavps) ? null : price < ncavps,
      threshold: 'harga < NCAV/saham (menarik untuk diteliti)',
      source: SRC.IFS('55-56'),
      note: 'Nilai = harga / NCAV per saham',
    }),
  );

  // Defensive (II Bab 14)
  const def = [];
  const minRevUser = a.minRevenueForSize !== undefined && a.minRevenueForSize !== '' && num(Number(a.minRevenueForSize));
  const minRev = minRevUser ? Number(a.minRevenueForSize) : (doc.company.currency || 'IDR') === 'IDR' ? DEFAULT_MIN_REVENUE_IDR : null;
  def.push(
    check('size', 'Ukuran memadai', {
      value: is.revenue ?? null,
      pass: minRev == null || !num(is.revenue) ? null : is.revenue >= minRev,
      threshold: minRev == null ? 'isi minRevenueForSize (1972: penjualan >= $100 juta)' : `pendapatan >= Rp ${(minRev / 1e12).toLocaleString('id-ID', { maximumFractionDigits: 2 })} triliun`,
      source: SRC.II(14, 306),
      note: minRevUser ? 'Patokan isian Anda' : minRev != null ? 'Patokan otomatis: $100 juta tahun 1972, disesuaikan inflasi AS (±8 kali) dan kurs (±Rp18.400) ≈ Rp 15 triliun. Ubah di Pengaturan lanjutan.' : undefined,
    }),
  );
  if (isUtil) {
    const eqp = bs.equityParent;
    def.push(check('utilDebt', 'Utilitas: utang <= 2 x ekuitas buku', { value: num(d.debt) && num(eqp) && eqp > 0 ? d.debt / eqp : null, pass: num(d.debt) && num(eqp) ? d.debt <= 2 * eqp : null, threshold: '<= 2x', source: SRC.II(14, 306) }));
  } else {
    def.push(check('cr2', 'Current ratio minimal 2', { value: cr, pass: isFin ? null : num(cr) ? cr >= 2 : null, threshold: '>= 2', source: SRC.II(14, 306) }));
    def.push(
      check('ltDebt', 'Utang jangka panjang <= modal kerja bersih', {
        value: num(ltDebt) && num(d.wc) ? ltDebt : null,
        pass: isFin ? null : num(ltDebt) && num(d.wc) ? ltDebt <= d.wc : null,
        threshold: `<= modal kerja (${num(d.wc) ? d.wc.toLocaleString('id-ID') : '?'})`,
        source: SRC.II(14, 306),
      }),
    );
  }
  const negIn10 = last10.filter((s) => num(s.eps) && s.eps <= 0);
  def.push(
    check('eps10', 'Laba positif setiap tahun, 10 tahun terakhir', {
      value: `${last10.filter((s) => num(s.eps)).length} tahun data${negIn10.length ? `, rugi: ${negIn10.map((s) => s.year).join(', ')}` : ''}`,
      pass: negIn10.length ? false : last10.filter((s) => num(s.eps)).length >= 10 ? true : null,
      threshold: '10 tahun EPS > 0',
      source: SRC.II(14, 306),
    }),
  );
  let divStreak = 0;
  for (let i = series.length - 1; i >= 0; i--) {
    if (i < series.length - 1 && series[i].year !== series[i + 1].year - 1) break;
    if (num(series[i].dividendsPerShare) && series[i].dividendsPerShare > 0) divStreak++;
    else break;
  }
  const divYears = num(Number(doc.company.consecutiveDividendYears)) ? Number(doc.company.consecutiveDividendYears) : divStreak;
  const divBroken = series.length > 0 && divStreak < series.length && num(series[series.length - 1 - divStreak]?.dividendsPerShare);
  def.push(
    check('div20', 'Dividen tanpa putus minimal 20 tahun', {
      value: `${divYears} tahun`,
      pass: divYears >= 20 ? true : num(Number(doc.company.consecutiveDividendYears)) || divBroken ? false : null,
      threshold: '>= 20 tahun',
      source: SRC.II(14, 306),
      note: num(Number(doc.company.consecutiveDividendYears)) ? `Dari ${doc.company.dividendYearsSource || 'isian company.consecutiveDividendYears'}` : 'Dihitung dari data dividen per saham yang tersedia',
    }),
  );
  let growth10 = null;
  if (last10.length === 10 && last10.every((s) => num(s.eps))) {
    const b = avg(last10.slice(0, 3).map((s) => s.eps));
    const e = avg(last10.slice(7).map((s) => s.eps));
    growth10 = b > 0 ? e / b - 1 : null;
  }
  def.push(
    check('growth', 'EPS naik minimal 1/3 dalam 10 tahun (rata-rata 3 tahun awal vs akhir)', {
      value: growth10,
      pass: growth10 == null ? null : growth10 >= 1 / 3,
      threshold: '>= +33,3%',
      source: SRC.II(14, 306),
    }),
  );
  const eps3 = lastContiguous(epsYears, 3);
  const eps3avg = eps3.length === 3 ? avg(eps3.map((s) => s.eps)) : null;
  const pe3 = F.priceEarnings(price, first(eps3avg, d.eps));
  def.push(
    check('pe15', 'P/E <= 15 terhadap rata-rata laba 3 tahun', {
      value: pe3,
      pass: num(pe3) ? pe3 <= 15 : num(price) && num(first(eps3avg, d.eps)) ? false : null,
      threshold: '<= 15',
      source: SRC.II(14, 307),
      note: eps3avg == null ? `Memakai EPS ${basis.method} karena data tahunan < 3 tahun` : `Rata-rata EPS ${eps3.map((s) => s.year).join('-')}`,
    }),
  );
  const pbDef = pb;
  def.push(
    check('pb', 'P/B <= 1,5, atau P/E x P/B <= 22,5', {
      value: num(pe3) && num(pbDef) ? pe3 * pbDef : pbDef,
      pass: num(pbDef) ? pbDef <= 1.5 || (num(pe3) && pe3 * pbDef <= 22.5) : null,
      threshold: 'P/B <= 1,5 atau P/E x P/B <= 22,5',
      source: SRC.II(14, 307),
      note: 'Nilai = P/E (3 tahun) x P/B',
    }),
  );

  // Enterprising (II Bab 15)
  const ent = [];
  ent.push(check('cr15', 'Current ratio minimal 1,5', { value: cr, pass: isFin ? null : num(cr) ? cr >= 1.5 : null, threshold: '>= 1,5', source: SRC.II(15, 336) }));
  ent.push(
    check('debt110', 'Utang <= 110% modal kerja bersih', {
      value: num(ltDebt) && num(d.wc) && d.wc !== 0 ? ltDebt / d.wc : null,
      pass: isFin ? null : num(ltDebt) && num(d.wc) ? ltDebt <= 1.1 * d.wc : null,
      threshold: '<= 110%',
      source: SRC.II(15, 336),
    }),
  );
  const neg5 = last5.filter((s) => num(s.eps) && s.eps <= 0);
  ent.push(
    check('noDeficit5', 'Tidak ada rugi dalam 5 tahun terakhir', {
      value: `${last5.filter((s) => num(s.eps)).length} tahun data${neg5.length ? `, rugi: ${neg5.map((s) => s.year).join(', ')}` : ''}`,
      pass: neg5.length ? false : last5.filter((s) => num(s.eps)).length >= 5 ? true : null,
      threshold: '5 tahun EPS > 0',
      source: SRC.II(15, 336),
    }),
  );
  ent.push(check('someDiv', 'Ada dividen saat ini', { value: d.dps, pass: num(d.dps) ? d.dps > 0 : null, threshold: '> 0', source: SRC.II(15, 336) }));
  const lastEps = epsYears[epsYears.length - 1];
  const eps4ago = lastEps && epsYears.find((s) => s.year === lastEps.year - 4);
  ent.push(
    check('growth4', 'Laba tahun terakhir lebih tinggi dari 4 tahun sebelumnya', {
      value: lastEps && eps4ago ? `${lastEps.year}: ${lastEps.eps.toFixed(2)} vs ${eps4ago.year}: ${eps4ago.eps.toFixed(2)}` : null,
      pass: lastEps && eps4ago ? lastEps.eps > eps4ago.eps : null,
      threshold: 'EPS(t) > EPS(t-4)',
      source: SRC.II(15, 337),
    }),
  );
  const ptb = F.priceToBook(price, tbvps);
  ent.push(check('ptb120', 'Harga < 120% aset bersih berwujud', { value: ptb, pass: num(ptb) ? ptb < 1.2 : num(price) && num(tbvps) && tbvps <= 0 ? false : null, threshold: '< 1,2x', source: SRC.II(15, '336-337') }));
  ent.push(check('pe9', 'Saringan awal P/E <= 9', { value: pe, pass: num(pe) ? pe <= 9 : num(price) && num(d.eps) && d.eps <= 0 ? false : null, threshold: '<= 9', source: SRC.II(15, 336) }));

  // II coverage Bab 11 (sebelum pajak)
  const ii = F.II_COVERAGE_MIN[sector] || F.II_COVERAGE_MIN.other;
  const preYears = lastContiguous(series.filter((s) => num(s.pretaxIncome) && num(s.interestExpense)), 7);
  const preCovs = preYears.filter((s) => s.interestExpense > 0).map((s) => (s.pretaxIncome + s.interestExpense) / s.interestExpense);
  const preAvg = preYears.length && preYears.some((s) => s.interestExpense > 0)
    ? preYears.reduce((s, y) => s + y.pretaxIncome + y.interestExpense, 0) / preYears.reduce((s, y) => s + y.interestExpense, 0)
    : null;
  const bondTests = [
    check('ii7avg', `Coverage sebelum pajak rata-rata 7 tahun >= ${ii.avg7}x`, {
      value: preAvg ?? tfcePre,
      pass: isFin ? null : preAvg != null ? (preYears.length >= 7 ? preAvg >= ii.avg7 : preAvg < ii.avg7 ? false : null) : num(tfcePre) ? (tfcePre < ii.avg7 ? false : null) : d.fixedCharges === 0 ? true : null,
      threshold: `>= ${ii.avg7}x`,
      source: SRC.II(11, 253),
      note: preAvg != null ? `${preYears.length} tahun data` : 'Memakai basis terakhir saja',
    }),
    check('iiWorst', `Coverage sebelum pajak tahun terburuk >= ${ii.worst}x`, {
      value: preCovs.length ? Math.min(...preCovs) : null,
      pass: isFin || !preCovs.length ? null : Math.min(...preCovs) >= ii.worst ? (preYears.length >= 7 ? true : null) : false,
      threshold: `>= ${ii.worst}x`,
      source: SRC.II(11, 253),
    }),
  ];

  // Uji yang memang tidak berlaku untuk jenis usaha ini ditandai "tidak berlaku", bukan "data kurang".
  const INDUSTRIAL_ONLY = new Set(['cr2', 'quick1', 'bank', 'ncaCover', 'coverage', 'capDebt', 'capCommon', 'depreciation', 'ncavPrice', 'ltDebt', 'cr15', 'debt110', 'ii7avg', 'iiWorst']);
  const markNA = (c, why) => {
    if (c.status !== 'data kurang') return;
    c.status = 'tidak berlaku';
    c.note = why;
  };
  for (const list of [g1937, def, ent, bondTests]) {
    for (const c of list) {
      if (isFin && INDUSTRIAL_ONLY.has(c.id)) markNA(c, 'Tidak berlaku untuk bank, asuransi, dan pembiayaan; lihat ukuran khusus sektor');
    }
  }
  // "Data kurang" pada uji multi-tahun: sebutkan tahun yang belum ada, supaya jelas file mana yang perlu diunggah.
  const yearsOf = (pred) => series.filter(pred).map((s) => s.year);
  const endYear = series.length ? series[series.length - 1].year : null;
  const explainYears = (c, n, have, what) => {
    if (c.status !== 'data kurang' || endYear == null) return;
    const need = Array.from({ length: n }, (_, i) => endYear - n + 1 + i);
    const missing = need.filter((y) => !have.includes(y));
    if (!missing.length) return;
    c.note = `Butuh ${what} ${n} tahun berturut-turut (${need[0]}-${endYear}). Belum ada: ${missing.join(', ')}. Unggah laporan tahunan tahun itu (satu laporan tahunan memuat 2 tahun, mis. laporan ${missing[missing.length - 1]} juga berisi ${missing[missing.length - 1] - 1}).`;
  };
  const epsHave = yearsOf((x) => num(x.eps));
  const covHave = yearsOf((x) => num(x.pretaxIncome) && num(x.interestExpense));
  const byId = (list, id) => list.find((c) => c.id === id);
  explainYears(byId(def, 'eps10'), 10, epsHave, 'laba per saham');
  explainYears(byId(def, 'growth'), 10, epsHave, 'laba per saham');
  explainYears(byId(ent, 'noDeficit5'), 5, epsHave, 'laba per saham');
  const g4 = byId(ent, 'growth4');
  if (g4.status === 'data kurang' && endYear != null && !epsHave.includes(endYear - 4)) g4.note = `Butuh laba per saham tahun ${endYear - 4} untuk dibandingkan dengan ${endYear}. Unggah laporan tahunan ${endYear - 3} (berisi ${endYear - 3} dan ${endYear - 4}).`;
  explainYears(bondTests[0], 7, covHave, 'laba sebelum pajak dan beban bunga');
  explainYears(bondTests[1], 7, covHave, 'laba sebelum pajak dan beban bunga');
  const div = byId(def, 'div20');
  if (div.status === 'data kurang') div.note = 'Riwayat dividen dari internet belum termuat untuk saham ini. Isi "Tahun dividen berturut-turut" di Pengaturan lanjutan bila Anda tahu angkanya.';
  const dep = byId(g1937, 'depreciation');
  if (dep.status === 'data kurang') dep.note = 'Beban penyusutan tidak ada di file yang diunggah (laporan IDX sering hanya mencantumkannya di catatan aset tetap), atau aset tetap tidak terbaca.';
  if (crMin == null && !isFin) markNA(g1937.find((c) => c.id === 'cr2'), 'Rel kereta dan utilitas tidak wajib current ratio 2 (Graham & Meredith 1937, hlm. 34)');

  const risk = riskScore({ sector, latestBs: bs, flows: fl, derived: d, price, series, periods: doc.periods });

  return {
    generatedAt: new Date().toISOString(),
    company: doc.company,
    asOf: latest.endDate,
    latestPeriod: latest.label,
    basis: { method: basis.method, factor: basis.factor, components: basis.components, months: latest.months },
    price: num(Number(opts.price))
      ? { value: price, date: opts.priceDate || null, source: opts.priceSource || 'input manual' }
      : { value: price ?? null, date: doc.market.priceDate || null, source: doc.market.source || null },
    assumptions: { growthRatePct: g, growthSource: gSource, growthEstimate, bondYieldPct: a.bondYieldPct ?? null, aaaYieldPct: a.aaaYieldPct ?? null, minRevenueForSize: minRev },
    metrics: m,
    valuation,
    checks: { graham1937: g1937, defensive: def, enterprising: ent, bondSafetyII: bondTests },
    risk,
    quality,
    sector: sectorRules,
    series,
    periods: doc.periods.map((p) => {
      const b = annualBasis(doc.periods, p);
      const dd = derive(p, b.flows, sharesFallback);
      return {
        label: p.label,
        endDate: p.endDate,
        months: p.months,
        basis: b.method,
        revenue: b.flows.incomeStatement.revenue ?? null,
        netParent: dd.netParent ?? null,
        eps: dd.eps,
        currentRatio: F.currentRatio(p.balanceSheet.totalCurrentAssets, p.balanceSheet.totalCurrentLiabilities),
        quickRatio: F.quickRatio(p.balanceSheet.totalCurrentAssets, p.balanceSheet.inventory, p.balanceSheet.totalCurrentLiabilities),
        bvps: F.perShare(dd.bookCommon, dd.shares),
        debtToEquity: num(dd.debt) && num(p.balanceSheet.equityParent) && p.balanceSheet.equityParent > 0 ? dd.debt / p.balanceSheet.equityParent : null,
      };
    }),
    warnings,
  };
}
