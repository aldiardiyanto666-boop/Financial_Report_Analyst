// Tabel periksa/ubah angka hasil baca PDF (atau isian manual) sebelum dipakai analisis.
// Pembacaan PDF tidak pernah 100% tepat, jadi pengguna selalu melihat angka dan baris asalnya dulu.
import { INCOME_FIELDS, BALANCE_FIELDS, CASHFLOW_FIELDS, SECTORS } from '../engine/fields.js';
import { PDF_FIELDS, pdfFieldsToDocument } from '../importers/pdf-statement.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LABELS = { balanceSheet: BALANCE_FIELDS, incomeStatement: INCOME_FIELDS, cashFlow: CASHFLOW_FIELDS };
const GROUPS = [
  ['balanceSheet', 'Laporan posisi keuangan (neraca)'],
  ['incomeStatement', 'Laba rugi'],
  ['cashFlow', 'Arus kas'],
];
const UNITS = [
  [1, 'Rupiah penuh'],
  [1e3, 'ribuan'],
  [1e6, 'jutaan'],
  [1e9, 'miliaran'],
];
// Pilihan sektor: sektor Graham, plus subsektor yang punya ukuran khusus (src/engine/sector-rules.js).
const SECTOR_OPTIONS = [
  ['industrial', 'industri/manufaktur/dagang'],
  ['industrial:property', 'properti & real estat'],
  ['utility', 'utilitas/telekomunikasi'],
  ['railroad', 'transportasi'],
  ['retail', 'ritel'],
  ['financial:bank', 'keuangan: bank'],
  ['financial:insurance', 'keuangan: asuransi'],
  ['financial:multifinance', 'keuangan: pembiayaan (multifinance)'],
  ['financial:securities', 'keuangan: sekuritas'],
  ['financial', 'keuangan: lainnya'],
  ['other', 'lainnya'],
];
const ONLY = Object.fromEntries(PDF_FIELDS.filter((f) => f.only).map((f) => [f.key, f.only]));
const subOf = (v) => String(v).split(':')[1] || null;

const fmtIn = (v) => (v == null ? '' : v.toLocaleString('id-ID', { maximumFractionDigits: 4 }));
/** "1.234.567,8" / "(1.234)" / "-1234.5" -> angka */
export function parseInput(s) {
  let t = String(s ?? '').trim();
  if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
  t = t.replace(/[()\s-]/g, '');
  if (/,\d{1,4}$/.test(t) || /\.\d{3}/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

/** Hasil kosong untuk isian manual. */
export function emptyParsed() {
  return {
    fields: PDF_FIELDS.map((f) => ({ group: f.group, key: f.key, cur: null, prior: null, line: '', page: null })),
    meta: { name: '', ticker: '', unit: 1e6, currency: 'IDR', endDate: '', priorEndDate: '', months: 12, sector: 'industrial' },
    warnings: [],
  };
}

/**
 * Tampilkan tabel periksa di elemen host. Mengembalikan Promise berisi dokumen JSON, atau null bila dibatalkan.
 * @param {HTMLElement} host
 * @param {{ parsed, fileName, title }} opts
 */
export function openReview(host, { parsed, fileName = 'isian manual', title }) {
  const { fields, meta, warnings } = parsed;
  const found = fields.filter((f) => f.cur != null).length;
  host.hidden = false;
  host.innerHTML = `
    <div class="card-head"><h2>${esc(title || `Periksa angka dari ${fileName}`)}</h2></div>
    <p class="muted">${
      found
        ? `${found} pos terbaca dari PDF. Cocokkan dengan laporan aslinya (arahkan kursor ke angka untuk melihat baris asalnya), perbaiki yang salah, isi yang kosong bila ada, lalu klik <b>Pakai angka ini</b>.`
        : 'Isi angka dari laporan keuangan. Cukup pos yang Anda punya; yang kosong dianggap tidak ada. Format bebas: 1.234.567 atau (1.234) untuk negatif.'
    }</p>
    ${warnings.length ? `<ul class="warn-list">${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <div class="rv-meta">
      <label>Kode saham<input name="ticker" value="${esc(meta.ticker)}" maxlength="6" placeholder="mis. BBCA" required></label>
      <label>Nama emiten<input name="name" value="${esc(meta.name)}" placeholder="PT ... Tbk"></label>
      <label>Sektor<select name="sector">${SECTOR_OPTIONS.filter(([v]) => SECTORS.includes(v.split(':')[0]))
        .map(([v, l]) => `<option value="${v}" ${v === (meta.subsector ? `${meta.sector}:${meta.subsector}` : meta.sector) ? 'selected' : ''}>${esc(l)}</option>`)
        .join('')}</select></label>
      <label>Satuan angka<select name="unit">${UNITS.map(([u, l]) => `<option value="${u}" ${u === meta.unit ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Akhir periode<input name="endDate" type="date" value="${esc(meta.endDate || '')}" required></label>
      <label>Lama periode<select name="months">${[[12, '1 tahun (tahunan)'], [9, '9 bulan'], [6, '6 bulan'], [3, '3 bulan']].map(([m, l]) => `<option value="${m}" ${m === meta.months ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Mata uang<select name="currency"><option ${meta.currency === 'IDR' ? 'selected' : ''}>IDR</option><option ${meta.currency === 'USD' ? 'selected' : ''}>USD</option></select></label>
    </div>
    <div class="rv-table">
      <table>
        <thead><tr><th>Pos</th><th class="num">Periode berjalan</th><th class="num">Pembanding (tahun lalu)</th></tr></thead>
        ${GROUPS.map(
          ([g, title]) => `<tbody><tr class="rv-group"><th colspan="3">${title}</th></tr>
          ${fields
            .filter((f) => f.group === g)
            .map(
              (f, i) => `<tr class="${f.cur == null ? 'rv-empty' : ''}"${ONLY[f.key] ? ` data-only="${ONLY[f.key].join(' ')}"` : ''}>
                <td>${esc(LABELS[g][f.key]?.label || f.key)}${f.key === 'eps' ? ' <span class="muted">(Rupiah per saham, tidak dikali satuan)</span>' : ''}${f.page ? ` <span class="muted">hlm. ${f.page}</span>` : ''}</td>
                <td class="num"><input inputmode="decimal" data-k="${g}.${f.key}.cur" value="${esc(fmtIn(f.cur))}" title="${esc(f.line)}" aria-label="${esc(LABELS[g][f.key]?.label || f.key)}, periode berjalan"></td>
                <td class="num"><input inputmode="decimal" data-k="${g}.${f.key}.prior" value="${esc(fmtIn(f.prior))}" title="${esc(f.line)}" aria-label="${esc(LABELS[g][f.key]?.label || f.key)}, pembanding"></td>
              </tr>`,
            )
            .join('')}</tbody>`,
        ).join('')}
      </table>
    </div>
    <p class="rv-err" role="alert" hidden></p>
    <div class="row actions">
      <button type="button" data-act="ok">Pakai angka ini</button>
      <button type="button" class="ghost" data-act="cancel">Batal</button>
    </div>`;
  // Pos khusus sektor (kredit, DPK, premi, klaim, aset real estat) hanya tampil untuk subsektornya.
  const sectorSel = host.querySelector('[name="sector"]');
  const showOnly = () => {
    const sub = subOf(sectorSel.value);
    for (const tr of host.querySelectorAll('tr[data-only]')) tr.hidden = !tr.dataset.only.split(' ').includes(sub);
  };
  sectorSel.addEventListener('change', showOnly);
  showOnly();
  host.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return new Promise((resolve) => {
    const onClick = (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'cancel') {
        done(null);
        return;
      }
      const q = (n) => host.querySelector(`[name="${n}"]`).value.trim();
      const errs = [];
      const edited = fields.map((f) => {
        const out = { ...f };
        for (const col of ['cur', 'prior']) {
          const v = parseInput(host.querySelector(`[data-k="${f.group}.${f.key}.${col}"]`).value);
          if (Number.isNaN(v)) errs.push(`${LABELS[f.group][f.key]?.label || f.key}: bukan angka`);
          out[col] = Number.isNaN(v) ? null : v;
        }
        return out;
      });
      const ticker = q('ticker').toUpperCase();
      const endDate = q('endDate');
      if (!ticker) errs.push('Isi kode saham.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) errs.push('Isi tanggal akhir periode.');
      if (!edited.some((f) => f.cur != null)) errs.push('Belum ada angka yang diisi.');
      const errEl = host.querySelector('.rv-err');
      if (errs.length) {
        errEl.hidden = false;
        errEl.textContent = errs.join(' ');
        return;
      }
      const m = {
        ...meta,
        ticker,
        name: q('name') || ticker,
        sector: q('sector').split(':')[0],
        subsector: subOf(q('sector')),
        unit: Number(q('unit')),
        currency: q('currency'),
        months: Number(q('months')),
        endDate,
        priorEndDate: `${Number(endDate.slice(0, 4)) - 1}${endDate.slice(4)}`,
      };
      const sub = m.subsector;
      const kept = edited.filter((f) => !ONLY[f.key] || ONLY[f.key].includes(sub));
      if (!sub) delete m.subsector;
      done(pdfFieldsToDocument({ fields: kept, meta: m }, { fileName }));
    };
    const done = (v) => {
      host.removeEventListener('click', onClick);
      host.hidden = true;
      host.innerHTML = '';
      resolve(v);
    };
    host.addEventListener('click', onClick);
  });
}
