// Validasi dan normalisasi dokumen input (lihat docs/SKEMA_JSON.md).
// - Mengalikan semua angka rupiah dengan `unit` (mis. 1000000 untuk "dalam jutaan Rupiah").
// - Menentukan `months` dari `type` bila tidak diisi.
// - Menggabungkan beberapa dokumen (satu per PDF) menjadi satu set periode.

import {
  INCOME_FIELDS,
  BALANCE_FIELDS,
  CASHFLOW_FIELDS,
  PERIOD_FIELDS,
  HISTORY_FIELDS,
  SECTORS,
  PERIOD_TYPES,
} from './fields.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Angka yang terlanjur berupa teks. Format laporan Indonesia: titik = ribuan, koma = desimal,
 * kurung = negatif. Contoh: "1.234.567" -> 1234567, "(2.500)" -> -2500, "12,5" -> 12.5, "1,234,567" -> 1234567.
 */
export function parseNumberText(raw, path, warnings) {
  let t = String(raw).trim().replace(/\s|Rp/gi, '');
  let neg = false;
  if (/^\(.*\)$/.test(t)) {
    neg = true;
    t = t.slice(1, -1);
  }
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^-?\d+,\d+$/.test(t)) t = t.replace(',', '.');
  const n = Number(t);
  if (Number.isFinite(n) && warnings) warnings.push(`${path} berupa teks "${raw}", dibaca sebagai ${neg ? -n : n}. Sebaiknya tulis sebagai angka JSON.`);
  return neg ? -n : n;
}

function scaleSection(src, fields, unit, path, warnings) {
  const out = {};
  if (src == null) return out;
  if (typeof src !== 'object') {
    warnings.push(`${path} bukan objek, diabaikan.`);
    return out;
  }
  for (const [key, raw] of Object.entries(src)) {
    const def = fields[key];
    if (!def) {
      warnings.push(`Field tidak dikenal ${path}.${key} diabaikan.`);
      continue;
    }
    if (raw === null || raw === undefined || raw === '') continue;
    const v = typeof raw === 'string' ? parseNumberText(raw, `${path}.${key}`, warnings) : raw;
    if (!isNum(v)) {
      warnings.push(`${path}.${key} bukan angka (${JSON.stringify(raw)}), diabaikan.`);
      continue;
    }
    out[key] = def.kind === 'flow' || def.kind === 'stock' ? v * unit : v;
  }
  return out;
}

function parseYm(dateStr) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(String(dateStr || ''));
  if (!m) return null;
  return Number(m[1]) * 12 + (Number(m[2]) - 1);
}

/** Normalisasi satu dokumen. Mengembalikan { doc, errors, warnings }. */
export function normalizeDocument(input, sourceName = 'input') {
  const errors = [];
  const warnings = [];
  if (!input || typeof input !== 'object') {
    return { doc: null, errors: [`${sourceName}: bukan objek JSON.`], warnings };
  }
  const unit = input.unit == null ? 1 : Number(input.unit);
  if (!isNum(unit) || unit <= 0) errors.push(`${sourceName}: "unit" harus angka positif (1, 1000, 1000000, ...).`);

  const company = { ...(input.company || {}) };
  if (!company.sector) company.sector = 'industrial';
  if (!SECTORS.includes(company.sector)) {
    warnings.push(`${sourceName}: sektor "${company.sector}" tidak dikenal, dipakai "other".`);
    company.sector = 'other';
  }
  if (!company.currency) company.currency = 'IDR';
  if (!company.fiscalYearEndMonth) company.fiscalYearEndMonth = 12;

  const periods = [];
  (Array.isArray(input.periods) ? input.periods : []).forEach((p, i) => {
    const path = `${sourceName}.periods[${i}]`;
    const type = p.type || 'CUSTOM';
    if (!(type in PERIOD_TYPES)) warnings.push(`${path}: type "${type}" tidak dikenal.`);
    const months = p.months ?? PERIOD_TYPES[type] ?? null;
    if (!isNum(months) || months <= 0 || months > 12) {
      errors.push(`${path}: "months" (jumlah bulan yang dicakup laba rugi) wajib 1-12.`);
      return;
    }
    const endYm = parseYm(p.endDate);
    if (endYm == null) {
      errors.push(`${path}: "endDate" wajib format YYYY-MM-DD.`);
      return;
    }
    const period = {
      label: p.label || `${type} ${p.endDate}`,
      type,
      months,
      endDate: p.endDate,
      endYm,
      startYm: endYm - months, // bulan sebelum bulan pertama periode
      audited: p.audited ?? null,
      source: p.source || sourceName,
      incomeStatement: scaleSection(p.incomeStatement, INCOME_FIELDS, unit, `${path}.incomeStatement`, warnings),
      balanceSheet: scaleSection(p.balanceSheet, BALANCE_FIELDS, unit, `${path}.balanceSheet`, warnings),
      cashFlow: scaleSection(p.cashFlow, CASHFLOW_FIELDS, unit, `${path}.cashFlow`, warnings),
      ...scaleSection(
        { sharesOutstanding: p.sharesOutstanding, dividendsPerShare: p.dividendsPerShare },
        PERIOD_FIELDS,
        unit,
        path,
        warnings,
      ),
    };
    periods.push(period);
  });
  if (periods.length === 0 && errors.length === 0) errors.push(`${sourceName}: tidak ada periode yang valid di "periods".`);

  const history = (Array.isArray(input.historicalSummary) ? input.historicalSummary : [])
    .map((h, i) => scaleSection(h, HISTORY_FIELDS, unit, `${sourceName}.historicalSummary[${i}]`, warnings))
    .filter((h) => isNum(h.year));

  const SENT = ['positif', 'netral', 'negatif'];
  const newsNotes = (Array.isArray(input.newsNotes) ? input.newsNotes : [])
    .filter((n) => n && typeof n.summary === 'string' && n.summary.trim())
    .map((n) => ({
      date: n.date || null,
      source: n.source || null,
      url: n.url || null,
      summary: n.summary.trim(),
      sentiment: SENT.includes(n.sentiment) ? n.sentiment : 'netral',
      riskFlag: Boolean(n.riskFlag),
    }));

  return {
    doc: {
      company,
      newsNotes,
      periods,
      history,
      market: input.market ? { ...input.market } : {},
      assumptions: input.assumptions ? { ...input.assumptions } : {},
    },
    errors,
    warnings,
  };
}

/**
 * Gabungkan beberapa dokumen (mis. satu JSON per PDF). Periode dengan endDate + months sama:
 * dokumen yang belakangan menang (diberi peringatan). company/market/assumptions: nilai yang belakangan
 * mengisi atau menimpa.
 */
export function mergeDocuments(inputs) {
  const errors = [];
  const warnings = [];
  const merged = { company: {}, periods: [], history: [], market: {}, assumptions: {}, newsNotes: [] };
  const byKey = new Map();
  const histByYear = new Map();
  inputs.forEach(({ data, name }, idx) => {
    const r = normalizeDocument(data, name || `file${idx + 1}`);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
    if (!r.doc) return;
    for (const [k, v] of Object.entries(r.doc.company)) if (v != null && v !== '') merged.company[k] = v;
    Object.assign(merged.market, r.doc.market);
    Object.assign(merged.assumptions, r.doc.assumptions);
    merged.newsNotes.push(...r.doc.newsNotes);
    for (const p of r.doc.periods) {
      const key = `${p.endDate}|${p.months}`;
      if (byKey.has(key)) warnings.push(`Periode ${p.label} muncul lebih dari sekali; dipakai versi dari ${p.source}.`);
      byKey.set(key, p);
    }
    for (const h of r.doc.history) histByYear.set(h.year, { ...(histByYear.get(h.year) || {}), ...h });
  });
  if (!merged.company.sector) merged.company.sector = 'industrial';
  if (!merged.company.fiscalYearEndMonth) merged.company.fiscalYearEndMonth = 12;
  merged.periods = [...byKey.values()].sort((a, b) => a.endYm - b.endYm || a.months - b.months);
  merged.history = [...histByYear.values()].sort((a, b) => a.year - b.year);
  return { doc: merged, errors, warnings };
}
