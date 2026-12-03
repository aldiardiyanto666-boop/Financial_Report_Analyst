// Rumus Benjamin Graham sebagai fungsi murni.
// Sumber:
//   [IFS] The Interpretation of Financial Statements, Graham & Meredith, 1937 (hlm. = halaman cetak)
//   [II]  The Intelligent Investor, edisi revisi ke-4 dengan komentar Zweig (hlm. = halaman PDF)
// Setiap fungsi mengembalikan null bila input kurang atau pembagi nol, supaya laporan bisa
// menampilkan "data kurang" alih-alih angka keliru.

const ok = (...xs) => xs.every((x) => typeof x === 'number' && Number.isFinite(x));
const div = (a, b) => (ok(a, b) && b !== 0 ? a / b : null);
const sum = (...xs) => xs.reduce((s, x) => s + (typeof x === 'number' ? x : 0), 0);

// ---------- Posisi lancar [IFS hlm. 31-35, 87] ----------

/** Modal kerja = aset lancar - liabilitas lancar [IFS hlm. 31-32] */
export const workingCapital = (ca, cl) => (ok(ca, cl) ? ca - cl : null);

/** Current ratio = aset lancar / liabilitas lancar; industri minimal 2 [IFS hlm. 34]. Contoh: 500.000/100.000 = 5 */
export const currentRatio = (ca, cl) => div(ca, cl);

/** Quick ratio = (aset lancar - persediaan) / liabilitas lancar; sekitar 1 wajar [IFS hlm. 87] */
export const quickRatio = (ca, inventory, cl) => (ok(ca, inventory, cl) ? div(ca - inventory, cl) : null);

/** Ketergantungan bank: pinjaman bank > kas + piutang = sangat bergantung pada bank [IFS hlm. 43-44] */
export const bankLoanExceedsCashAndReceivables = (bankLoans, cash, receivables) =>
  ok(bankLoans, cash, receivables) ? bankLoans > cash + receivables : null;

// ---------- Nilai buku [IFS hlm. 48-54] ----------

/**
 * Aset bersih berwujud untuk saham biasa = ekuitas induk - takberwujud - biaya ditangguhkan
 * - nilai likuidasi preferen - tunggakan dividen preferen [IFS hlm. 50-54].
 * equityParent sudah termasuk nilai tercatat preferen bila ada (seperti contoh buku hlm. 52-53).
 */
export function tangibleCommonEquity({ equityParent, intangibleAssets = 0, deferredCharges = 0, preferredLiquidationValue = 0, preferredDividendArrears = 0 }) {
  if (!ok(equityParent)) return null;
  return equityParent - sum(intangibleAssets) - sum(deferredCharges) - sum(preferredLiquidationValue) - sum(preferredDividendArrears);
}

/** Nilai buku per saham = nilai / jumlah saham [IFS hlm. 50-51]. Contoh: 1.300.000 / 17.000 = 76,47 */
export const perShare = (amount, shares) => div(amount, shares);

/**
 * Aset bersih berwujud yang menutup suatu efek = total modal (utang + ekuitas) - takberwujud - klaim yang lebih senior
 * [IFS hlm. 52-53]. Contoh obligasi: (500.000+600.000+600.000+100.000) - 500.000 = 1.300.000 -> $2.600 per obligasi $1.000.
 */
export const assetsAvailableForSecurity = (totalCapital, intangibles, seniorClaims = 0) =>
  ok(totalCapital) ? totalCapital - sum(intangibles) - sum(seniorClaims) : null;

/** Effective par preferen = dividen / tingkat kapitalisasi [IFS hlm. 53, 103]. Contoh: $8 / 5% = $160; $2,40 / 6% = $40 */
export const effectivePar = (dividend, capRate) => div(dividend, capRate);

/** Kapitalisasi beban tetap (effective debt) = beban tetap / suku bunga asumsi [IFS hlm. 95-96, 103]. Contoh: 100.000 / 4% = 2.500.000 */
export const capitalizedFixedCharges = (fixedCharges, rate) => div(fixedCharges, rate);

// ---------- Net current asset value [IFS hlm. 55-56; II Bab 7 hlm. 162-163, Bab 15 hlm. 333] ----------

/**
 * NCAV = aset lancar - SEMUA klaim yang lebih senior dari saham biasa.
 * Bila totalLiabilities tersedia: aset lancar - total liabilitas - preferen - tunggakan - kepentingan nonpengendali
 * (lebih konservatif, sesuai II "after deducting all prior claims").
 * Bila tidak: (aset lancar - liabilitas lancar) - utang jangka panjang - preferen [IFS hlm. 55].
 * Contoh ilustrasi catatan: (900 - 300) - 200 - 100 = 300.
 */
export function ncav({ totalCurrentAssets, totalCurrentLiabilities, totalLiabilities, longTermDebt, leaseLiabilities, preferredLiquidationValue = 0, preferredDividendArrears = 0, minorityInterest = 0 }) {
  if (!ok(totalCurrentAssets)) return null;
  const pref = sum(preferredLiquidationValue) + sum(preferredDividendArrears) + sum(minorityInterest);
  if (ok(totalLiabilities)) return totalCurrentAssets - totalLiabilities - pref;
  if (!ok(totalCurrentLiabilities)) return null;
  return totalCurrentAssets - totalCurrentLiabilities - sum(longTermDebt) - sum(leaseLiabilities) - pref;
}

// ---------- Coverage beban tetap: SELALU metode over-all [IFS hlm. 64-65, 113-114] ----------

/** Laba tersedia untuk beban tetap (setelah pajak) = laba bersih + beban tetap [IFS hlm. 64] */
export const earningsAvailableAfterTax = (netIncome, fixedCharges) => (ok(netIncome, fixedCharges) ? netIncome + fixedCharges : null);

/** Laba tersedia sebelum pajak = laba sebelum pajak + beban tetap [II Bab 11 hlm. 253] */
export const earningsAvailablePreTax = (pretaxIncome, fixedCharges) => (ok(pretaxIncome, fixedCharges) ? pretaxIncome + fixedCharges : null);

/** Times fixed charges earned = laba tersedia / total beban tetap [IFS hlm. 64-66]. Contoh: 24.159.761 / 13.603.319 = 1,78 */
export const timesFixedChargesEarned = (earningsAvailable, fixedCharges) => div(earningsAvailable, fixedCharges);

/** Coverage preferen over-all = laba tersedia / (beban tetap + dividen preferen) [IFS hlm. 65-66] */
export const preferredCoverageOverall = (earningsAvailable, fixedCharges, preferredDividends) =>
  ok(fixedCharges, preferredDividends) ? div(earningsAvailable, fixedCharges + preferredDividends) : null;

/** Coverage preferen versi II = laba sebelum pajak tersedia / (beban tetap + 2 x dividen preferen) [II Bab 11 hlm. 253] */
export const preferredCoveragePreTaxII = (preTaxAvailable, fixedCharges, preferredDividends) =>
  ok(fixedCharges, preferredDividends) ? div(preTaxAvailable, fixedCharges + 2 * preferredDividends) : null;

/** Factor of safety = coverage - 1 [IFS hlm. 104-105]. Contoh: (175.000 - 100.000)/100.000 = 75% */
export const factorOfSafety = (coverage) => (ok(coverage) ? coverage - 1 : null);

/** Margin of safety (arti lama, IFS) = (coverage - 1) / coverage [IFS hlm. 110]. Contoh: 1,75 -> 42,86% */
export const marginOfSafetyIFS = (coverage) => (ok(coverage) && coverage !== 0 ? (coverage - 1) / coverage : null);

// ---------- Metode rasio, studi kasus Bethlehem Steel 1928 [IFS hlm. 81-88] ----------

/** (a) Margin laba = laba usaha / penjualan [IFS hlm. 83, 110] */
export const marginOfProfit = (operatingIncome, sales) => div(operatingIncome, sales);

/** (b) Laba atas modal yang ditanam = laba sebelum bunga / (utang + preferen + ekuitas biasa) [IFS hlm. 83] */
export const returnOnInvestedCapital = (incomeBeforeInterest, totalCapital) => div(incomeBeforeInterest, totalCapital);

/** (h) Rasio laba ditahan = (laba bersih - semua dividen) / laba bersih [IFS hlm. 85]; industri lazim 30-40% */
export const retentionRatio = (netIncome, dividendsTotal) => (ok(netIncome, dividendsTotal) ? div(netIncome - dividendsTotal, netIncome) : null);

/** (i) Perputaran persediaan = penjualan / persediaan; fisik = beban pokok / persediaan [IFS hlm. 36, 85] */
export const inventoryTurnover = (salesOrCost, inventory) => div(salesOrCost, inventory);

/** (j) Umur piutang (hari) = piutang / (penjualan / 365) [IFS hlm. 85-86] */
export const receivableDays = (receivables, sales) => (ok(receivables, sales) && sales !== 0 ? receivables / (sales / 365) : null);

/** (k) Rasio kapitalisasi: porsi utang, preferen, ekuitas biasa dari total modal [IFS hlm. 86-87]; utang <= 25-30% */
export function capitalizationRatios(debt, preferred, commonEquity) {
  if (!ok(debt, preferred, commonEquity)) return null;
  const total = debt + preferred + commonEquity;
  if (total === 0) return null;
  return { total, debt: debt / total, preferred: preferred / total, common: commonEquity / total };
}

/** (f) Penyusutan / basis (aset tetap bruto, neto, atau penjualan) [IFS hlm. 67-69, 84]; patokan ~5% aset tetap neto */
export const depreciationRate = (depreciation, base) => div(depreciation, base);

/** Operating ratio = beban operasi / total pendapatan operasi [IFS hlm. 70-71, 112] */
export const operatingRatio = (operatingExpenses, revenue) => div(operatingExpenses, revenue);

// ---------- Harga pasar [IFS hlm. 102-103; II] ----------

/** P/E = harga / laba per saham tahunan [IFS hlm. 103]. Contoh: 84 / 7 = 12 */
export const priceEarnings = (price, eps) => (ok(price, eps) && eps > 0 ? price / eps : null);

/** Earnings yield = EPS / harga [IFS hlm. 102]. Contoh: 6 / 50 = 12% */
export const earningsYield = (eps, price) => div(eps, price);

/** Dividend yield = dividen tahunan / harga [IFS hlm. 102]. Contoh: 4 / 80 = 5% */
export const dividendYield = (dps, price) => div(dps, price);

/** P/B = harga / nilai buku per saham */
export const priceToBook = (price, bvps) => (ok(price, bvps) && bvps > 0 ? price / bvps : null);

// ---------- Valuasi The Intelligent Investor ----------

/**
 * V = EPS x (8,5 + 2g), g = pertumbuhan tahunan yang diharapkan 7-10 tahun ke depan, dalam persen [II Bab 11 hlm. 262].
 * Contoh: EPS 2, g 5 -> 2 x 18,5 = 37. Graham: di atas ~8%/tahun tidak ada cara realistis menilai (hlm. 263).
 */
export const grahamGrowthValue = (eps, gPct) => (ok(eps, gPct) ? eps * (8.5 + 2 * gPct) : null);

/**
 * Versi revisi 1974: V = EPS x (8,5 + 2g) x 4,4 / Y. TIDAK ada di The Intelligent Investor; dari tulisan Graham 1974.
 * Y = imbal hasil obligasi korporat AAA saat ini (persen).
 */
export const grahamGrowthValueRevised = (eps, gPct, yPct) => (ok(eps, gPct, yPct) && yPct > 0 ? (eps * (8.5 + 2 * gPct) * 4.4) / yPct : null);

/**
 * Batas harga defensive: P/E x P/B <= 22,5 [II Bab 14 hlm. 306-307].
 * Harga maksimum = akar(22,5 x EPS x BVPS) (istilah "Graham Number" tidak dipakai Graham; ini turunan aljabar).
 * Contoh: EPS 2, BVPS 20 -> akar(900) = 30.
 */
export const grahamNumber = (eps, bvps) => (ok(eps, bvps) && eps > 0 && bvps > 0 ? Math.sqrt(22.5 * eps * bvps) : null);

/** Margin of safety Bab 20: earnings yield - imbal hasil obligasi [II Bab 20 hlm. 456-458]. Contoh: 9% - 4% = 5%/tahun */
export const earningsYieldSpread = (ey, bondYield) => (ok(ey, bondYield) ? ey - bondYield : null);

/** P/E maksimum agar earnings yield >= imbal hasil obligasi = 1 / yield [II Bab 14 hlm. 307-308]. Contoh: 1/7,5% = 13,3 */
export const maxPEFromBondYield = (bondYield) => (ok(bondYield) && bondYield > 0 ? 1 / bondYield : null);

/** Bargain: nilai terindikasi >= 150% harga [II Bab 7 hlm. 160] */
export const isBargain = (value, price) => (ok(value, price) ? value >= 1.5 * price : null);

/** Harga beli maksimum net-net = 2/3 NCAV per saham [II Bab 15 hlm. 333] */
export const netNetBuyLimit = (ncavPerShare) => (ok(ncavPerShare) ? (2 / 3) * ncavPerShare : null);

/** Margin of safety modern (nilai - harga) / nilai. Bukan rumus persis Graham; dipakai sebagai ringkasan [II Bab 20]. */
export const discountToValue = (value, price) => (ok(value, price) && value > 0 ? (value - price) / value : null);

// ---------- Standar sektor ----------

/** Coverage minimum rata-rata 10 tahun [IFS hlm. 70]: { bonds, preferred } */
export const IFS_COVERAGE_MIN = {
  utility: { bonds: 1.75, preferred: 2 },
  railroad: { bonds: 2, preferred: 2.5 },
  industrial: { bonds: 3, preferred: 4 },
  retail: { bonds: 3, preferred: 4 }, // buku 1937 tidak memisahkan ritel; diperlakukan sebagai industri
  other: { bonds: 3, preferred: 4 },
};

/** Coverage minimum sebelum pajak [II Bab 11 hlm. 253]: rata-rata 7 tahun / tahun terburuk */
export const II_COVERAGE_MIN = {
  utility: { avg7: 4, worst: 3 },
  railroad: { avg7: 5, worst: 4 },
  industrial: { avg7: 7, worst: 5 },
  retail: { avg7: 5, worst: 4 },
  other: { avg7: 7, worst: 5 },
};
