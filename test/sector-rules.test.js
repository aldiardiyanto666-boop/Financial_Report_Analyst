import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAnalysis } from '../src/engine/index.js';
import { sectorAnalysis, detectSubsector } from '../src/engine/sector-rules.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const byId = (r) => Object.fromEntries(r.metrics.map((m) => [m.id, m]));

test('subsektor: dari company.subsector, atau ditebak dari neraca', () => {
  assert.equal(detectSubsector({ sector: 'financial', subsector: 'insurance' }), 'insurance');
  assert.equal(detectSubsector({ sector: 'financial' }, { customerDeposits: 10 }), 'bank');
  assert.equal(detectSubsector({ sector: 'financial' }, {}), 'financial');
  assert.equal(detectSubsector({ sector: 'industrial' }, { realEstateAssets: 40, totalAssets: 100 }), 'property');
  assert.equal(detectSubsector({ sector: 'industrial' }, { totalAssets: 100 }), null);
});

test('bank: LDR, biaya kredit, ROA, dan CAR/NPL dari isian pengguna', () => {
  const r = sectorAnalysis({
    company: { sector: 'financial', subsector: 'bank' },
    latest: { balanceSheet: { grossLoans: 800, customerDeposits: 1000, loanLossAllowance: 30, totalAssets: 1200, totalEquity: 180 } },
    before: { balanceSheet: { grossLoans: 700, totalAssets: 1000 } },
    flows: { incomeStatement: { netIncome: 33, creditLossExpense: 7.5, interestIncome: 90, interestExpense: 30 } },
    derived: {},
    opts: { bankCarPct: '20', bankNplPct: '6' },
  });
  const m = byId(r);
  assert.equal(r.type, 'bank');
  close(m.ldr.value, 0.8);
  assert.equal(m.ldr.level, 'baik');
  close(m.costOfCredit.value, 0.01); // 7,5 / rata-rata (800, 700)
  close(m.roa.value, 0.03); // 33 / rata-rata (1200, 1000)
  close(m.niiAssets.value, 60 / 1100);
  close(m.eqAssets.value, 0.15);
  close(m.car.value, 0.2);
  assert.equal(m.npl.level, 'lemah');
  assert.match(r.summary, /perlu perhatian: NPL gross 6%/);
});

test('properti: utang/ekuitas dan coverage bunga, ringkasan memakai satuan x', () => {
  const r = sectorAnalysis({
    company: { sector: 'industrial', subsector: 'property' },
    latest: { balanceSheet: { realEstateAssets: 500, totalAssets: 1000, equityParent: 400 } },
    before: null,
    flows: { incomeStatement: { netIncome: 30, pretaxIncome: 40, interestExpense: 40 } },
    derived: { debt: 600 },
  });
  const m = byId(r);
  close(m.de.value, 1.5);
  close(m.icr.value, 2);
  assert.equal(m.de.level, 'lemah');
  assert.match(r.summary, /Utang berbunga \/ ekuitas 1,5x/);
});

test('asuransi: rasio klaim', () => {
  const r = sectorAnalysis({
    company: { sector: 'financial', subsector: 'insurance' },
    latest: { balanceSheet: { totalAssets: 1000, totalEquity: 250 } },
    flows: { incomeStatement: { netIncome: 25, insurancePremiums: 400, insuranceClaims: 220 } },
    derived: {},
  });
  close(byId(r).claims.value, 0.55);
  assert.equal(r.level, 'baik');
});

test('BBCA: ukuran bank masuk ke hasil analisis dan kesimpulan', () => {
  const data = load('../examples/idx/BBCA.json');
  data.periods = data.periods.filter((p) => p.endDate <= '2025-12-31');
  const r = runAnalysis([{ name: 'BBCA', data }], { bankCarPct: 29.4 });
  assert.equal(r.sector.type, 'bank');
  const m = byId(r.sector);
  close(m.ldr.value, 970233234 / 1249058933);
  assert.equal(m.ldr.level, 'baik');
  assert.equal(m.car.level, 'baik');
  assert.match(r.conclusion.paragraphs.financial, /ukuran khusus sektor/);
});

test('perusahaan industri biasa: tanpa ukuran khusus sektor', () => {
  const r = runAnalysis([{ name: 'ASII', data: load('../examples/idx/ASII.json') }]);
  assert.equal(r.sector, null);
});
