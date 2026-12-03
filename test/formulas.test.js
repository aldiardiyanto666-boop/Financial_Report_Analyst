// Contoh angka asli dari buku. [IFS] = Graham & Meredith 1937 (hlm. cetak), [II] = The Intelligent Investor (hlm. PDF).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/engine/formulas.js';

const near = (actual, expected, tol = 0.005, msg) => assert.ok(Math.abs(actual - expected) <= tol, `${msg || ''} expected ${expected}, got ${actual}`);

test('[IFS hlm. 4] ekuitas = aset - kewajiban: 5.000.000 - 4.000.000', () => {
  assert.equal(F.workingCapital(5_000_000, 4_000_000), 1_000_000);
});

test('[IFS hlm. 34] current ratio 500.000 / 100.000 = 5', () => {
  assert.equal(F.currentRatio(500_000, 100_000), 5);
});

test('[IFS hlm. 50-51] contoh 1: nilai buku berwujud 76,47 dan termasuk takberwujud 105,88 per saham', () => {
  const equity = 1_700_000 + 100_000;
  const tangible = F.tangibleCommonEquity({ equityParent: equity, intangibleAssets: 500_000 });
  assert.equal(tangible, 1_300_000);
  near(F.perShare(tangible, 17_000), 76.47, 0.005);
  near(F.perShare(equity, 17_000), 105.88, 0.005);
});

test('[IFS hlm. 52-53] contoh 2: obligasi $2.600 per $1.000, preferen $133,33, saham biasa $10', () => {
  // obligasi 500.000, preferen 600.000 (6.000 lembar, likuidasi $105), saham biasa 600.000 (17.000 lembar), surplus 100.000, goodwill 500.000
  const forBonds = F.assetsAvailableForSecurity(500_000 + 600_000 + 600_000 + 100_000, 500_000);
  assert.equal(forBonds, 1_300_000);
  assert.equal((forBonds / 500_000) * 1000, 2600);
  const forPref = F.assetsAvailableForSecurity(600_000 + 600_000 + 100_000, 500_000);
  near(F.perShare(forPref, 6_000), 133.33, 0.005);
  const common = F.tangibleCommonEquity({
    equityParent: 600_000 + 600_000 + 100_000,
    intangibleAssets: 500_000,
    preferredLiquidationValue: 6_000 * 105,
  });
  assert.equal(common, 170_000);
  near(F.perShare(common, 17_000), 10, 1e-9);
});

test('[IFS hlm. 53, 103] effective par: $8 / 5% = $160; $2,40 / 6% = $40', () => {
  near(F.effectivePar(8, 0.05), 160, 1e-9);
  near(F.effectivePar(2.4, 0.06), 40, 1e-9);
});

test('[IFS hlm. 95-96] kapitalisasi beban tetap: 100.000 / 4% = 2.500.000', () => {
  near(F.capitalizedFixedCharges(100_000, 0.04), 2_500_000, 1e-6);
});

test('[catatan NCAV] (900 - 300) - 200 - 100 = 300; 30 per saham; harga 18 = 60% NCAV', () => {
  const v = F.ncav({ totalCurrentAssets: 900, totalCurrentLiabilities: 300, longTermDebt: 200, preferredLiquidationValue: 100 });
  assert.equal(v, 300);
  assert.equal(F.perShare(v, 10), 30);
  near(18 / 30, 0.6, 1e-9);
});

test('[IFS hlm. 66] coverage 1935: American Gas & Electric, American Rolling Mill, Union Pacific', () => {
  // Buku kadang membulatkan, kadang memotong ke 2 desimal (mis. 2,7358 ditulis 2,73), jadi toleransi 0,01.
  const T = 0.01;
  near(F.timesFixedChargesEarned(24_159_761, 13_603_319), 1.78, T, 'AG&E bunga');
  near(F.timesFixedChargesEarned(24_159_761, 15_737_057), 1.54, T, 'AG&E preferen');
  near(F.timesFixedChargesEarned(6_793_000, 2_483_000), 2.73, T, 'Rolling Mill bunga');
  near(F.timesFixedChargesEarned(6_793_000, 2_595_000), 2.61, T, 'Rolling Mill preferen');
  near(F.timesFixedChargesEarned(33_055_000, 14_520_000), 2.28, T, 'UP bunga');
  near(F.timesFixedChargesEarned(33_055_000, 18_502_000), 1.79, T, 'UP preferen');
  // EPS dari saldo untuk saham biasa
  near(F.perShare(8_422_704, 4_482_738), 1.88, T);
  near(F.perShare(4_198_000, 1_853_000), 2.26, T);
  near(F.perShare(14_553_000, 2_223_000), 6.55, T);
});

test('[IFS hlm. 104-105, 110] factor of safety 75%; margin of safety coverage 1,75 = 42 6/7%', () => {
  near(F.factorOfSafety(175_000 / 100_000), 0.75, 1e-9);
  near(F.marginOfSafetyIFS(1.75), 3 / 7, 1e-9);
});

test('[IFS hlm. 16] penyusutan garis lurus (100.000 - 10.000) / 6 = 15.000', () => {
  assert.equal((100_000 - 10_000) / 6, 15_000);
});

test('[IFS hlm. 102-103] dividend yield 4/80 = 5%, earnings yield 6/50 = 12%, P/E 84/7 = 12', () => {
  near(F.dividendYield(4, 80), 0.05, 1e-12);
  near(F.earningsYield(6, 50), 0.12, 1e-12);
  near(F.priceEarnings(84, 7), 12, 1e-12);
  near(F.priceEarnings(50, 6), 8 + 1 / 3, 1e-9);
});

test('[II Bab 11 hlm. 262] V = EPS x (8,5 + 2g): EPS 2, g 5 -> 37', () => {
  assert.equal(F.grahamGrowthValue(2, 5), 37);
  assert.equal(F.grahamGrowthValue(2, 0), 17);
});

test('[II Bab 14 hlm. 306-307] batas P/E x P/B 22,5: EPS 2, BV 20 -> 30', () => {
  assert.equal(F.grahamNumber(2, 20), 30);
  assert.equal(F.grahamNumber(-1, 20), null);
});

test('[II Bab 14 hlm. 307-308] obligasi AA 7,5% -> P/E maksimum 13,3', () => {
  near(F.maxPEFromBondYield(0.075), 13.33, 0.005);
});

test('[II Bab 20 hlm. 456-458] earnings yield 9% - obligasi 4% = 5%/tahun, ~50% dalam 10 tahun', () => {
  near(F.earningsYieldSpread(0.09, 0.04), 0.05, 1e-12);
  near(F.earningsYieldSpread(0.09, 0.04) * 10, 0.5, 1e-12);
});

test('[II Bab 11 hlm. 261] perusahaan sekunder: 12 x laba $3 = 18 x dividen $2 = 36', () => {
  assert.equal(12 * 3, 18 * 2);
});

test('[II Bab 7 hlm. 160, Bab 15 hlm. 333] bargain >= 150% harga; net-net <= 2/3 NCAV', () => {
  assert.equal(F.isBargain(150, 100), true);
  assert.equal(F.isBargain(149, 100), false);
  near(F.netNetBuyLimit(30), 20, 1e-12);
});

test('[II Bab 11 hlm. 253] coverage preferen: dividen preferen dikali dua', () => {
  near(F.preferredCoveragePreTaxII(1000, 100, 50), 5, 1e-12);
});

test('fungsi mengembalikan null bila data kurang atau pembagi nol', () => {
  assert.equal(F.currentRatio(100, 0), null);
  assert.equal(F.currentRatio(undefined, 10), null);
  assert.equal(F.quickRatio(100, null, 50), null);
  assert.equal(F.priceEarnings(100, -2), null);
});
