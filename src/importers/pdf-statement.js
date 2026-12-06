// Membaca laporan keuangan PDF (laporan keuangan auditan / interim emiten IDX, bahasa Indonesia atau Inggris,
// termasuk format dua bahasa) dari baris teks hasil pdf-text.js, lalu menyusunnya menjadi dokumen JSON skema 1.0.
//
// Cara kerja (heuristik, karena tata letak PDF tiap emiten berbeda):
//   1. Cari halaman laporan posisi keuangan: baris "Jumlah aset" / "Total assets" yang memuat 2-3 angka
//      (ikhtisar 5 tahun di laporan tahunan memuat lebih banyak angka sehingga dilewati).
//   2. Setiap pos dicari dengan pola label Indonesia/Inggris di bagiannya (neraca, laba rugi, arus kas).
//      Angka pertama = periode berjalan, angka kedua = pembanding. Nomor catatan (angka kecil, "2c", "4,30") diabaikan.
//   3. Satuan ("dalam jutaan Rupiah"), tanggal, dan lama periode dibaca dari judul laporan.
// Hasilnya SELALU ditampilkan untuk diperiksa dan bisa diubah pengguna sebelum dipakai.

const MONTHS = {
  januari: 1, january: 1, jan: 1, februari: 2, february: 2, feb: 2, maret: 3, march: 3, mar: 3, april: 4, apr: 4,
  mei: 5, may: 5, juni: 6, june: 6, jun: 6, juli: 7, july: 7, jul: 7, agustus: 8, august: 8, aug: 8, agu: 8,
  september: 9, sep: 9, sept: 9, oktober: 10, october: 10, oct: 10, okt: 10, november: 11, nov: 11, nop: 11,
  desember: 12, december: 12, dec: 12, des: 12,
};
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

// Pola pos laporan. section: bs (neraca), is (laba rugi), cf (arus kas). mode sum = jumlahkan semua baris cocok.
// abs = simpan sebagai angka positif (beban). eps = angka per saham (boleh kecil/desimal).
export const PDF_FIELDS = [
  // Neraca
  { section: 'bs', group: 'balanceSheet', key: 'cash', re: /^(jumlah )?kas dan (setara kas|bank)|^cash and (cash )?equivalents|^cash and banks?/ },
  { section: 'bs', group: 'balanceSheet', key: 'shortTermInvestments', mode: 'sum', untilKey: 'totalCurrentAssets', re: /^(investasi jangka pendek|deposito berjangka|aset keuangan lancar lainnya)|^(short-term investments|time deposits|other current financial assets)/ },
  { section: 'bs', group: 'balanceSheet', key: 'receivables', mode: 'sum', untilKey: 'totalCurrentAssets', re: /^piutang (usaha|lain)|^(trade|other) receivables?|^accounts receivable/ },
  { section: 'bs', group: 'balanceSheet', key: 'inventory', untilKey: 'totalCurrentAssets', re: /^persediaan|^inventor(y|ies)/ },
  { section: 'bs', group: 'balanceSheet', key: 'totalCurrentAssets', re: /^(jumlah|total) aset lancar|^total current assets/ },
  { section: 'bs', group: 'balanceSheet', key: 'netFixedAssets', re: /^aset tetap|^fixed assets|^property,? plant,? and equipment|^property and equipment/ },
  { section: 'bs', group: 'balanceSheet', key: 'intangibleAssets', mode: 'sum', re: /^(goodwill|aset takberwujud|aset tak berwujud)|^intangible assets/ },
  { section: 'bs', group: 'balanceSheet', key: 'totalAssets', re: /^(jumlah|total) aset$|^(jumlah|total) aset (?!lancar|tidak)|^total assets/ },
  { section: 'bs', group: 'balanceSheet', key: 'shortTermDebt', mode: 'sum', untilKey: 'totalCurrentLiabilities', re: /^(utang|pinjaman) bank jangka pendek|^(utang|pinjaman) jangka pendek|^short-term (bank )?(loans|borrowings)/ },
  { section: 'bs', group: 'balanceSheet', key: 'currentPortionLongTermDebt', mode: 'sum', untilKey: 'totalCurrentLiabilities', re: /^(bagian lancar|bagian jangka pendek)(?!.*sewa)(?!.*lease).*(pinjaman|utang|obligasi|loan|bond)|^(liabilitas|utang|pinjaman).*jatuh tempo dalam (waktu )?satu tahun(?!.*sewa)|^current (maturities|portion) of (?!.*lease).*(loans|borrowings|bonds|debt)/ },
  { section: 'bs', group: 'balanceSheet', key: 'totalCurrentLiabilities', re: /^(jumlah|total) liabilitas jangka pendek|^total current liabilities/ },
  { section: 'bs', group: 'balanceSheet', key: 'longTermDebt', mode: 'sum', afterKey: 'totalCurrentLiabilities', re: /^(utang|pinjaman) (bank )?jangka panjang(?!.*sewa)|^utang obligasi|^obligasi dan sukuk|^long-term (bank )?(loans|borrowings|debts?)(?!.*lease)|^bonds payable/ },
  { section: 'bs', group: 'balanceSheet', key: 'totalLiabilities', re: /^(jumlah|total) liabilitas$|^(jumlah|total) liabilitas (?!jangka|dan)|^total liabilities(?! and)/ },
  // Saldo laba sering dirinci: "Saldo laba" (judul tanpa angka) lalu "Telah ditentukan penggunaannya" + "Belum ditentukan penggunaannya".
  { section: 'bs', group: 'balanceSheet', key: 'retainedEarnings', mode: 'sum', re: /^saldo laba|^retained earnings|^laba ditahan|^((telah |sudah )?ditentukan|belum ditentukan|tidak ditentukan) penggunaannya|^(appropriated|unappropriated)\b/ },
  { section: 'bs', group: 'balanceSheet', key: 'equityParent', re: /^(jumlah )?ekuitas yang (dapat )?diatribusikan kepada (para )?pemilik|^(total )?equity attributable to (the )?(equity )?(owners|holders) of the (parent|company)/ },
  { section: 'bs', group: 'balanceSheet', key: 'minorityInterest', re: /^kepentingan non[- ]?pengendali|^non[- ]?controlling interests?/ },
  { section: 'bs', group: 'balanceSheet', key: 'totalEquity', re: /^(jumlah|total) ekuitas$|^(jumlah|total) ekuitas (?!yang|dan)|^total equity(?! and| attributable)/ },
  // Neraca, khusus sektor (only = subsektor yang memakainya; hanya ditampilkan di tabel periksa untuk subsektor itu)
  { section: 'bs', group: 'balanceSheet', key: 'grossLoans', only: ['bank', 'multifinance'], mode: 'sum', untilKey: 'totalAssets', re: /^(kredit|pinjaman|pembiayaan) yang diberikan(?!.*(neto|bersih|cadangan))|^piutang pembiayaan konsumen(?!.*(neto|bersih))|^loans( to customers| receivables?)?$|^consumer financing receivables?$/ },
  { section: 'bs', group: 'balanceSheet', key: 'loanLossAllowance', only: ['bank', 'multifinance'], untilKey: 'totalAssets', abs: true, re: /^cadangan kerugian penurunan nilai(?!.*(aset non|surat))|^allowance for (impairment|expected credit) losses?/ },
  { section: 'bs', group: 'balanceSheet', key: 'customerDeposits', only: ['bank'], mode: 'sum', afterKey: 'totalAssets', re: /^(giro|tabungan|deposito berjangka|simpanan nasabah|dana syirkah temporer)(?! (pada|dari) bank)|^(current accounts|savings(?! from banks)|time deposits|deposits from customers)(?! (with|at|from) (other )?banks)/ },
  { section: 'bs', group: 'balanceSheet', key: 'realEstateAssets', only: ['property'], mode: 'sum', untilKey: 'totalAssets', re: /^(aset real estat|persediaan (real estat|properti)|tanah (yang belum dikembangkan|untuk (pengembangan|dikembangkan)))|^(real estate (assets|inventor(y|ies))|land (for|held for) development)/ },
  // Laba rugi
  { section: 'is', group: 'incomeStatement', key: 'revenue', re: /^(penjualan|pendapatan)( dan pendapatan usaha| usaha)?( (neto|bersih))?$|^(jumlah )?pendapatan( usaha)?( (neto|bersih))?$|^(net )?(revenues?|sales)$|^total revenues?$|^pendapatan bunga$|^interest income$/ },
  { section: 'is', group: 'incomeStatement', key: 'costOfRevenue', abs: true, re: /^beban pokok (penjualan|pendapatan)|^cost of (goods sold|revenues?|sales)/ },
  { section: 'is', group: 'incomeStatement', key: 'operatingIncome', re: /^laba (\(rugi\) )?(usaha|operasi(onal)?)$|^(operating (income|profit)|income from operations|profit from operations)/ },
  { section: 'is', group: 'incomeStatement', key: 'interestExpense', abs: true, re: /^beban (keuangan|bunga)|^(finance (costs?|expenses?)|interest expenses?)/ },
  { section: 'is', group: 'incomeStatement', key: 'interestIncome', re: /^(pendapatan|penghasilan) (keuangan|bunga)$|^(finance|interest) income$/ },
  { section: 'is', group: 'incomeStatement', key: 'pretaxIncome', re: /^laba (\(rugi\) )?sebelum (beban |manfaat )?(\(beban\) )?pajak|^(profit|income|earnings) (\(loss\) )?before (income )?tax/ },
  { section: 'is', group: 'incomeStatement', key: 'incomeTax', re: /^(\(beban\) |beban |manfaat )?(\(manfaat\) )?pajak penghasilan( - neto| neto|, neto)?$|^(beban|manfaat) pajak( - neto| neto)?$|^(income )?tax (expense|benefit)/ },
  { section: 'is', group: 'incomeStatement', key: 'netIncome', re: /^laba (\(rugi\) )?(bersih )?(tahun|periode) berjalan$|^laba (\(rugi\) )?bersih$|^(net )?(profit|income) (\(loss\) )?for the (year|period)$|^net income$/ },
  { section: 'is', group: 'incomeStatement', key: 'netIncomeParent', re: /^pemilik entitas induk|^(equity )?(owners|holders) of the (parent|company)/ },
  { section: 'is', group: 'incomeStatement', key: 'eps', eps: true, re: /laba (\(rugi\) )?(bersih )?per saham|^(basic )?earnings (\(loss\) )?per share/ },
  { section: 'is', group: 'incomeStatement', key: 'creditLossExpense', only: ['bank', 'multifinance'], abs: true, re: /^(beban|pembentukan|\(pembentukan\)) (kerugian|cadangan( kerugian)?) penurunan nilai|^(beban )?kerugian kredit ekspektasian|^(provision for |allowance for )?(impairment|expected credit) losses?( on financial assets)?$/ },
  { section: 'is', group: 'incomeStatement', key: 'insurancePremiums', only: ['insurance'], re: /^pendapatan premi( neto| bersih)?$|^premi (neto|bersih)$|^(net )?premiums? (income|earned|revenue)$/ },
  { section: 'is', group: 'incomeStatement', key: 'insuranceClaims', only: ['insurance'], abs: true, re: /^(jumlah )?(beban )?klaim( dan manfaat)?( neto| bersih)?$|^(net )?claims?( and benefits)?( expenses?)?$/ },
  // Arus kas
  { section: 'cf', group: 'cashFlow', key: 'operatingCashFlow', re: /^(arus )?kas (neto|bersih) (yang )?(diperoleh dari|digunakan untuk|dihasilkan dari|dari|untuk) aktivitas operasi|^net cash (flows? )?(provided by|from|generated from|used in) operating activities/ },
  { section: 'cf', group: 'cashFlow', key: 'capitalExpenditure', abs: true, afterKey: 'operatingCashFlow', re: /^(perolehan|pembelian|penambahan|pembayaran untuk (perolehan|pembelian)) aset tetap|^(acquisitions?|purchases?|additions?) (of|to) (fixed assets|property)/ },
  { section: 'cf', group: 'cashFlow', key: 'dividendsPaid', abs: true, afterKey: 'operatingCashFlow', re: /^(pembayaran )?dividen( kas| tunai)?( yang)?( dibayar(kan)?)?( kepada pemegang saham)?( entitas induk)?$|^(cash )?dividends? paid|^payments? of (cash )?dividends?/ },
];

/** Subsektor dari nama emiten dan pos yang terbaca (bank, asuransi, pembiayaan, properti). */
function detectSubsectorFromPdf(name, sector, found) {
  if (sector === 'financial') {
    if (/\bbank\b/i.test(name) || found.customerDeposits) return 'bank';
    if (/\b(asuransi|insurance|reasuransi)\b/i.test(name) || found.insurancePremiums) return 'insurance';
    if (/\b(pembiayaan|multifinance|finance)\b/i.test(name)) return 'multifinance';
    if (/\bsekuritas\b/i.test(name)) return 'securities';
    return null;
  }
  if (/\b(properti|property|realty|land|estate|development)\b/i.test(name) || found.realEstateAssets) return 'property';
  return null;
}

const DATE_ID = new RegExp(`\\b(\\d{1,2})\\s+(${MONTH_RE})\\.?\\s+(\\d{4})\\b`, 'gi');
const DATE_EN = new RegExp(`\\b(${MONTH_RE})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, 'gi');

const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Semua tanggal di teks -> ['YYYY-MM-DD'] */
export function findDates(text) {
  const out = [];
  for (const m of String(text).matchAll(DATE_ID)) {
    const mo = MONTHS[m[2].toLowerCase()];
    if (mo && +m[1] <= 31) out.push(iso(+m[3], mo, +m[1]));
  }
  for (const m of String(text).matchAll(DATE_EN)) {
    const mo = MONTHS[m[1].toLowerCase()];
    if (mo && +m[2] <= 31) out.push(iso(+m[3], mo, +m[2]));
  }
  return out;
}

const NUM_TOKEN = /^\(?-?(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]\d+)?\)?$/;

/** Format angka dokumen: 'id' (1.234.567,89) atau 'en' (1,234,567.89). */
export function detectLocale(lines) {
  let id = 0;
  let en = 0;
  for (const l of lines) {
    for (const t of l.split(/\s+/)) {
      const s = t.replace(/[()]/g, '');
      if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) id++;
      else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) en++;
    }
  }
  return en > id ? 'en' : 'id';
}

export function parseAmount(tok, locale) {
  let t = String(tok).trim();
  if (t === '-' || t === '–' || t === '—') return 0;
  const negative = /^\(.*\)$/.test(t) || t.startsWith('-');
  t = t.replace(/[()\s-]/g, '');
  if (locale === 'en') t = t.replace(/,/g, '');
  else t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

/** Pisahkan label dan angka nilai di satu baris. Nomor catatan diabaikan. */
export function splitLine(line, locale, { eps = false } = {}) {
  const tokens = String(line).replace(/\u00a0/g, ' ').split(/\s+/).filter(Boolean);
  const isNumTok = (t) => t != null && NUM_TOKEN.test(t.replace(/[*]+$/, ''));
  const isDash = (t) => t != null && /^[-–—]$/.test(t);
  let firstNum = -1;
  const values = [];
  const decimals = [];
  tokens.forEach((t, i) => {
    // "-" berarti nol hanya di kolom angka (bersebelahan dengan angka/strip lain), bukan "Aset tetap - neto".
    const dash = isDash(t) && (isNumTok(tokens[i - 1]) || isDash(tokens[i - 1]) || isNumTok(tokens[i + 1]) || isDash(tokens[i + 1]));
    const clean = t.replace(/[*]+$/, '');
    if (!dash && !NUM_TOKEN.test(clean)) return;
    if (firstNum < 0) firstNum = i;
    if (dash) return values.push(0);
    const hasSep = locale === 'en' ? /\d,\d{3}/.test(clean) : /\d\.\d{3}/.test(clean);
    const paren = /^\(.*\)$/.test(clean);
    const n = parseAmount(clean, locale);
    if (n == null) return;
    const decimal = locale === 'en' ? /\.\d+\)?$/.test(clean) && !hasSep : /,\d+\)?$/.test(clean) && !hasSep;
    if (eps && decimal) decimals.push(n);
    if (eps ? true : hasSep || paren || (!decimal && Math.abs(n) >= 100)) values.push(n);
  });
  // EPS: angka desimal (85,00) lebih dipercaya daripada nomor catatan; tanpa desimal, ambil dua angka terakhir.
  if (eps) {
    const pick = decimals.length >= 1 ? decimals : values.length > 2 ? values.slice(-2) : values.slice();
    values.length = 0;
    values.push(...pick);
  }
  const labelTokens = (firstNum < 0 ? tokens : tokens.slice(0, firstNum)).slice();
  // Buang nomor catatan di ujung label ("2l,20", "4a", "5,6").
  while (labelTokens.length > 1 && /^\(?\d{1,2}[a-z]?(,\s*\d{0,2}[a-z]?)*\)?$/i.test(labelTokens.at(-1))) labelTokens.pop();
  const label = labelTokens
    .join(' ')
    .toLowerCase()
    .replace(/[“”"']/g, '')
    .replace(/\s*[/:]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { label, values };
}

const UNITS = [
  [/(dalam|in|expressed in)( (jutaan|millions)| million)|jutaan rupiah|millions of (indonesian )?rupiah|rp ?juta|(dalam|in) jutaan/i, 1e6],
  [/(dalam|in|expressed in) (miliaran|billions)|miliaran rupiah|billions of rupiah/i, 1e9],
  [/(dalam|in|expressed in) (ribuan|thousands)|ribuan rupiah|thousands of (indonesian )?rupiah|(dalam|in) ribuan/i, 1e3],
  [/(dalam|in|expressed in) (jutaan|millions) (dolar|us dollars|united states dollars)|thousands of us dollars|ribuan dolar/i, null],
];

function detectUnit(text) {
  for (const [re, u] of UNITS) if (u && re.test(text)) return u;
  if (/rupiah penuh|full rupiah|dalam rupiah|in rupiah/i.test(text)) return 1;
  return null;
}

function detectCurrency(text) {
  return /(dalam|in|expressed in)[^.]{0,30}(dolar amerika|us dollars?|united states dollars?|dolar as)/i.test(text) ? 'USD' : 'IDR';
}

function detectMonths(text) {
  const t = text.toLowerCase();
  if (/sembilan bulan|nine[- ]month|nine months/.test(t)) return 9;
  if (/enam bulan|six[- ]month|six months|semester/.test(t)) return 6;
  if (/tiga bulan|three[- ]month|three months/.test(t)) return 3;
  return 12;
}

/**
 * @param {string[][]} pages baris per halaman (pdfToLines)
 * @param {{ fileName?: string }} [opts]
 * @returns {{ fields: object[], meta: object, warnings: string[] }}
 *   fields: [{ group, key, cur, prior, line, page }]
 *   meta: { name, ticker, unit, currency, endDate, priorEndDate, months, sector, locale, statementPage }
 */
export function parseStatementPages(pages, opts = {}) {
  const warnings = [];
  const flat = [];
  pages.forEach((lines, p) => lines.forEach((text) => flat.push({ text, page: p + 1 })));
  if (!flat.length || flat.reduce((s, l) => s + l.text.length, 0) < 200) {
    throw new Error('PDF ini tidak berisi teks (kemungkinan hasil scan/gambar). Pakai opsi AI atau isi manual.');
  }
  const locale = detectLocale(flat.map((l) => l.text));
  const parsed = flat.map((l) => ({ ...l, ...splitLine(l.text, locale) }));
  const def = (key) => PDF_FIELDS.find((f) => f.key === key);

  // 1. Awal laporan posisi keuangan: "jumlah aset" dengan 2-3 angka.
  const totA = def('totalAssets');
  let anchor = parsed.findIndex((l) => totA.re.test(l.label) && l.values.length >= 2 && l.values.length <= 3);
  if (anchor < 0) anchor = parsed.findIndex((l) => totA.re.test(l.label) && l.values.length >= 1);
  if (anchor < 0) throw new Error('Laporan posisi keuangan (baris "Jumlah aset" / "Total assets") tidak ditemukan di PDF ini.');
  // Mulai dari awal halaman sebelumnya bila aset lancar ada di halaman sebelumnya.
  const anchorPage = parsed[anchor].page;
  let start = parsed.findIndex((l) => l.page === anchorPage);
  const tca = def('totalCurrentAssets');
  const tcaBefore = parsed.slice(Math.max(0, start - 80), start).findLastIndex?.((l) => tca.re.test(l.label) && l.values.length >= 2);
  if (tcaBefore != null && tcaBefore >= 0) start = parsed.findIndex((l) => l.page === parsed[Math.max(0, start - 80) + tcaBefore].page);

  const found = {};
  const take = (f, from, to) => {
    const lines = [];
    for (let i = from; i < Math.min(to, parsed.length); i++) {
      const l = parsed[i];
      const nextLine = parsed[i + 1];
      // Label terlipat dua baris: "Arus kas bersih yang diperoleh dari" / "aktivitas operasi  21.500  17.200".
      const wrapped = !l.values.length && nextLine && nextLine.values.length && nextLine.label && f.re.test(`${l.label} ${nextLine.label}`);
      if (!f.re.test(l.label) && !wrapped) continue;
      let vals = f.eps ? splitLine(l.text, locale, { eps: true }).values : l.values;
      if (wrapped && !f.re.test(l.label)) {
        vals = f.eps ? splitLine(nextLine.text, locale, { eps: true }).values : nextLine.values;
        i++;
      }
      // Angka di baris berikutnya (label terlipat dua baris).
      if (!vals.length) {
        for (let j = i + 1; j <= i + 2 && j < parsed.length; j++) {
          const nx = f.eps ? splitLine(parsed[j].text, locale, { eps: true }) : parsed[j];
          // Baris berikut yang cocok sendiri dengan pola (rincian "Telah/Belum ditentukan") dihitung sendiri, bukan di sini.
          if (f.mode === 'sum' && f.re.test(nx.label)) break;
          if (nx.values.length >= 1 && (!nx.label || /^[a-z(]/.test(nx.label) || nx.label.length < 40)) {
            vals = nx.values;
            break;
          }
        }
      }
      if (!vals.length || vals.length > 4) continue;
      lines.push({ i, cur: vals[0], prior: vals.length > 1 ? vals[1] : null, line: l.text, page: l.page });
      if (f.mode !== 'sum') break;
    }
    if (!lines.length) return null;
    const sum = (k) => (lines.every((x) => x[k] == null) ? null : lines.reduce((s, x) => s + (x[k] ?? 0), 0));
    const r = { cur: sum('cur'), prior: sum('prior'), line: lines.map((x) => x.line).join(' | '), page: lines[0].page, i: lines[0].i, last: lines.at(-1).i };
    if (f.abs) {
      r.cur = r.cur == null ? null : Math.abs(r.cur);
      r.prior = r.prior == null ? null : Math.abs(r.prior);
    }
    return r;
  };

  // 2. Batas bagian.
  const LIMIT = 260; // baris; satu laporan jarang lebih dari ±4 halaman
  const bsEndRe = /^(jumlah|total) (liabilitas dan ekuitas|liabilities and equity)|^total liabilities and (shareholders'? |stockholders'? )?equity/;
  let bsEnd = parsed.findIndex((l, i) => i > anchor && bsEndRe.test(l.label) && l.values.length >= 1);
  if (bsEnd < 0) bsEnd = Math.min(anchor + LIMIT, parsed.length);
  const revDef = def('revenue');
  let isStart = parsed.findIndex((l, i) => i > bsEnd && revDef.re.test(l.label) && l.values.length >= 1 && l.values.length <= 4);
  if (isStart < 0) isStart = bsEnd;
  const epsDef = def('eps');
  const epsAt = parsed.findIndex((l, i) => i > isStart && epsDef.re.test(l.label));
  const isEnd = epsAt < 0 ? Math.min(isStart + LIMIT, parsed.length) : Math.min(epsAt + 8, parsed.length);
  // Laporan arus kas bisa dimulai tepat setelah baris laba per saham (laporan ringkas), jadi cari dari sana, bukan dari isEnd.
  const ocfDef = def('operatingCashFlow');
  const cfFrom = epsAt < 0 ? isEnd : epsAt;
  const ocfAt = (l, i) => {
    if (l.values.length >= 1 && l.values.length <= 4 && ocfDef.re.test(l.label)) return true;
    const nx = parsed[i + 1];
    return !l.values.length && nx && nx.values.length >= 1 && nx.values.length <= 4 && ocfDef.re.test(`${l.label} ${nx.label}`);
  };
  const cfStart = parsed.findIndex((l, i) => i > cfFrom && ocfAt(l, i));

  const ranges = { bs: [start, bsEnd + 1], is: [isStart, isEnd], cf: cfStart < 0 ? [0, 0] : [cfStart, Math.min(cfStart + 120, parsed.length)] };
  for (const f of PDF_FIELDS) {
    let [from, to] = ranges[f.section];
    if (f.key === 'operatingCashFlow') [from, to] = [cfStart < 0 ? 0 : cfStart, cfStart < 0 ? 0 : cfStart + 2];
    if (f.untilKey && found[f.untilKey]) to = found[f.untilKey].i;
    if (f.afterKey && found[f.afterKey]) from = found[f.afterKey].i + 1;
    if (f.key === 'netIncomeParent' && found.netIncome) from = found.netIncome.i + 1;
    if (f.key === 'minorityInterest' && found.totalLiabilities) from = found.totalLiabilities.i + 1;
    const r = take(f, from, to);
    if (r) found[f.key] = { ...r, group: f.group, key: f.key };
  }
  // Pajak: tanda di laporan beragam; pakai selisih laba sebelum pajak dan laba bersih bila keduanya ada.
  for (const col of ['cur', 'prior']) {
    const pre = found.pretaxIncome?.[col];
    const net = found.netIncome?.[col];
    if (pre != null && net != null) {
      found.incomeTax = found.incomeTax || { group: 'incomeStatement', key: 'incomeTax', line: 'laba sebelum pajak - laba bersih', page: found.netIncome.page };
      found.incomeTax[col] = Math.round((pre - net) * 1e6) / 1e6;
    } else if (found.incomeTax?.[col] != null && pre != null) {
      found.incomeTax[col] = Math.abs(found.incomeTax[col]);
    }
  }

  // 3. Metadata dari halaman laporan.
  const headText = pages.slice(Math.max(0, anchorPage - 2), anchorPage + 1).flat().join('\n');
  const isPage = parsed[isStart]?.page ?? anchorPage;
  const isText = pages.slice(Math.max(0, isPage - 2), isPage).flat().join('\n');
  const allFront = pages.slice(0, Math.min(pages.length, anchorPage + 6)).flat().join('\n');
  let unit = detectUnit(headText) ?? detectUnit(isText) ?? detectUnit(allFront);
  if (unit == null) {
    unit = 1;
    warnings.push('Satuan angka tidak ditemukan; dianggap Rupiah penuh. Periksa judul laporan ("dalam jutaan Rupiah" dll.).');
  }
  const dates = findDates(headText).concat(findDates(isText)).filter((d) => d >= '1990' && d <= '2100');
  const count = new Map();
  for (const d of dates) count.set(d, (count.get(d) || 0) + 1);
  const endDate = [...count.keys()].sort().at(-1) || null;
  if (!endDate) warnings.push('Tanggal laporan tidak ditemukan; isi tanggal akhir periode.');
  const months = detectMonths(isText);
  const priorEndDate = endDate ? `${Number(endDate.slice(0, 4)) - 1}${endDate.slice(4)}` : null;
  const nameMatch = allFront.match(/\bPT\.?\s+([A-Z][A-Za-z0-9&.,'\- ]{2,80}?)\s+Tbk\b/);
  const tickerMatch = String(opts.fileName || '').match(/(?:^|[^A-Za-z])([A-Z]{4})(?=[^A-Za-z]|$)/);
  const name = nameMatch ? `PT ${nameMatch[1].trim()} Tbk` : '';
  const sector = /\b(bank|asuransi|insurance|pembiayaan|multifinance|finance|sekuritas)\b/i.test(name) || !found.totalCurrentAssets ? 'financial' : 'industrial';
  const subsector = detectSubsectorFromPdf(name, sector, found);

  const fields = PDF_FIELDS.map((f) => {
    const r = found[f.key];
    return { group: f.group, key: f.key, cur: r?.cur ?? null, prior: r?.prior ?? null, line: r?.line || '', page: r?.page ?? null };
  });
  const got = fields.filter((f) => f.cur != null).length;
  if (got < 6) warnings.push(`Hanya ${got} pos yang terbaca. Tata letak PDF ini mungkin tidak biasa; periksa dan lengkapi angkanya, atau pakai opsi AI.`);
  return {
    fields,
    meta: { name, ticker: tickerMatch ? tickerMatch[1] : '', unit, currency: detectCurrency(headText), endDate, priorEndDate, months, sector, ...(subsector ? { subsector } : {}), locale, statementPage: anchorPage },
    warnings,
  };
}

/**
 * Susun dokumen JSON skema 1.0 dari hasil parse (setelah diperiksa/diubah pengguna).
 * Laba rugi & arus kas pembanding = periode yang sama tahun lalu; neraca pembanding hanya untuk laporan tahunan
 * (neraca pembanding laporan interim bertanggal 31 Desember tahun lalu, bukan periode yang sama).
 */
export function pdfFieldsToDocument({ fields, meta }, opts = {}) {
  const type = { 12: 'FY', 9: '9M', 6: 'H1', 3: 'Q1' }[meta.months] || 'CUSTOM';
  const period = (col, endDate, withBalance) => {
    const p = { label: type === 'CUSTOM' ? endDate : `${type}${endDate.slice(0, 4)}`, type, months: meta.months, endDate, source: `${opts.fileName || 'PDF'}${col === 'prior' ? ' (kolom pembanding)' : ''}`, incomeStatement: {}, cashFlow: {} };
    if (withBalance) p.balanceSheet = {};
    for (const f of fields) {
      const v = f[col];
      if (v == null || !Number.isFinite(v)) continue;
      if (f.group === 'balanceSheet' && !withBalance) continue;
      p[f.group][f.key] = v;
    }
    const ni = p.incomeStatement.netIncomeParent ?? p.incomeStatement.netIncome;
    const eps = p.incomeStatement.eps;
    if (Number.isFinite(ni) && Number.isFinite(eps) && eps !== 0) p.sharesOutstanding = Math.round((ni * meta.unit) / eps / 1e6) * 1e6;
    if (type === 'CUSTOM') delete p.type;
    return p;
  };
  const periods = [period('cur', meta.endDate, true)];
  if (fields.some((f) => f.prior != null) && meta.priorEndDate) periods.push(period('prior', meta.priorEndDate, meta.months === 12));
  return {
    schemaVersion: '1.0',
    unit: meta.unit,
    company: {
      name: meta.name || meta.ticker,
      ticker: meta.ticker,
      exchange: 'IDX',
      sector: meta.sector,
      ...(meta.subsector ? { subsector: meta.subsector } : {}),
      currency: meta.currency,
      fiscalYearEndMonth: meta.months === 12 && meta.endDate ? Number(meta.endDate.slice(5, 7)) : 12,
    },
    periods,
  };
}
