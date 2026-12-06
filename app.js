// Antarmuka halaman web. Semua perhitungan ada di src/engine (juga dipakai CLI dan test).
import {
  runAnalysis,
  mergeDocuments as mergeNormalized,
  uploadAdvice,
  autoPriceFor,
  autoPriceUrl,
  fetchAutoPrices,
  summarizeForHistory,
  addToHistory,
  supplementWithMarketData,
  marketHistoryUrl,
  universeUrl,
  sbnUrl,
  dividendsByYear,
  estimateGrowth,
  annualSeries,
} from './src/engine/index.js';
import { idxXlsxToDocument, mergeDocuments as mergeIdxDocs } from './src/importers/idx-financial-statement.js';
import { pdfToLines } from './src/importers/pdf-text.js';
import { parseStatementPages } from './src/importers/pdf-statement.js';
import { openReview, emptyParsed } from './src/ui/review.js';
import { saveCompanies, loadCompanies } from './src/ui/saved-files.js';
import { initScreener } from './src/ui/screener.js';
import { initCompare } from './src/ui/compare.js';
import { watchTables } from './src/ui/responsive-tables.js';
import { fmt, VALUATION_LABELS, CHECK_GROUPS, METHOD_LABELS } from './src/format.js';
import { renderText } from './src/render-text.js';
import { lineChart, columnChart, valuationChart, sparkline } from './src/ui/charts.js';

// Repo GitHub tempat workflow harga berjalan. Di GitHub Pages diturunkan dari alamat situs.
const REPO = (() => {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/);
  const path = location.pathname.split('/').filter(Boolean)[0];
  return m && path ? `${m[1]}/${path}` : 'aldiardiyanto666-boop/Financial_Report_Analyst';
})();

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* penyimpanan browser tidak tersedia */
    }
  },
};

const state = {
  companies: new Map(), // ticker -> { name, files: [{ name, kind: 'xlsx'|'json', doc }] }
  active: null,
  prices: null, // isi prices/latest.json
  priceError: null,
  market: new Map(), // ticker -> isi prices/history/<KODE>.json (null bila tidak ada)
  universe: null, // isi prices/universe.json
  marketSort: store.get('fa.marketSort', 'up'),
  marketUsed: null,
  sbn: null, // isi prices/sbn10y.json (di repo, diperbarui manual)
  report: null,
  tab: store.get('graham.tab', 'ringkasan'),
};

// ---------- Unggah ----------
async function readFile(file) {
  const head = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
  if (head.startsWith('%PDF') || /\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    $('loadMsg').textContent = `Membaca ${file.name}…`;
    const pages = await pdfToLines(await file.arrayBuffer(), {
      onProgress: (i, n) => ($('loadMsg').textContent = `Membaca ${file.name}: halaman ${i} dari ${n}…`),
    });
    const parsed = parseStatementPages(pages, { fileName: file.name });
    const doc = await openReview($('review'), { parsed, fileName: file.name });
    if (!doc) throw new Error('dibatalkan');
    return { name: file.name, kind: 'pdf', doc };
  }
  if (/\.xlsx$/i.test(file.name)) {
    const { doc } = await idxXlsxToDocument(await file.arrayBuffer(), { fileName: file.name });
    return { name: file.name, kind: 'xlsx', doc };
  }
  if (head.startsWith('PK')) throw new Error('file Excel harus berakhiran .xlsx');
  const text = (await file.text()).trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  try {
    return { name: file.name, kind: 'json', doc: JSON.parse(text) };
  } catch {
    throw new Error('jenis file tidak dikenali. Yang diterima: PDF, Excel IDX (.xlsx), atau JSON.');
  }
}

async function addFiles(fileList) {
  const msgs = [];
  for (const f of fileList) {
    try {
      const item = await readFile(f);
      const t = String(item.doc.company?.ticker || 'TANPA-KODE').toUpperCase();
      if (!state.companies.has(t)) state.companies.set(t, { name: item.doc.company?.name || t, files: [] });
      const c = state.companies.get(t);
      c.files = c.files.filter((x) => x.name !== item.name).concat(item);
      state.active = t;
      msgs.push(`✓ ${f.name}`);
    } catch (e) {
      msgs.push(`✗ ${f.name}: ${e.message}`);
    }
  }
  $('loadMsg').textContent = msgs.join('  ·  ');
  persist();
  refresh();
}

// Angka laporan disimpan di browser ini supaya refresh tidak perlu unggah ulang.
function persist() {
  saveCompanies(state.companies, state.active);
}
async function restoreSaved() {
  const saved = await loadCompanies();
  if (!saved || state.companies.size) return;
  state.companies = saved.companies;
  state.active = saved.active;
  const n = [...saved.companies.values()].reduce((s, c) => s + c.files.length, 0);
  const when = saved.savedAt ? new Date(saved.savedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  $('loadMsg').textContent = `↺ ${n} file dipulihkan dari kunjungan sebelumnya${when ? ` (${when})` : ''}. Klik "Kosongkan" untuk menghapusnya dari browser ini.`;
  refresh();
}

const drop = $('drop');
$('files').addEventListener('change', (e) => {
  addFiles([...e.target.files]);
  e.target.value = '';
});
['dragenter', 'dragover'].forEach((ev) =>
  drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.add('over');
  }),
);
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  addFiles([...e.dataTransfer.files]);
});
drop.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    $('files').click();
  }
});
$('loadExample').addEventListener('click', async () => {
  const res = await fetch('examples/idx/TLKM.json');
  const blob = new File([await res.text()], 'TLKM.json');
  addFiles([blob]);
});
$('manualEntry').addEventListener('click', async () => {
  const doc = await openReview($('review'), { parsed: emptyParsed(), fileName: 'isian manual', title: 'Isi angka laporan keuangan secara manual' });
  if (!doc) return;
  const t = doc.company.ticker;
  const name = `isian-${doc.periods[0].label}.json`;
  if (!state.companies.has(t)) state.companies.set(t, { name: doc.company.name || t, files: [] });
  const c = state.companies.get(t);
  c.files = c.files.filter((x) => x.name !== name).concat({ name, kind: 'manual', doc });
  state.active = t;
  $('loadMsg').textContent = `✓ ${name}`;
  persist();
  refresh();
});
$('clearAll').addEventListener('click', () => {
  state.companies.clear();
  state.active = null;
  $('loadMsg').textContent = '';
  persist();
  refresh();
});

// Dokumen siap analisis untuk satu emiten: file Excel IDX digabung dulu (mengutamakan kolom periode berjalan).
function filesFor(ticker) {
  const c = state.companies.get(ticker);
  if (!c) return [];
  const xlsx = c.files.filter((f) => f.kind === 'xlsx').map((f) => f.doc);
  const json = c.files.filter((f) => f.kind !== 'xlsx').map((f) => ({ name: f.name, data: f.doc }));
  let merged = [];
  if (xlsx.length) {
    try {
      merged = [{ name: `${ticker}-excel`, data: mergeIdxDocs(xlsx) }];
    } catch {
      merged = xlsx.map((d, i) => ({ name: `${ticker}-excel-${i + 1}`, data: d }));
    }
  }
  let files = [...json, ...merged];
  const dy = $('divYears').value;
  if (dy !== '' && files.length) {
    const last = files[files.length - 1];
    files[files.length - 1] = { ...last, data: { ...last.data, company: { ...last.data.company, consecutiveDividendYears: Number(dy), dividendYearsSource: 'isian Anda' } } };
  }
  // Lengkapi dengan data pasar dari internet (dividen, EPS tahunan). Angka laporan yang diunggah selalu menang.
  const market = state.market.get(ticker);
  state.marketUsed = null;
  if (market && files.length) {
    const r = supplementWithMarketData(files, market);
    files = r.files;
    state.marketUsed = r.used;
  }
  return files;
}

async function loadMarket(ticker) {
  if (!ticker || state.market.has(ticker)) return;
  state.market.set(ticker, null);
  try {
    const res = await fetch(`${marketHistoryUrl(REPO, ticker)}?t=${Math.floor(Date.now() / 3600000)}`, { cache: 'no-store' });
    if (res.ok) {
      state.market.set(ticker, await res.json());
      refresh();
    }
  } catch {
    /* data pasar opsional */
  }
}

// ---------- Kelengkapan data ----------
function renderCompanyTabs() {
  const tabs = $('companyTabs');
  tabs.hidden = state.companies.size < 2;
  tabs.innerHTML = [...state.companies.entries()]
    .map(([t, c]) => `<button type="button" role="tab" class="chip" aria-selected="${t === state.active}" data-co="${esc(t)}" title="${esc(c.name)}">${esc(t)} <small>${c.files.length} file</small></button>`)
    .join('');
}
$('companyTabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-co]');
  if (!b) return;
  state.active = b.dataset.co;
  persist();
  refresh();
});

function renderCoverage(doc) {
  const a = uploadAdvice(doc);
  const have = new Set(a.yearsAvailable);
  const [y0, y1] = a.yearRange;
  const years = [];
  for (let y = y0; y <= y1; y++) years.push(y);
  const interim = [...doc.periods].filter((p) => p.months < 12).sort((x, y) => y.endYm - x.endYm)[0];
  const files = state.companies.get(state.active).files;
  const statusPill = (s) => `<span class="pill ${s === 'ada' ? 'lulus' : 'na'}">${s === 'ada' ? 'ada' : 'opsional'}</span>`;
  $('coverage').hidden = false;
  $('coverage').innerHTML = `
    <div class="cov-head">
      <div><b>${esc(doc.company.name || a.ticker)}</b> <span class="muted">${esc(a.ticker || '')} · sektor ${esc(doc.company.sector)}</span></div>
      <div class="muted">${files.map((f) => esc(f.name)).join(', ')}</div>
    </div>
    <div class="timeline" aria-label="Tahun laporan tahunan yang sudah ada">
      ${years.map((y) => `<div class="yr ${have.has(y) ? 'on' : ''}" title="${have.has(y) ? 'ada' : 'belum ada'}"><span>${y}</span></div>`).join('')}
      <div class="yr q ${interim ? 'on' : ''}" title="laporan kuartal terbaru"><span>${interim ? esc(interim.label) : 'kuartal'}</span></div>
    </div>
    <div class="cov-grid">
      <ul class="advice">
        ${a.items.map((i) => `<li>${statusPill(i.status)} <div><b>${esc(i.label)}</b>${i.detail ? `<div class="muted">${esc(i.detail)}</div>` : ''}</div></li>`).join('')}
      </ul>
      <div class="downloads">
        ${
          a.downloads.length
            ? `<b>Analisis sudah berjalan dengan file ini.</b>
               <p class="muted">Tambahan di bawah hanya untuk hasil yang lebih lengkap. Situs IDX memblokir unduhan otomatis, jadi file ini hanya bisa diunduh manual.</p>
               <details><summary>File IDX yang bisa menambah data (${a.downloads.length})</summary>
               <p class="muted">Satu file Tahunan memuat 2 tahun (tahun itu dan tahun sebelumnya).</p>
               <ol>${a.downloads.map((d) => `<li><code>${esc(d.file)}</code><div class="muted">${esc([...new Set(d.reasons)].join(', '))}</div></li>`).join('')}</ol>
               <a class="button small" href="${a.idxUrl}" target="_blank" rel="noopener">Buka halaman laporan keuangan IDX ↗</a></details>`
            : '<b>Data sudah lengkap untuk semua kriteria.</b>'
        }
      </div>
    </div>`;
}

// ---------- Harga ----------
async function loadPrices() {
  const getJson = async (url) => {
    try {
      const res = await fetch(`${url}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };
  const [{ data, error }, universe, sbnLive, sbnFile] = await Promise.all([
    fetchAutoPrices(autoPriceUrl(REPO)),
    getJson(universeUrl(REPO)),
    getJson(sbnUrl(REPO)),
    getJson('prices/sbn10y.json'),
  ]);
  // Yield SBN: angka otomatis terbaru (workflow tiap 5 menit di jam bursa); bila tidak ada, angka cadangan di repo.
  state.sbn = sbnLive && Number.isFinite(sbnLive.value) ? { ...sbnLive, live: true } : sbnFile;
  state.prices = data;
  state.priceError = error;
  state.universe = universe;
  renderMarket();
  screener.refresh();
  compare.refresh();
  refresh();
}
// Data diperbarui di server tiap ±5 menit pada jam bursa; halaman memuat ulang tiap 2 menit selama terbuka,
// dan langsung saat tab dibuka kembali.
setInterval(() => document.visibilityState === 'visible' && loadPrices(), 2 * 60 * 1000);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && loadPrices());

function bondYield() {
  const v = $('bond').value;
  if (v !== '') return { value: Number(v), source: 'isian Anda' };
  const d = state.sbn;
  if (d?.live) return { value: d.value, source: `otomatis, ${new Date(d.updatedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}, ${d.source}` };
  if (d && Number.isFinite(d.value)) return { value: d.value, source: `cadangan per ${new Date(d.date).toLocaleDateString('id-ID', { dateStyle: 'medium' })}, Trading Economics` };
  return { value: 6.5, source: 'perkiraan bawaan; ganti di pengaturan lanjutan' };
}

// ---------- Pantau pasar ----------
function renderMarket() {
  const box = $('marketList');
  const tick = state.prices?.tickers || {};
  const names = state.universe?.tickers || {};
  const codes = Object.keys(tick);
  if (!codes.length) {
    $('marketInfo').textContent = state.priceError || 'Data pasar belum tersedia.';
    box.innerHTML = '<p class="hint">Data harga dibuat oleh workflow GitHub Actions "harga-saham" setelah PR digabung ke main.</p>';
    return;
  }
  const t = state.prices.updatedAt ? new Date(state.prices.updatedAt) : null;
  $('marketInfo').textContent = `${codes.length.toLocaleString('id-ID')} saham dipantau${t ? ` · diperbarui ${t.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}`;
  const q = $('marketSearch').value.trim().toLowerCase();
  const chg = (c) => (tick[c].previousClose ? tick[c].price / tick[c].previousClose - 1 : 0);
  let rows = codes.filter((c) => !q || c.toLowerCase().includes(q) || String(names[c]?.name || '').toLowerCase().includes(q));
  if (state.marketSort === 'code') rows.sort();
  else rows.sort((a, b) => (state.marketSort === 'up' ? chg(b) - chg(a) : chg(a) - chg(b)));
  const total = rows.length;
  rows = rows.slice(0, q ? 60 : 12);
  for (const b of $('marketSort').querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', String(b.dataset.sort === state.marketSort));
  box.innerHTML = rows.length
    ? rows
        .map((c) => {
          const x = chg(c);
          const has = state.companies.has(c);
          return `<div class="mrow${has ? ' has' : ''}" data-code="${esc(c)}">
            <span class="id"><b class="code">${esc(c)}</b><span class="nm">${esc(names[c]?.name || '')}</span></span>
            <span class="px">${fmt(tick[c].price, 'perShare')}</span>
            <span class="chg ${x > 0 ? 'up' : x < 0 ? 'down' : ''}">${x > 0 ? '▲' : x < 0 ? '▼' : ''} ${fmt(Math.abs(x), 'pct')}</span>
          </div>`;
        })
        .join('') + (total > rows.length ? `<p class="muted small">${total - rows.length} lainnya. Ketik kode atau nama untuk mencari.</p>` : '')
    : '<p class="hint">Tidak ada yang cocok.</p>';
}
$('marketSearch').addEventListener('input', renderMarket);
$('marketSort').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sort]');
  if (!b) return;
  state.marketSort = b.dataset.sort;
  store.set('fa.marketSort', state.marketSort);
  renderMarket();
});
$('marketList').addEventListener('click', (e) => {
  const r = e.target.closest('[data-code]');
  if (r) pickTicker(r.dataset.code);
});
function pickTicker(c) {
  if (state.companies.has(c)) {
    state.active = c;
    persist();
    refresh();
    $('priceCard').scrollIntoView({ behavior: 'smooth' });
  } else {
    $('loadMsg').textContent = `Untuk menganalisis ${c}, unggah laporan keuangannya (PDF, Excel IDX, atau JSON) di langkah 1.`;
    $('dataCard').scrollIntoView({ behavior: 'smooth' });
  }
}

function currentPrice() {
  const manual = $('priceManual').value;
  if (manual !== '' && Number(manual) > 0) return { value: Number(manual), date: new Date().toISOString().slice(0, 10), source: 'input manual', auto: null };
  const auto = state.active ? autoPriceFor(state.prices, state.active) : null;
  const m = state.active ? state.market.get(state.active) : null;
  if (auto && m?.daily?.length) auto.history = m.daily.map(([date, close]) => ({ date, close }));
  if (auto) return { value: auto.price, date: (auto.time || '').slice(0, 10), source: auto.source, auto };
  return { value: null, auto: null };
}

function renderPrice() {
  const p = currentPrice();
  const auto = p.auto || (state.active ? autoPriceFor(state.prices, state.active) : null);
  $('priceNow').textContent = p.value != null ? fmt(p.value, 'perShare') : '—';
  $('priceChange').textContent = '';
  $('priceChange').className = 'chg';
  $('spark').innerHTML = '';
  if (auto && p.auto) {
    if (auto.change != null) {
      $('priceChange').textContent = `${auto.change >= 0 ? '▲' : '▼'} ${fmt(Math.abs(auto.change), 'pct')}`;
      $('priceChange').classList.add(auto.change >= 0 ? 'up' : 'down');
    }
    sparkline($('spark'), auto.history.slice(-60).map((h) => h.close));
    const t = auto.time ? new Date(auto.time) : null;
    $('priceInfo').textContent = `Otomatis${t ? `, ${t.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}. Sumber: ${auto.source}.`;
  } else if (p.source === 'input manual') {
    $('priceInfo').textContent = 'Memakai harga manual.';
  } else if (state.prices && state.active) {
    $('priceInfo').innerHTML = `Harga otomatis belum tersedia untuk ${esc(state.active)} (kode baru atau tidak dikenal Yahoo). Kode bisa ditambahkan di <a href="https://github.com/${REPO}/edit/main/prices/tickers.json" target="_blank" rel="noopener">prices/tickers.json</a>, atau isi harga manual.`;
  } else {
    $('priceInfo').textContent = state.priceError ? `${state.priceError} Isi harga manual.` : 'Memuat harga otomatis…';
  }
}
function renderAutoFacts() {
  const b = bondYield();
  const u = state.marketUsed;
  const m = state.active ? state.market.get(state.active) : null;
  const facts = [];
  facts.push(`Yield obligasi pemerintah 10 th: <b>${fmt(b.value / 100, 'pct')}</b> <span class="muted">(${esc(b.source)})</span>`);
  if ($('divYears').value !== '') facts.push(`Dividen berturut-turut: <b>${esc($('divYears').value)} tahun</b> <span class="muted">(isian Anda)</span>`);
  else if (u?.dividendStreak) {
    const d = u.dividendStreak;
    facts.push(
      d.years
        ? `Dividen berturut-turut: <b>${d.cappedByData ? 'minimal ' : ''}${d.years} tahun</b> <span class="muted">(${d.from}-${d.to}${d.cappedByData ? `, data mulai ${d.dataFrom}` : ''})</span>`
        : `Dividen berturut-turut: <b>0 tahun</b> <span class="muted">${d.to ? `(terakhir ${d.to})` : '(tidak ada catatan dividen)'}</span>`,
    );
  } else facts.push(`Dividen berturut-turut: <span class="muted">${m === undefined || m === null ? 'data internet belum tersedia untuk kode ini' : 'tidak ada data'}</span>`);
  if (u?.years?.length) facts.push(`Dividen per tahun dari internet: <b>${u.years[0]}-${u.years.at(-1)}</b> <span class="muted">(hanya mengisi tahun yang tidak ada di file Anda)</span>`);
  $('autoFacts').innerHTML = facts.map((f) => `<div>${f}</div>`).join('');
}

let timer;
const recalcSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, 200);
};
$('priceManual').addEventListener('input', recalcSoon);
$('divYears').addEventListener('input', () => {
  if (state.active) store.set(`graham.div.${state.active}`, $('divYears').value);
  recalcSoon();
});
// CAR/NPL bank: isian per kode saham, hanya muncul untuk bank.
const bankKey = () => `fa.bank.${state.active}`;
for (const id of ['bankCar', 'bankNpl']) {
  $(id).addEventListener('input', () => {
    if (state.active) store.set(bankKey(), { car: $('bankCar').value, npl: $('bankNpl').value });
    recalcSoon();
  });
}
$('bond').addEventListener('input', () => {
  store.set('fa.bond', $('bond').value);
  recalcSoon();
});
// Patokan ukuran perusahaan (triliun Rupiah), berlaku untuk semua saham.
$('minSize').value = store.get('fa.minSize', '');
$('minSize').addEventListener('input', () => {
  store.set('fa.minSize', $('minSize').value);
  recalcSoon();
});
// g: otomatis dari riwayat EPS (src/engine/growth.js) sampai pengguna menggeser penggeser.
const gKey = () => `fa.g.${state.active}`;
$('g').addEventListener('input', () => {
  $('gVal').textContent = String($('g').value).replace('.', ',');
  if (state.active) store.set(gKey(), $('g').value);
  recalcSoon();
});
$('gAuto').addEventListener('click', () => {
  if (state.active) store.set(gKey(), null);
  refresh();
});
function renderGrowth(est) {
  const manual = state.active ? store.get(gKey(), null) : null;
  const pct = (x) => String(x).replace('.', ',');
  $('gMode').textContent = manual != null ? 'isian Anda' : 'otomatis';
  $('gMode').className = `pill ${manual != null ? 'na' : 'lulus'}`;
  $('gAuto').hidden = manual == null || est.g == null;
  if (manual != null) {
    $('g').value = manual;
  } else if (est.g != null && document.activeElement !== $('g')) {
    $('g').value = est.g;
  }
  $('gVal').textContent = pct($('g').value);
  const auto = est.g == null
    ? `Otomatis belum bisa: ${esc(est.notes[0] || 'data EPS kurang')}`
    : `Otomatis: <b>${pct(est.g)}%</b> dari ${esc(est.method)}.${est.notes.length ? ` <details class="g-why"><summary>cara hitung</summary>${est.notes.map((n) => `<div>${esc(n)}</div>`).join('')}</details>` : ''}`;
  $('gInfo').innerHTML = `${auto}<div>${manual != null ? 'Anda memakai angka sendiri.' : 'Geser untuk mengisi sendiri.'}</div>`;
  return manual != null ? Number(manual) : 'auto';
}
if (store.get('fa.bond', null)) $('bond').value = store.get('fa.bond');
if ($('bond').value !== '') $('bond').closest('details').open = true;

// ---------- Analisis ----------
function refresh() {
  renderCompanyTabs();
  if (state.active && document.activeElement !== $('divYears')) $('divYears').value = store.get(`graham.div.${state.active}`, '');
  if (state.active && !['bankCar', 'bankNpl'].includes(document.activeElement?.id)) {
    const bk = store.get(bankKey(), {}) || {};
    $('bankCar').value = bk.car ?? '';
    $('bankNpl').value = bk.npl ?? '';
  }
  const has = state.active && state.companies.has(state.active);
  $('priceCard').hidden = !has;
  $('result').hidden = !has;
  if (!has) {
    $('coverage').hidden = true;
    return;
  }
  loadMarket(state.active);
  const files = filesFor(state.active);
  const { doc, errors } = mergeNormalized(files);
  if (errors.length) {
    showErrors(errors);
    return;
  }
  renderCoverage(doc);
  const gInput = renderGrowth(estimateGrowth(annualSeries(doc)));
  renderPrice();
  renderAutoFacts();
  renderMarket();
  const p = currentPrice();
  try {
    const report = runAnalysis(files, {
      price: p.value ?? undefined,
      priceDate: p.date,
      priceSource: p.source,
      growthRatePct: gInput,
      bondYieldPct: bondYield().value,
      bankCarPct: $('bankCar').value.replace(',', '.') || undefined,
      bankNplPct: $('bankNpl').value.replace(',', '.') || undefined,
      minRevenueForSize: $('minSize').value.trim() === '' ? undefined : Number($('minSize').value.replace(',', '.')) * 1e12,
    });
    for (const el of document.querySelectorAll('.bank-only')) el.hidden = report.sector?.type !== 'bank';
    report.priceHistory = p.auto ? p.auto.history : null;
    state.report = report;
    showErrors([]);
    renderReport(report);
  } catch (e) {
    showErrors([e.message]);
  }
}

function showErrors(list) {
  $('errors').hidden = !list.length;
  $('errors').textContent = list.join('\n');
}

// Label aksi Beli / Pantau / Tinggalkan dengan tiga syarat Graham (src/engine/action.js).
function actionBox(a) {
  if (!a) return '';
  const mark = (p) => (p === true ? ['✓', 'lulus', 'terpenuhi'] : p === false ? ['✗', 'gagal', 'tidak terpenuhi'] : ['?', 'na', 'belum bisa dinilai']);
  return `<div class="action-box ${a.tone}">
    <div class="action-head"><span class="action-label">${esc(a.label)}</span><span class="action-conf">Keyakinan data: <b>${esc(a.confidence.level)}</b></span></div>
    <p class="action-reason">${esc(a.reason)}</p>
    <ul class="action-conds">${a.conditions
      .map((c) => {
        const [sym, cls, word] = mark(c.pass);
        return `<li class="${cls}"><span class="action-mark" aria-label="${word}">${sym}</span><span><b>${esc(c.label)}</b><small>${esc(c.detail)}</small></span></li>`;
      })
      .join('')}</ul>
    ${a.confidence.reasons.length ? `<p class="fine">Keyakinan turun karena ${esc(a.confidence.reasons.join('; '))}.</p>` : ''}
  </div>`;
}

// Kotak "Harga sekarang vs harga wajar" di bagian atas kesimpulan.
function fairValueBox(f, cur) {
  if (!f) return '';
  const money = (x) => (x == null ? '—' : `${cur === 'IDR' ? 'Rp ' : `${cur} `}${Math.round(x).toLocaleString('id-ID')}`);
  const pc = (x) => `${(x * 100).toLocaleString('id-ID', { maximumFractionDigits: 0 })}%`;
  const diffTxt = f.diff == null ? '' : f.diff < 0 ? `diskon ${pc(-f.diff)}` : `lebih mahal ${pc(f.diff)}`;
  let bar = '';
  if (f.fairValue != null && f.price != null) {
    const max = Math.max(f.price, f.fairValue) * 1.15;
    const at = (x) => `${Math.min(100, (x / max) * 100).toFixed(1)}%`;
    bar = `<div class="fv-bar" role="img" aria-label="Harga sekarang ${money(f.price)}, harga beli aman ${money(f.buyBelow)}, harga wajar ${money(f.fairValue)}">
        <span class="fv-zone safe" style="width:${at(f.buyBelow)}"></span><span class="fv-zone mid" style="left:${at(f.buyBelow)};width:calc(${at(f.fairValue)} - ${at(f.buyBelow)})"></span>
        <span class="fv-mark fair" style="left:${at(f.fairValue)}"><i>wajar</i></span>
        <span class="fv-mark now" style="left:${at(f.price)}"><i>sekarang</i></span>
      </div>
      <div class="fv-legend"><span><i class="dot safe"></i>zona beli aman</span><span><i class="dot mid"></i>diskon tipis</span><span><i class="dot dear"></i>di atas harga wajar</span></div>`;
  }
  return `<div class="fv-box ${f.tone}">
    <div class="fv-status">${esc(f.label)}</div>
    <div class="fv-nums">
      <div><span>Harga sekarang</span><b>${money(f.price)}</b><small>${esc(diffTxt)}</small></div>
      <div><span>Harga wajar Graham</span><b>${money(f.fairValue)}</b><small>${f.upside != null && f.upside > 0 ? `potensi naik ${pc(f.upside)}` : ''}</small></div>
      <div><span>Harga beli aman</span><b>${f.buyBelow == null ? '—' : `≤ ${money(f.buyBelow)}`}</b><small>diskon ⅓ dari harga wajar</small></div>
    </div>
    ${bar}
    <p>${esc(f.text)}</p>
    ${f.refs.length ? `<details class="fv-how"><summary>cara hitung</summary><p>Harga wajar = patokan Graham yang paling hati-hati (terendah):</p><ul>${f.refs.map((x) => `<li>${esc(x.label)}: <b>${money(x.value)}</b>${x.value === f.fairValue ? ' ← dipakai' : ''}</li>`).join('')}</ul><p>Harga beli aman = 2/3 harga wajar. Graham menyebut saham "bargain" bila nilainya minimal 150% dari harga, supaya ada bantalan (margin of safety) bila perkiraan meleset. Potensi kenaikan adalah jarak ke harga wajar, bukan ramalan kapan harga sampai ke sana. Sumber: ${esc(f.source)}.</p></details>` : ''}
    <p class="fine">Hasil hitungan rumus, bukan saran investasi.</p>
  </div>`;
}

const pillClass = (s) => (s === 'lulus' || s === 'baik' ? 'lulus' : s === 'gagal' || s === 'lemah' ? 'gagal' : 'na');
const short = (v) => {
  const a = Math.abs(v);
  if (a >= 1e12) return `${(v / 1e12).toLocaleString('id-ID', { maximumFractionDigits: 1 })} T`;
  if (a >= 1e9) return `${(v / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  return v.toLocaleString('id-ID', { maximumFractionDigits: a < 100 ? 2 : 0 });
};

function renderReport(r) {
  const cur = r.company.currency || 'IDR';
  const c = r.conclusion;
  const verdictBadge = (label, value, cls) => `<div class="badge ${cls}"><span>${label}</span><b>${value}</b></div>`;
  const vb = c.verdicts;
  const strength = vb.strength === true ? ['kuat', 'lulus'] : vb.strength === false ? ['belum memenuhi', 'gagal'] : ['tidak berlaku', 'na'];
  const priceV = vb.price === 'murah' ? ['di bawah patokan', 'lulus'] : vb.price === 'mahal' ? ['di atas patokan', 'gagal'] : vb.price === 'campuran' ? ['campuran', 'na'] : ['belum ada harga', 'na'];
  const word = (s) => (s === 'lulus' ? ['memenuhi', 'lulus'] : s === 'gagal' ? ['belum memenuhi', 'gagal'] : ['data kurang', 'na']);
  const riskCls = r.risk.level === 'rendah' ? 'lulus' : r.risk.level === 'tinggi' ? 'gagal' : 'na';
  $('conclusion').innerHTML = `
    <div class="eyebrow">Kesimpulan · neraca ${esc(r.asOf)} · laba ${esc(METHOD_LABELS[r.basis.method])}</div>
    <h2 class="headline">${esc(c.headline)}</h2>
    ${actionBox(c.action)}
    ${fairValueBox(c.fairValue, cur)}
    <div class="badges">
      ${verdictBadge('Kekuatan keuangan', strength[0], strength[1])}
      ${verdictBadge('Harga vs nilai', priceV[0], priceV[1])}
      ${verdictBadge('Investor defensive', ...word(vb.defensive))}
      ${verdictBadge('Investor enterprising', ...word(vb.enterprising))}
      ${r.sector ? verdictBadge(`Ukuran ${r.sector.label.toLowerCase()}`, r.sector.level, pillClass(r.sector.level)) : ''}
      ${r.quality ? verdictBadge('Kualitas bisnis', r.quality.piotroski.score == null ? 'data kurang' : `F-score ${r.quality.piotroski.score}/${r.quality.piotroski.available}`, pillClass(r.quality.piotroski.level)) : ''}
      ${verdictBadge('Skor risiko', r.risk.score == null ? '—' : `${r.risk.score}/100 ${r.risk.level}`, riskCls)}
    </div>
    <div class="paras">
      <p><b>Keuangan.</b> ${esc(c.paragraphs.financial)}</p>
      <p><b>Valuasi.</b> ${esc(c.paragraphs.valuation)}</p>
      <p><b>Kriteria investor.</b> ${esc(c.paragraphs.defensive)} ${esc(c.paragraphs.enterprising)}</p>
      <p><b>Risiko.</b> ${esc(c.paragraphs.risk)}</p>
      ${c.paragraphs.quality ? `<p><b>Kualitas bisnis.</b> ${esc(c.paragraphs.quality)}</p>` : ''}
      ${c.missing.length ? `<p class="muted"><b>Agar kesimpulan lebih kuat, lengkapi:</b> ${esc(c.missing.join('; '))}.</p>` : ''}
    </div>
    ${r.warnings.length ? `<details class="warn"><summary>${r.warnings.length} catatan perhitungan</summary><ul>${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
    <p class="fine">${esc(c.disclaimer)}</p>`;

  // Ringkasan
  const m = Object.fromEntries(r.metrics.map((x) => [x.id, x]));
  const v = r.valuation;
  const tile = (k, val, s) => `<div class="tile"><div class="k">${k}</div><div class="v">${val}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  panel('ringkasan').innerHTML = `
    <div class="tiles">
      ${tile(`EPS (${esc(r.basis.method)})`, fmt(m.eps.value, 'perShare', cur))}
      ${tile('P/E', fmt(m.pe.value, 'x'), 'Graham: ≤ 15 (defensive)')}
      ${tile('P/B', fmt(m.pb.value, 'x'), 'Graham: ≤ 1,5')}
      ${tile('Earnings yield', fmt(m.ey.value, 'pct'), v.earningsYieldSpread.bondYield != null ? `obligasi ${fmt(v.earningsYieldSpread.bondYield, 'pct')}` : '')}
      ${tile('Dividend yield', fmt(m.dy.value, 'pct'))}
      ${tile('Current ratio', fmt(m.currentRatio.value, 'x'), 'Graham: ≥ 2')}
      ${m.roe ? tile('ROE', fmt(m.roe.value, 'pct'), 'baik ≥ 15%') : ''}
    </div>
    <h3>Harga dibanding patokan nilai Graham</h3>
    <p class="muted">Batang tegas: patokan di atas harga (ada ruang). Batang pucat: patokan di bawah harga. Arahkan kursor untuk selisihnya.</p>
    <div id="valChart"></div>`;
  valuationChart(
    $('valChart'),
    [
      { label: `V = EPS×(8,5+2g), g ${v.growthValue.g ?? '-'}%`, value: v.growthValue.value, note: VALUATION_LABELS.growthValue[0] },
      { label: 'Batas P/E×P/B 22,5', value: v.grahamNumber.value, note: 'Harga maksimum defensive (Bab 14)' },
      { label: 'Tanpa pertumbuhan (8,5×EPS)', value: v.noGrowthValue.value },
      { label: '120% nilai buku berwujud', value: v.tangibleBook120.value, note: 'Batas enterprising (Bab 15)' },
      { label: 'Nilai buku per saham', value: m.bvps.value },
      { label: 'NCAV per saham', value: m.ncavps.value, note: 'Nilai aset lancar bersih (1937 hlm. 55-56)' },
    ],
    r.price.value,
    { format: (x) => fmt(x, 'perShare', cur), short },
  );

  // Grafik
  const series = r.series.filter((s) => typeof s.eps === 'number');
  const fyRevenue = r.periods.filter((p) => p.months === 12 && typeof p.revenue === 'number');
  const latest = r.periods.find((p) => p.label === r.latestPeriod);
  const revItems = fyRevenue.map((p) => ({ x: p.label, y: p.revenue }));
  if (latest && latest.months < 12 && typeof latest.revenue === 'number') revItems.push({ x: `${latest.label} ${latest.basis}`, y: latest.revenue, muted: true, note: 'TTM / disetahunkan' });
  const epsItems = series.map((s) => ({ x: String(s.year), y: s.eps }));
  if (latest && latest.months < 12 && typeof latest.eps === 'number') epsItems.push({ x: `${latest.label} ${latest.basis}`, y: latest.eps, muted: true, note: 'TTM / disetahunkan' });
  panel('grafik').innerHTML = `
    <h3>Harga saham 1 tahun</h3><div id="chPrice"></div>
    <div class="two">
      <div><h3>Pendapatan per tahun</h3><div id="chRev"></div></div>
      <div><h3>Laba per saham (EPS)</h3><div id="chEps"></div></div>
    </div>
    <div id="divWrap"><h3>Dividen per saham per tahun</h3><div id="chDiv"></div></div>
    <p class="muted">Batang pucat = 12 bulan terakhir (TTM) atau disetahunkan dari laporan kuartal.</p>`;
  const hist = r.priceHistory || [];
  if (hist.length > 1) lineChart($('chPrice'), hist.map((h) => ({ x: h.date, y: h.close })), { format: (x) => fmt(x, 'perShare', cur), short, label: 'Harga penutupan harian' });
  else $('chPrice').innerHTML = '<p class="hint">Riwayat harga muncul bila harga otomatis tersedia untuk kode ini.</p>';
  columnChart($('chRev'), revItems, { format: (x) => fmt(x, 'money', cur), short, label: 'Pendapatan per tahun' });
  columnChart($('chEps'), epsItems, { format: (x) => fmt(x, 'perShare', cur), short, label: 'EPS per tahun' });
  const mk = state.market.get(r.company.ticker);
  const divYears = [...dividendsByYear(mk?.dividends || [])].sort((a, b) => a[0] - b[0]).slice(-20);
  $('divWrap').hidden = !divYears.length;
  if (divYears.length) columnChart($('chDiv'), divYears.map(([y, v]) => ({ x: String(y), y: v, muted: y === new Date().getFullYear(), note: y === new Date().getFullYear() ? 'tahun berjalan' : '' })), { format: (x) => fmt(x, 'perShare', cur), short, label: 'Dividen per saham per tahun (Yahoo Finance)' });

  // Kriteria
  const filter = store.get('graham.filter', 'semua');
  const groups = Object.entries(r.checks)
    .map(([g, items]) => {
      const count = (s) => items.filter((x) => x.status === s).length;
      const rows = items
        .map(
          (x) => `<tr data-st="${x.status}"><td><span class="pill ${pillClass(x.status)}">${esc(x.status)}</span></td><td>${esc(x.label)}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ''}</td><td class="num">${esc(fmt(x.value, x.format, cur))}</td><td>${esc(x.threshold)}</td><td class="src">${esc(x.source)}</td></tr>`,
        )
        .join('');
      return `<h3>${esc(CHECK_GROUPS[g])}</h3>
        <div class="meter" title="${count('lulus')} lulus, ${count('gagal')} gagal, ${count('data kurang')} data kurang">
          <span class="seg lulus" style="flex:${count('lulus')}"></span><span class="seg gagal" style="flex:${count('gagal')}"></span><span class="seg na" style="flex:${count('data kurang')}"></span>
        </div>
        <div class="muted small">${count('lulus')} lulus · ${count('gagal')} gagal · ${count('data kurang')} data kurang${count('tidak berlaku') ? ` · ${count('tidak berlaku')} tidak berlaku` : ''}</div>
        <div class="tablewrap"><table><thead><tr><th>Status</th><th>Uji</th><th>Nilai</th><th>Syarat</th><th>Sumber</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    })
    .join('');
  const sec = r.sector;
  const secCard = sec
    ? `<div class="sector-box">
      <h3>Ukuran khusus sektor: ${esc(sec.label)} <span class="pill ${pillClass(sec.level)}">${esc(sec.level)}</span></h3>
      <p class="muted">${esc(sec.intro)}</p>
      <div class="tablewrap"><table><thead><tr><th>Status</th><th>Ukuran</th><th>Nilai</th><th>Patokan</th><th>Sumber</th></tr></thead><tbody>
      ${sec.metrics
        .map((x) => `<tr><td><span class="pill ${pillClass(x.level)}">${esc(x.level)}</span></td><td>${esc(x.label)}<div class="muted">${esc(x.meaning)}</div></td><td class="num">${esc(fmt(x.value, x.format, cur))}</td><td>${esc(x.threshold)}</td><td class="src">${esc(x.source)}</td></tr>`)
        .join('')}
      </tbody></table></div>
      ${sec.type === 'bank' && sec.metrics.some((x) => (x.id === 'car' || x.id === 'npl') && x.value == null) ? '<p class="muted small">CAR dan NPL resmi tidak ada di laporan keuangan format IDX. Isi di "Pengaturan lanjutan" (langkah 2) bila ingin ikut dinilai.</p>' : ''}
    </div>`
    : '';
  panel('kriteria').innerHTML = `${secCard}
    <div class="chips filter" role="group" aria-label="Saring status">
      ${['semua', 'lulus', 'gagal', 'data kurang', 'tidak berlaku'].map((f) => `<button type="button" class="chip" data-filter="${f}" aria-pressed="${f === filter}">${f}</button>`).join('')}
    </div>${groups}`;
  applyFilter(filter);

  // Risiko
  panel('risiko').innerHTML = `
    <div class="risk-head"><div class="gauge"><div class="gauge-fill ${riskCls}" style="width:${r.risk.score ?? 0}%"></div></div>
    <div><b>${r.risk.score ?? '—'}/100</b> <span class="pill ${riskCls}">${esc(r.risk.level)}</span> <span class="muted">${esc(r.risk.coverage)}</span></div></div>
    <p class="muted">${esc(r.risk.note)}</p>
    <div class="tablewrap"><table><thead><tr><th>Komponen</th><th>Poin</th><th>Rincian</th><th>Sumber</th></tr></thead><tbody>
    ${r.risk.components.map((x) => `<tr><td>${esc(x.label)}</td><td class="num">${x.points == null ? '—' : `${x.points}/${x.max}`}</td><td>${esc(x.detail)}</td><td class="src">${esc(x.source)}</td></tr>`).join('')}
    </tbody></table></div>`;

  // Kualitas bisnis
  const q = r.quality;
  if (!q) {
    // Hasil dari riwayat lama, atau modul mesin lama dari cache browser.
    panel('kualitas').innerHTML = '<p class="hint">Rasio kualitas belum ada di hasil ini. Bila ini hasil dari riwayat lama, unggah ulang laporannya. Bila baru saja dianalisis, tekan Ctrl+Shift+R (di HP: tutup tab lalu buka lagi) agar browser memakai versi terbaru.</p>';
  } else {
  const qCard = (title, item, valueText, extra = '') => `
    <div class="q-card">
      <div class="q-top"><h3>${title}</h3><span class="pill ${pillClass(item.level)}">${esc(item.level)}</span></div>
      <div class="q-val">${valueText}</div>
      ${item.meaning ? `<p>${esc(item.meaning)}</p>` : ''}
      ${extra}
      <p class="muted small">${esc(item.formula || '')}${item.detail ? `. ${esc(item.detail)}` : ''}</p>
      <p class="muted small">Patokan: ${esc(item.threshold)} · <span class="src">${esc(item.source)}</span></p>
    </div>`;
  const e = q.earnings;
  const f = q.piotroski;
  const fRows = f.tests
    .map((t) => `<tr><td><span class="pill ${t.pass == null ? 'na' : t.pass ? 'lulus' : 'gagal'}">${t.pass == null ? 'data kurang' : t.pass ? '+1' : '0'}</span></td><td>${esc(t.label)}<div class="muted">${esc(t.meaning)}</div></td><td>${esc(t.detail)}</td></tr>`)
    .join('');
  panel('kualitas').innerHTML = `
    <p class="muted">Rasio pelengkap di luar rumus Graham, untuk melihat seberapa bagus bisnisnya menghasilkan laba dan uang tunai. Dihitung dari laporan yang Anda unggah.</p>
    <div class="q-grid">
      ${qCard('ROE', q.roe, fmt(q.roe.value, 'pct'))}
      ${qCard('ROIC', q.roic, fmt(q.roic.value, 'pct'))}
      ${qCard(
        'Kualitas laba',
        e,
        e.ratio == null ? '—' : `${fmt(e.ratio, 'x')} <small>arus kas operasi / laba</small>`,
        `${e.multi ? `<p class="small">Gabungan ${e.multi.years[0]}-${e.multi.years.at(-1)}: <b>${fmt(e.multi.ratio, 'x')}</b></p>` : ''}${e.accruals != null ? `<p class="small">Rasio akrual: <b>${fmt(e.accruals, 'pct')}</b> <span class="muted">(negatif = arus kas lebih besar dari laba, baik)</span></p>` : ''}`,
      )}
      ${qCard('Piotroski F-score', f, f.score == null ? '—' : `${f.score}<small> / ${f.available} uji</small>`, f.note ? `<p class="muted small">${esc(f.note)}</p>` : '')}
    </div>
    ${f.tests.length ? `<h3>Rincian Piotroski F-score (${f.years[0]} vs ${f.years[1]})</h3>
    <div class="tablewrap"><table><thead><tr><th>Poin</th><th>Uji</th><th>Angka</th></tr></thead><tbody>${fRows}</tbody></table></div>` : ''}`;
  }

  // Semua angka
  panel('metrik').innerHTML = `
    <h3>Metrik</h3><div class="tablewrap"><table><tbody>
    ${r.metrics.map((x) => `<tr><td>${esc(x.label)}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ''}</td><td class="num">${esc(fmt(x.value, x.format, cur))}</td><td class="src">${esc(x.source || '')}</td></tr>`).join('')}
    </tbody></table></div>
    <h3>Valuasi</h3><div class="tablewrap"><table><tbody>
    ${Object.entries(v)
      .map(([k, x]) => {
        const [label, f] = VALUATION_LABELS[k] || [k, ''];
        return `<tr><td>${esc(label)}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ''}</td><td class="num">${esc(fmt(x.value, f, cur))}</td><td class="src">${esc(x.source || '')}</td></tr>`;
      })
      .join('')}
    </tbody></table></div>
    <h3>Per periode</h3><div class="tablewrap"><table><thead><tr><th>Periode</th><th>Basis</th><th>Pendapatan</th><th>Laba induk</th><th>EPS</th><th>CR</th><th>QR</th><th>BVPS</th><th>Utang/ekuitas</th></tr></thead><tbody>
    ${r.periods
      .map(
        (p) =>
          `<tr><td>${esc(p.label)}</td><td>${esc(p.basis)}</td><td class="num">${fmt(p.revenue, 'money', cur)}</td><td class="num">${fmt(p.netParent, 'money', cur)}</td><td class="num">${fmt(p.eps, 'perShare', cur)}</td><td class="num">${fmt(p.currentRatio, 'x')}</td><td class="num">${fmt(p.quickRatio, 'x')}</td><td class="num">${fmt(p.bvps, 'perShare', cur)}</td><td class="num">${fmt(p.debtToEquity, 'x')}</td></tr>`,
      )
      .join('')}
    </tbody></table></div>`;
  showTab(state.tab, false);
}

const panel = (name) => document.querySelector(`[data-panel="${name}"]`);
function showTab(name, redraw = true) {
  state.tab = name;
  store.set('graham.tab', name);
  document.querySelectorAll('#tabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  document.querySelectorAll('.tabpanel').forEach((p) => (p.hidden = p.dataset.panel !== name));
  // Grafik digambar ulang saat tabnya terlihat supaya lebarnya pas.
  if (redraw && state.report && (name === 'grafik' || name === 'ringkasan')) renderReport(state.report);
}
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) showTab(b.dataset.tab);
});
function applyFilter(f) {
  store.set('graham.filter', f);
  document.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === f)));
  document.querySelectorAll('[data-panel="kriteria"] tr[data-st]').forEach((tr) => (tr.hidden = f !== 'semua' && tr.dataset.st !== f));
}
panel('kriteria').addEventListener('click', (e) => {
  const b = e.target.closest('[data-filter]');
  if (b) applyFilter(b.dataset.filter);
});
let lastW = window.innerWidth;
window.addEventListener('resize', () => {
  if (Math.abs(window.innerWidth - lastW) > 40 && state.report) {
    lastW = window.innerWidth;
    renderReport(state.report);
  }
});
// ---------- Aksi ----------
function download(name, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
function flash(el, text) {
  const old = el.textContent;
  el.textContent = text;
  setTimeout(() => (el.textContent = old), 1500);
}
$('saveHistory').addEventListener('click', (e) => {
  if (!state.report) return;
  store.set('graham.history', addToHistory(store.get('graham.history', []), { ...summarizeForHistory(state.report), headline: state.report.conclusion.headline, report: state.report }));
  renderHistory();
  flash(e.target, 'Tersimpan ✓');
});
$('downloadReport').addEventListener('click', () => state.report && download(`analisis_${state.report.company.ticker || 'saham'}_${state.report.asOf}.json`, state.report));
$('copyForAI').addEventListener('click', async (e) => {
  if (!state.report) return;
  let prompt = '';
  try {
    const md = await (await fetch('docs/PROMPT_ANALISA.md')).text();
    prompt = (md.match(/```text\n([\s\S]*?)```/) || [, ''])[1];
  } catch {
    /* tanpa prompt */
  }
  await navigator.clipboard.writeText(`${prompt}\n${renderText(state.report)}`);
  flash(e.target, 'Tersalin ✓');
});
$('copyPdfPrompt').addEventListener('click', async (e) => {
  try {
    const md = await (await fetch('docs/PROMPT_PDF_KE_JSON.md')).text();
    await navigator.clipboard.writeText((md.match(/```text\n([\s\S]*?)```/) || [, md])[1]);
    flash(e.target, 'tersalin');
  } catch {
    window.open('docs/PROMPT_PDF_KE_JSON.md', '_blank');
  }
});

// ---------- Riwayat ----------
function renderHistory() {
  const list = store.get('graham.history', []);
  if (!list.length) {
    $('history').innerHTML = '<p class="hint">Belum ada riwayat. Klik "Simpan ke riwayat" setelah analisis.</p>';
    return;
  }
  $('history').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Waktu</th><th>Kode</th><th>Neraca</th><th>Harga</th><th>P/E</th><th>P/B</th><th>Kesimpulan</th><th>Risiko</th><th></th></tr></thead><tbody>${list
    .map(
      (h, i) =>
        `<tr><td>${esc(new Date(h.generatedAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }))}</td><td>${esc(h.ticker || '')}</td><td>${esc(h.asOf)}</td><td class="num">${fmt(h.price, 'perShare')}</td><td class="num">${fmt(h.pe, 'x')}</td><td class="num">${fmt(h.pb, 'x')}</td><td>${esc(h.headline || '')}</td><td>${h.riskScore ?? '—'}</td><td><button type="button" class="ghost small" data-open="${i}">buka</button></td></tr>`,
    )
    .join('')}</tbody></table></div>`;
}
$('history').addEventListener('click', (e) => {
  const i = e.target.dataset.open;
  if (i == null) return;
  const h = store.get('graham.history', [])[Number(i)];
  if (h?.report) {
    $('result').hidden = false;
    state.report = h.report;
    renderReport(h.report);
    $('conclusion').scrollIntoView({ behavior: 'smooth' });
  }
});
$('exportHistory').addEventListener('click', () => download(`riwayat-graham-${new Date().toISOString().slice(0, 10)}.json`, store.get('graham.history', [])));
$('importHistory').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const incoming = JSON.parse(await f.text());
    let list = store.get('graham.history', []);
    for (const h of Array.isArray(incoming) ? incoming : [incoming.summary ? { ...incoming.summary, report: incoming.report } : incoming]) list = addToHistory(list, h);
    store.set('graham.history', list);
    renderHistory();
  } catch (err) {
    $('loadMsg').textContent = `Gagal impor riwayat: ${err.message}`;
  }
  e.target.value = '';
});
$('clearHistory').addEventListener('click', () => {
  if (confirm('Hapus semua riwayat di browser ini?')) {
    store.set('graham.history', []);
    renderHistory();
  }
});

const screener = initScreener({
  repo: REPO,
  getPrices: () => state.prices,
  getNames: () => Object.fromEntries(Object.entries(state.universe?.tickers || {}).map(([k, v]) => [k, v.name])),
  onPick: (t) => {
    location.hash = '';
    pickTicker(t);
  },
  onCompare: (t) => {
    compare.add(t);
    location.hash = '#bandingkan';
  },
});
const compare = initCompare({
  repo: REPO,
  getPrices: () => state.prices,
  onPick: (t) => {
    location.hash = '';
    pickTicker(t);
  },
});

watchTables();
renderHistory();
loadPrices();
restoreSaved();

// ---------- Halaman: Analisis / Screener / Panduan ----------
function showPage() {
  const page = { '#panduan': 'panduan', '#screener': 'screener', '#bandingkan': 'bandingkan' }[location.hash] || 'analisis';
  $('pageAnalisis').hidden = page !== 'analisis';
  $('pageScreener').hidden = page !== 'screener';
  $('pageBandingkan').hidden = page !== 'bandingkan';
  if (page === 'bandingkan') compare.show();
  $('pagePanduan').hidden = page !== 'panduan';
  if (page === 'screener') screener.show();
  for (const a of document.querySelectorAll('.pagenav [data-page]')) {
    if (a.dataset.page === page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (page !== 'analisis') window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', showPage);
showPage();

// ---------- Aplikasi yang bisa di-install (PWA) ----------
// sw.js menyimpan halaman untuk dipakai offline; tombol "Pasang aplikasi" muncul bila browser mendukung.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // Versi baru situs: service worker baru langsung aktif, lalu halaman dimuat ulang sekali agar memakai versi terbaru.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => reg.update())
    .catch(() => {});
}
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('installApp').hidden = false;
});
$('installApp').addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => null);
  installPrompt = null;
  $('installApp').hidden = true;
});
// Tema tampilan: Otomatis (ikuti perangkat), Terang, atau Gelap. Disimpan di browser ini.
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme(choice) {
  const root = document.documentElement;
  if (choice === 'light' || choice === 'dark') root.dataset.theme = choice;
  else delete root.dataset.theme;
  const dark = choice === 'dark' || (choice !== 'light' && darkQuery.matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#182029' : '#f4f6f8');
  for (const b of document.querySelectorAll('[data-theme-choice]')) b.setAttribute('aria-checked', String(b.dataset.themeChoice === (choice || 'auto')));
}
function savedTheme() {
  try { return localStorage.getItem('fa.theme') || 'auto'; } catch { return 'auto'; }
}
for (const b of document.querySelectorAll('[data-theme-choice]')) {
  b.addEventListener('click', () => {
    const choice = b.dataset.themeChoice;
    try { choice === 'auto' ? localStorage.removeItem('fa.theme') : localStorage.setItem('fa.theme', choice); } catch {}
    applyTheme(choice);
  });
}
darkQuery.addEventListener?.('change', () => applyTheme(savedTheme()));
applyTheme(savedTheme());

window.addEventListener('appinstalled', () => {
  $('installApp').hidden = true;
});
