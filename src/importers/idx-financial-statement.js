// Mengubah file Excel "FinancialStatement-<tahun>-<periode>-<KODE>.xlsx" dari situs IDX
// (versi Excel dari XBRL laporan keuangan) menjadi dokumen JSON skema 1.0.
//
// File IDX berisi beberapa sheet berkode taksonomi:
//   1000000            informasi umum (nama, kode, sektor, tanggal, pembulatan, audit)
//   x210000 / x220000  laporan posisi keuangan (lancar/tidak lancar, atau urutan likuiditas)
//   x311000 ... x322000 laporan laba rugi (per fungsi / per sifat)
//   x510000 / x520000  laporan arus kas (langsung / tidak langsung)
// x = 1 umum, 2 properti, 3 infrastruktur, 4 bank, 5 pembiayaan, 6 sekuritas, 8 asuransi, dst.
// Template hanya diisi satu varian per laporan, jadi dipilih sheet yang paling banyak berisi angka.
//
// Setiap baris sheet laporan: [label Indonesia, nilai periode berjalan, nilai pembanding, label Inggris].
// Pemetaan memakai label Inggris karena baku di taksonomi IDX.

import { readXlsx } from './xlsx.js';

const ROUNDING = [
  [/triliun|trillion/i, 1e12],
  [/miliar|billion/i, 1e9],
  [/juta|million/i, 1e6],
  [/ribu|thousand/i, 1e3],
  [/penuh|full|satuan|rupiah/i, 1],
];

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function generalInfo(rows) {
  const info = {};
  for (const r of rows || []) {
    const key = typeof r[2] === 'string' ? r[2] : null;
    if (key && r[1] != null) info[key] = r[1];
  }
  return info;
}

// Ubah sheet laporan menjadi { header: [kolom1, kolom2], items: [{label, cur, prior}] }.
function statement(rows) {
  let header = [];
  const items = [];
  for (const r of rows) {
    if (r[0] == null && typeof r[1] === 'string' && /Instant|Duration/.test(r[1])) header = [r[1], r[2]];
    const label = typeof r[3] === 'string' ? r[3].trim() : null;
    if (!label) continue;
    if (!isNum(r[1]) && !isNum(r[2])) continue;
    items.push({ label, cur: isNum(r[1]) ? r[1] : null, prior: isNum(r[2]) ? r[2] : null });
  }
  return { header, items };
}

function pickSheet(sheets, codes) {
  let best = null;
  let bestCount = 0;
  for (const code of codes) {
    if (!sheets[code]) continue;
    const st = statement(sheets[code]);
    const count = st.items.filter((it) => (it.cur ?? 0) !== 0 || (it.prior ?? 0) !== 0).length;
    if (count > bestCount) { best = { code, ...st }; bestCount = count; }
  }
  return best;
}

// Penjumlah nilai baris yang labelnya cocok. Mengembalikan undefined bila tidak ada baris yang cocok.
function makeGetter(st, col) {
  const used = new Set();
  const sum = (test) => {
    let total;
    for (const it of st?.items || []) {
      const ok = typeof test === 'string' ? it.label === test : test.test(it.label);
      if (!ok) continue;
      const v = it[col];
      if (!isNum(v)) continue;
      used.add(it.label);
      total = (total ?? 0) + v;
    }
    return total;
  };
  const first = (...tests) => {
    for (const t of tests) {
      const v = sum(t);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  return { sum, first, used };
}

const neg = (v) => (v === undefined ? undefined : -v);
const add = (...vals) => (vals.every((v) => v === undefined) ? undefined : vals.reduce((s, v) => s + (v ?? 0), 0));

// Jenis usaha dari kode template taksonomi IDX, dipakai aturan analisis per sektor (src/engine/sector-rules.js).
const SUBSECTOR_BY_PREFIX = { 2: 'property', 4: 'bank', 5: 'multifinance', 6: 'securities', 8: 'insurance' };

function mapSector(info, bank) {
  if (bank) return 'financial';
  const sector = String(info.Sector || '');
  const sub = String(info.Subsector || '') + ' ' + String(info.Industry || '');
  if (/financ/i.test(sector)) return 'financial';
  if (/insurance|asuransi/i.test(sub)) return 'financial';
  if (/retail/i.test(sub)) return 'retail';
  if (/telecom|utilit|electric|gas|water/i.test(sub)) return 'utility';
  if (/transport|toll|logistic|railroad/i.test(sub)) return 'railroad';
  if (/infrastructure/i.test(sector)) return 'utility';
  return 'industrial';
}

function monthsBetween(start, end) {
  const s = new Date(start + 'T00:00:00Z');
  const e = new Date(end + 'T00:00:00Z');
  return Math.round((e - s) / (1000 * 60 * 60 * 24 * 30.4375));
}

function periodType(months) {
  return { 12: 'FY', 9: '9M', 6: 'H1', 3: 'Q1' }[months] || 'CUSTOM';
}

function periodLabel(type, endDate) {
  const year = endDate.slice(0, 4);
  return type === 'CUSTOM' ? `${endDate}` : `${type}${year}`;
}

function incomeStatement(st, col, bank, unit) {
  const g = makeGetter(st, col);
  const out = {};
  if (bank) {
    out.revenue = add(
      g.sum('Interest income'),
      g.sum(/^Sharia (income|revenue)/),
      g.sum(/^Revenue from /),
      g.sum('Dividends income'),
      g.sum(/^Fees and commissions income/),
      g.sum('Other operating income'),
    );
    out.interestExpense = add(g.sum('Interest expenses'), g.sum(/^Sharia expenses/));
    out.interestIncome = add(g.sum('Interest income'), g.sum(/^Sharia (income|revenue)/));
    out.operatingIncome = g.first('Total profit from operation', 'Total profit (loss) from operation');
    // "Recovery of impairment loss of financial assets" bernilai negatif bila berupa beban.
    const recovery = g.first('Recovery of impairment loss of financial assets');
    if (recovery !== undefined) out.creditLossExpense = -recovery;
  } else {
    out.revenue = g.first('Sales and revenue', 'Revenue', 'Total revenue');
    out.costOfRevenue = g.first('Cost of sales and revenue', 'Cost of revenue');
    const selling = g.sum('Selling expenses');
    const ga = g.sum('General and administrative expenses');
    if (selling !== undefined || ga !== undefined) {
      out.operatingExpenses = add(selling, ga);
      if (out.revenue !== undefined && out.costOfRevenue !== undefined) {
        out.operatingIncome = out.revenue - out.costOfRevenue - out.operatingExpenses;
      }
    } else if (out.costOfRevenue === undefined) {
      // Laba rugi per sifat beban (mis. TLKM): jumlahkan baris beban usaha.
      const lines = (st?.items || []).filter((it) => /expenses$/i.test(it.label)
        && !/^(Interest|Finance|Tax|Other comprehensive)/i.test(it.label) && isNum(it[col]));
      if (lines.length) {
        out.operatingExpenses = lines.reduce((s, it) => s + it[col], 0) + (g.sum(/^Addition \(reversal\) of impairment loss/) ?? 0);
        if (out.revenue !== undefined) out.operatingIncome = out.revenue - out.operatingExpenses;
      }
    }
    out.interestExpense = g.first('Interest and finance costs', 'Finance costs', 'Interest expenses');
    out.interestIncome = add(g.sum('Finance income'), g.sum('Interest income'));
  }
  const premiums = g.first('Revenue from insurance premiums', 'Gross premiums written', 'Premium income');
  if (premiums) out.insurancePremiums = premiums;
  const claims = g.first('Claim expenses', 'Claims expenses', 'Gross claims');
  if (claims) out.insuranceClaims = Math.abs(claims);
  out.depreciationAmortization = g.first('Depreciation and amortisation expenses', 'Depreciation and amortization expenses');
  out.pretaxIncome = g.first('Total profit (loss) before tax');
  out.incomeTax = neg(g.first('Tax benefit (expenses)'));
  out.netIncome = g.first('Total profit (loss)');
  out.netIncomeParent = g.first('Profit (loss) attributable to parent entity');
  const discontinued = g.first('Profit (loss) from discontinued operations');
  if (discontinued) out.nonRecurringItems = discontinued;
  let eps = add(
    g.first('Basic earnings (loss) per share from continuing operations'),
    g.first('Basic earnings (loss) per share from discontinued operations'),
  );
  // Sebagian emiten ikut "membulatkan" EPS dengan satuan laporan (mis. 179,83 tertulis 1,7983E-07 miliar).
  if (eps !== undefined && unit > 1 && Math.abs(eps) > 0 && Math.abs(eps) < 0.01) eps *= unit;
  if (eps !== undefined) out.eps = Math.round(eps * 100) / 100;
  return out;
}

function balanceSheet(st, col, bank) {
  const g = makeGetter(st, col);
  const out = {};
  out.cash = g.first('Cash and cash equivalents', 'Cash');
  if (!bank) {
    out.shortTermInvestments = add(
      g.sum(/^Current (other )?financial assets/),
      g.sum(/^Short-term investments/),
      g.sum(/^Current (time deposits|investments)/),
    );
    out.receivables = add(
      g.sum(/^Trade receivables/),
      g.sum(/^Other receivables/),
      g.sum(/^Current .*receivables/),
    );
    out.inventory = g.first('Current inventories', 'Inventories');
    out.totalCurrentAssets = g.first('Total current assets');
    out.totalCurrentLiabilities = g.first('Total current liabilities');
    out.shortTermDebt = add(g.sum(/^Short[- ]term (bank loans|loans|borrowings|notes)/));
    out.currentPortionLongTermDebt = add(
      g.sum(/^Current maturities of (?!.*lease).*(loans|bonds|borrowings|notes|sukuk)/i),
    );
    out.longTermDebt = add(g.sum(/^Long[- ]term (?!.*lease)(?!.*post-employment).*(loans|bonds payable|borrowings|notes|sukuk)/i));
    out.leaseLiabilities = add(g.sum(/^Current maturities of (finance )?lease liabilities/), g.sum(/^Long[- ]term (finance )?lease liabilities/));
  }
  if (bank) {
    const LOANS = /^(Loans|Murabahah receivables|Istishna receivables|Ijarah receivables|Mudharabah financing|Musyarakah financing) (third|related) parties$/;
    out.grossLoans = g.sum(LOANS);
    out.loanLossAllowance = g.sum(/^Allowance for impairment losses for (loans|murabahah|istishna|ijarah|mudharabah|musyarakah)/);
    out.customerDeposits = add(
      g.sum(/^(Current accounts|Savings|Time deposits|Wadiah demand deposits|Wadiah saving deposits) (third|related) parties$/),
      g.sum(/^Mudharabah (current account|saving deposits|time deposits) (third|related) parties$/),
      g.sum('Sharia deposits'),
    );
  } else {
    out.realEstateAssets = add(g.sum(/real estate assets$/i), g.sum(/^(Current |Non-current )?land for development/i), g.sum(/^(Current |Non-current )?land bank/i));
    if (!out.realEstateAssets) delete out.realEstateAssets;
  }
  out.netFixedAssets = g.first('Property, plant, and equipment', 'Property and equipment');
  out.intangibleAssets = add(g.sum('Goodwill'), g.sum('Intangible assets other than goodwill'));
  const deferred = add(g.sum(/^Deferred charges/), g.sum('Other deferred charges'));
  if (deferred) out.deferredCharges = deferred;
  out.totalAssets = g.first('Total assets');
  out.totalLiabilities = g.first('Total liabilities');
  out.minorityInterest = g.first('Non-controlling interests');
  out.retainedEarnings = add(g.sum('Appropriated retained earnings'), g.sum('Unappropriated retained earnings'));
  out.equityParent = g.first('Total equity attributable to equity owners of parent entity');
  out.totalEquity = g.first('Total equity');
  return out;
}

function cashFlow(st, col) {
  const g = makeGetter(st, col);
  const out = {};
  out.operatingCashFlow = g.first('Total net cash flows received from (used in) operating activities');
  const capex = g.first(
    'Payments for acquisition of property, plant and equipment',
    'Payments for acquisition of property and equipment',
  );
  if (capex !== undefined) out.capitalExpenditure = capex;
  else {
    const net = g.first('Proceeds from disposal (acquisition) of property and equipment', 'Proceeds from disposal (acquisition) of property, plant and equipment');
    if (net !== undefined) out.capitalExpenditure = -net;
  }
  out.dividendsPaid = g.first('Dividends paid from financing activities', 'Dividends paid');
  return out;
}

// Dividen tunai untuk pemilik entitas induk dari laporan perubahan ekuitas (x410000 / x410000PY).
// Lebih tepat daripada arus kas konsolidasi yang ikut memuat dividen ke kepentingan nonpengendali.
function parentCashDividends(rows) {
  if (!rows) return undefined;
  const header = rows.find((r) => r.includes('Equity attributable to parent entity'));
  if (!header) return undefined;
  const col = header.indexOf('Equity attributable to parent entity');
  const row = rows.find((r) => r[r.length - 1] === 'Distributions of cash dividends'
    || r.includes('Distributions of cash dividends'));
  const v = row?.[col];
  return isNum(v) ? Math.abs(v) : undefined;
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

/**
 * @param {Record<string, any[][]>} sheets hasil readXlsx
 * @param {{fileName?: string}} [opts]
 * @returns {{doc: object, notes: string[]}}
 */
export function idxSheetsToDocument(sheets, opts = {}) {
  const notes = [];
  const info = generalInfo(sheets['1000000']);
  const ticker = String(info['Entity code'] || '').trim();
  if (!ticker) throw new Error('Sheet 1000000 (informasi umum) tidak ditemukan. Apakah ini file FinancialStatement dari IDX?');
  const prefix = Object.keys(sheets).map((n) => n.match(/^(\d)2[12]0000$/)).find(Boolean)?.[1];
  if (!prefix) throw new Error('Sheet laporan posisi keuangan (x210000/x220000) tidak ditemukan.');
  const bank = prefix === '4';
  const rounding = String(info['Level of rounding used in financial statements'] || '');
  const unit = (ROUNDING.find(([re]) => re.test(rounding)) || [null, null])[1];
  if (!unit) throw new Error(`Pembulatan "${rounding}" tidak dikenali.`);

  const bs = pickSheet(sheets, [`${prefix}210000`, `${prefix}220000`]);
  const is = pickSheet(sheets, [`${prefix}311000`, `${prefix}312000`, `${prefix}321000`, `${prefix}322000`]);
  const cf = pickSheet(sheets, [`${prefix}510000`, `${prefix}520000`]);

  const start = String(info['Current period start date'] || '');
  const end = String(info['Current period end date'] || '');
  const priorEnd = String(info['Prior period end date'] || '');
  const priorYearEnd = String(info['Prior year end date'] || '');
  const months = monthsBetween(start, end);
  const type = periodType(months);
  const audited = /^Diaudit|Audited/i.test(String(info['Type of report on financial statements'] || ''));
  const source = opts.fileName || `IDX ${ticker} ${end}`;

  let usedCashFlowDividends = false;
  const build = (col, endDate, withBalance, isPrior) => {
    const p = {
      label: periodLabel(type, endDate),
      type,
      months,
      endDate,
      audited: isPrior ? (type === 'FY' ? true : false) : audited,
      source: `${source}${isPrior ? ' (kolom pembanding)' : ''}`,
      incomeStatement: clean(incomeStatement(is, col, bank, unit)),
      cashFlow: clean(cashFlow(cf, col)),
    };
    if (withBalance) p.balanceSheet = clean(balanceSheet(bs, col, bank));
    const parentDiv = parentCashDividends(sheets[`${prefix}410000${col === 'prior' ? 'PY' : ''}`]);
    if (parentDiv !== undefined) p.cashFlow.dividendsPaid = parentDiv;
    else if (p.cashFlow.dividendsPaid !== undefined) usedCashFlowDividends = true;
    if (type === 'CUSTOM') delete p.type;
    const ni = p.incomeStatement.netIncomeParent;
    const eps = p.incomeStatement.eps;
    if (isNum(ni) && isNum(eps) && eps !== 0) {
      // IDX XBRL tidak memuat jumlah saham. Diturunkan dari laba induk / EPS dasar (rata-rata tertimbang).
      p.sharesOutstanding = Math.round((ni * unit) / eps / 1e6) * 1e6;
    }
    return p;
  };

  const periods = [build('cur', end, true, false)];
  // Kolom pembanding laba rugi/arus kas = periode yang sama tahun lalu (untuk TTM).
  // Neraca pembanding hanya ikut bila tanggalnya sama (laporan tahunan: 31 Des tahun lalu).
  const priorBalanceSame = bs?.header?.[1] && priorYearEnd === priorEnd;
  periods.push(build('prior', priorEnd, priorBalanceSame || type === 'FY', true));

  notes.push('sharesOutstanding diturunkan dari laba induk / EPS dasar (perkiraan; IDX XBRL tidak memuat jumlah saham).');
  notes.push(usedCashFlowDividends
    ? 'dividendsPaid dari arus kas konsolidasi; bisa termasuk dividen ke kepentingan nonpengendali.'
    : 'dividendsPaid = dividen tunai untuk pemilik entitas induk dari laporan perubahan ekuitas.');

  const doc = {
    schemaVersion: '1.0',
    unit,
    company: {
      name: String(info['Entity name'] || ticker).trim(),
      ticker,
      exchange: 'IDX',
      sector: mapSector(info, bank),
      ...(SUBSECTOR_BY_PREFIX[prefix] ? { subsector: SUBSECTOR_BY_PREFIX[prefix] } : {}),
      currency: /IDR|Rupiah/i.test(String(info['Description of presentation currency'] || 'IDR')) ? 'IDR' : 'USD',
      fiscalYearEndMonth: Number(priorYearEnd.slice(5, 7)) || 12,
    },
    periods,
  };
  return { doc, notes, meta: { bank, statements: { balance: bs?.code, income: is?.code, cashFlow: cf?.code } } };
}

/** Baca file .xlsx IDX (ArrayBuffer) dan ubah ke dokumen JSON. */
export async function idxXlsxToDocument(buffer, opts = {}) {
  return idxSheetsToDocument(await readXlsx(buffer), opts);
}

/** Gabungkan beberapa dokumen dari emiten yang sama; periode dengan label sama memakai versi terbaru/teraudit. */
export function mergeDocuments(docs) {
  if (!docs.length) return null;
  const units = new Set(docs.map((d) => d.unit));
  if (units.size > 1) throw new Error('Satuan (unit) berbeda antar file; gabungkan manual.');
  const byLabel = new Map();
  for (const d of docs) {
    for (const p of d.periods) {
      const existing = byLabel.get(p.label);
      // Utamakan kolom periode berjalan (bukan pembanding) dan yang memuat neraca.
      const score = (x) => (x.source.includes('pembanding') ? 0 : 2) + (x.balanceSheet ? 1 : 0);
      if (!existing || score(p) > score(existing)) byLabel.set(p.label, p);
    }
  }
  const periods = [...byLabel.values()].sort((a, b) => a.endDate.localeCompare(b.endDate) || a.months - b.months);
  return { ...docs[docs.length - 1], periods };
}
