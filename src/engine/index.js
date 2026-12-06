// Titik masuk mesin perhitungan. Dipakai oleh halaman web (app.js) dan CLI (src/cli.js).
export { normalizeDocument, mergeDocuments } from './normalize.js';
export { annualBasis, annualizeFactor } from './periods.js';
export { analyze, annualSeries, derive } from './analyze.js';
export { parsePriceCsv, fetchPriceFromCsvUrl, googleFinanceSymbol, priceChanges } from './price.js';
export * as formulas from './formulas.js';
export { riskScore, altmanZ, altmanZDoublePrime, earningsConsistency } from './risk.js';
export { summarizeForHistory, addToHistory } from './history.js';

import { mergeDocuments } from './normalize.js';
import { analyze } from './analyze.js';
import { buildConclusion } from './conclusion.js';

/** Satu langkah: daftar { name, data } JSON -> laporan. Melempar Error bila ada kesalahan input. */
export function runAnalysis(files, opts = {}) {
  const { doc, errors, warnings } = mergeDocuments(files);
  if (errors.length) {
    const err = new Error(`Input tidak valid:\n- ${errors.join('\n- ')}`);
    err.errors = errors;
    throw err;
  }
  const report = analyze(doc, opts);
  report.warnings = [...warnings, ...report.warnings];
  report.conclusion = buildConclusion(report);
  return report;
}
export { uploadAdvice, latestPublishedInterim, latestPublishedAnnual } from './advice.js';
export { autoPriceFor, autoPriceUrl, fetchAutoPrices } from './price.js';
export { buildConclusion } from './conclusion.js';
export { fairValueVerdict, FAIR_STATUS } from './fair-value.js';
export { marketHistoryUrl, universeUrl, sbnUrl, dividendsByYear, dividendStreak, marketHistoryRows, supplementWithMarketData } from './market-data.js';
export { estimateGrowth, AUTO_G_CAP } from './growth.js';
export { qualityRatios, piotroski, earningsQuality, returnOnEquity, returnOnInvestedCapital, investedCapital, effectiveTaxRate, DEFAULT_TAX_RATE } from './quality.js';
export { actionVerdict, dataConfidence, ACTIONS } from './action.js';
