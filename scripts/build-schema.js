// Membuat schema/financial-report.schema.json dari src/engine/fields.js.
// Jalankan: node scripts/build-schema.js   (test memastikan file selalu sinkron)
import { writeFileSync } from 'node:fs';
import { INCOME_FIELDS, BALANCE_FIELDS, CASHFLOW_FIELDS, HISTORY_FIELDS, SECTORS, PERIOD_TYPES } from '../src/engine/fields.js';

const numProps = (fields) =>
  Object.fromEntries(Object.entries(fields).map(([k, d]) => [k, { type: ['number', 'null'], description: d.label }]));

export function buildSchema() {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'financial-report.schema.json',
    title: 'Laporan keuangan untuk mesin Graham',
    description: 'Lihat docs/SKEMA_JSON.md. Angka rupiah ditulis dalam satuan `unit`; angka per saham dan jumlah lembar tidak.',
    type: 'object',
    required: ['periods'],
    properties: {
      schemaVersion: { const: '1.0' },
      unit: { type: 'number', exclusiveMinimum: 0, default: 1, description: 'Pengali angka rupiah: 1, 1000 (ribuan), 1000000 (jutaan), 1000000000 (miliaran)' },
      company: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          ticker: { type: 'string', description: 'Kode saham IDX, mis. BBCA' },
          exchange: { type: 'string', default: 'IDX' },
          sector: { enum: SECTORS, default: 'industrial' },
          currency: { type: 'string', default: 'IDR' },
          fiscalYearEndMonth: { type: 'integer', minimum: 1, maximum: 12, default: 12 },
          consecutiveDividendYears: { type: 'integer', minimum: 0, description: 'Opsional: berapa tahun berturut-turut dividen dibayar' },
        },
      },
      periods: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          required: ['endDate'],
          properties: {
            label: { type: 'string' },
            type: { enum: Object.keys(PERIOD_TYPES) },
            months: { type: 'integer', minimum: 1, maximum: 12, description: 'Jumlah bulan yang dicakup laba rugi & arus kas. Wajib untuk CUSTOM.' },
            endDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            audited: { type: ['boolean', 'null'] },
            source: { type: 'string' },
            sharesOutstanding: { type: ['number', 'null'], description: 'Lembar saham beredar (bukan dalam unit)' },
            dividendsPerShare: { type: ['number', 'null'], description: 'Dividen tunai per saham yang DIBAYAR selama periode ini' },
            incomeStatement: { type: 'object', additionalProperties: false, properties: numProps(INCOME_FIELDS) },
            balanceSheet: { type: 'object', additionalProperties: false, properties: numProps(BALANCE_FIELDS) },
            cashFlow: { type: 'object', additionalProperties: false, properties: numProps(CASHFLOW_FIELDS) },
          },
        },
      },
      historicalSummary: {
        type: 'array',
        description: 'Opsional: ikhtisar keuangan multi-tahun (mis. 5-10 tahun dari laporan tahunan)',
        items: { type: 'object', required: ['year'], properties: numProps(HISTORY_FIELDS) },
      },
      market: {
        type: 'object',
        properties: { price: { type: 'number' }, priceDate: { type: 'string' }, source: { type: 'string' } },
      },
      assumptions: {
        type: 'object',
        properties: {
          growthRatePct: { type: 'number' },
          bondYieldPct: { type: 'number' },
          aaaYieldPct: { type: 'number' },
          minRevenueForSize: { type: 'number' },
        },
      },
      newsNotes: {
        type: 'array',
        items: {
          type: 'object',
          required: ['summary'],
          properties: {
            date: { type: 'string' },
            source: { type: 'string' },
            url: { type: 'string' },
            summary: { type: 'string' },
            sentiment: { enum: ['positif', 'netral', 'negatif'] },
            riskFlag: { type: 'boolean' },
          },
        },
      },
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(new URL('../schema/financial-report.schema.json', import.meta.url), JSON.stringify(buildSchema(), null, 2) + '\n');
  console.log('schema/financial-report.schema.json diperbarui');
}
