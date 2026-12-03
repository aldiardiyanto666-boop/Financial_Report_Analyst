// Basis tahunan untuk angka arus (laba rugi, arus kas).
// Rumus Graham memakai laba tahunan (P/E, earnings yield, coverage, perputaran persediaan, umur piutang).
// Urutan prioritas untuk periode yang tidak setahun penuh:
//   1. TTM  = FY tahun lalu + YTD sekarang - YTD periode sama tahun lalu (paling akurat)
//   2. TTM gabungan = beberapa periode berurutan yang tidak tumpang tindih, total 12 bulan
//   3. Disetahunkan = angka periode x 12 / bulan (ditandai: bias musiman)
// Angka neraca TIDAK PERNAH disetahunkan.

import { INCOME_FIELDS, CASHFLOW_FIELDS } from './fields.js';

const FLOW_IS = Object.entries(INCOME_FIELDS)
  .filter(([, d]) => d.kind === 'flow')
  .map(([k]) => k);
const FLOW_CF = Object.entries(CASHFLOW_FIELDS)
  .filter(([, d]) => d.kind === 'flow')
  .map(([k]) => k);

function combine(parts) {
  // parts: [{ period, sign }]; field hanya dihasilkan bila semua bagian memilikinya
  const out = { incomeStatement: {}, cashFlow: {}, dividendsPerShare: undefined };
  const sections = [
    ['incomeStatement', FLOW_IS],
    ['cashFlow', FLOW_CF],
  ];
  for (const [sec, keys] of sections) {
    for (const k of keys) {
      if (parts.every(({ period }) => typeof period[sec][k] === 'number')) {
        out[sec][k] = parts.reduce((s, { period, sign }) => s + sign * period[sec][k], 0);
      }
    }
  }
  if (parts.every(({ period }) => typeof period.dividendsPerShare === 'number')) {
    out.dividendsPerShare = parts.reduce((s, { period, sign }) => s + sign * period.dividendsPerShare, 0);
  }
  return out;
}

function scale(period, factor) {
  const out = { incomeStatement: {}, cashFlow: {}, dividendsPerShare: undefined };
  for (const k of FLOW_IS) if (typeof period.incomeStatement[k] === 'number') out.incomeStatement[k] = period.incomeStatement[k] * factor;
  for (const k of FLOW_CF) if (typeof period.cashFlow[k] === 'number') out.cashFlow[k] = period.cashFlow[k] * factor;
  if (typeof period.dividendsPerShare === 'number') out.dividendsPerShare = period.dividendsPerShare * factor;
  return out;
}

export function annualizeFactor(months) {
  return 12 / months;
}

/**
 * @param {Array} periods periode ternormalisasi (lihat normalize.js)
 * @param {object} target periode yang akan dijadikan basis
 * @returns {{ method: 'FY'|'TTM'|'TTM_CHAIN'|'ANNUALIZED', factor: number, components: string[], flows: object, warnings: string[] }}
 */
export function annualBasis(periods, target) {
  const warnings = [];
  if (target.months === 12) {
    return { method: 'FY', factor: 1, components: [target.label], flows: combine([{ period: target, sign: 1 }]), warnings };
  }

  // 1. TTM: FY yang berakhir sebelum target, dan periode komparatif dengan bulan sama 12 bulan lalu
  const fy = periods
    .filter((p) => p.months === 12 && p.endYm < target.endYm && p.endYm > target.endYm - 12)
    .sort((a, b) => b.endYm - a.endYm)[0];
  if (fy) {
    const prior = periods.find((p) => p.months === target.months && p.endYm === target.endYm - 12);
    if (prior && prior.startYm === fy.startYm && target.startYm === fy.endYm) {
      // YTD sekarang dimulai tepat setelah FY berakhir, YTD lalu dimulai bersama FY
      const flows = combine([
        { period: fy, sign: 1 },
        { period: target, sign: 1 },
        { period: prior, sign: -1 },
      ]);
      return { method: 'TTM', factor: 1, components: [`${fy.label} + ${target.label} - ${prior.label}`], flows, warnings };
    }
  }

  // 2. Rangkai periode berurutan mundur sampai 12 bulan
  const chain = [target];
  let start = target.startYm;
  let total = target.months;
  while (total < 12) {
    const prev = periods
      .filter((p) => p.endYm === start && p.months <= 12 - total)
      .sort((a, b) => b.months - a.months)[0];
    if (!prev) break;
    chain.push(prev);
    start = prev.startYm;
    total += prev.months;
  }
  if (total === 12) {
    const flows = combine(chain.map((period) => ({ period, sign: 1 })));
    return { method: 'TTM_CHAIN', factor: 1, components: chain.map((p) => p.label).reverse(), flows, warnings };
  }

  // 3. Disetahunkan
  const factor = annualizeFactor(target.months);
  warnings.push(
    `Laba rugi ${target.label} (${target.months} bulan) DISETAHUNKAN x${factor.toFixed(2)}. ` +
      'Hasil bisa bias karena musiman dan pos tidak berulang; lebih baik tambahkan laporan tahunan terakhir ' +
      'dan periode yang sama tahun lalu agar bisa dihitung TTM.',
  );
  return { method: 'ANNUALIZED', factor, components: [target.label], flows: scale(target, factor), warnings };
}
