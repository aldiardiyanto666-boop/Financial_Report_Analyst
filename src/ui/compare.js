// Halaman Bandingkan: 2-4 saham berdampingan dengan median sektornya.
import { compareStocks, MAX_COMPARE } from '../engine/compare.js';
import { fmt } from '../format.js';
import { loadFundamentals, NO_DATA_HINT } from './fundamentals-data.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'fa.compare';
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((t) => /^[A-Z]{4}$/.test(t)).slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
};
const write = (v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* abaikan */
  }
};

const cell = (v, format) => (format === 'text' ? esc(v ?? '—') : fmt(v, format));

/** Kalimat ringkas: siapa termurah, siapa paling menguntungkan, dan posisi tiap saham terhadap sektornya. */
export function compareSummary(res) {
  const ok = res.stocks.filter((s) => !s.missing);
  if (ok.length < 1) return [];
  const out = [];
  const row = (id) => res.rows.find((r) => r.id === id);
  const name = (i) => res.stocks[i].ticker;
  const pe = row('pe');
  const roe = row('roe');
  const dy = row('dy');
  if (ok.length > 1) {
    if (pe.best != null) out.push(`Termurah menurut P/E: ${name(pe.best)} (${fmt(pe.cells[pe.best], 'x')}).`);
    if (roe.best != null) out.push(`Paling menguntungkan bagi pemegang saham (ROE tertinggi): ${name(roe.best)} (${fmt(roe.cells[roe.best], 'pct')}).`);
    if (dy.best != null) out.push(`Dividend yield tertinggi: ${name(dy.best)} (${fmt(dy.cells[dy.best], 'pct')}).`);
  }
  for (const s of ok) {
    const sec = res.sectors.find((x) => x.sector === s.sector);
    if (!sec || sec.values.count < 3) continue;
    const parts = [];
    const p = s.values.pe;
    const sp = sec.values.pe;
    const rel = (a, b, lo, hi) => (Math.abs(a - b) <= Math.abs(b) * 0.02 ? 'setara' : a < b ? lo : hi);
    if (typeof p === 'number' && typeof sp === 'number' && p > 0) parts.push(`P/E ${rel(p, sp, 'lebih rendah dari', 'lebih tinggi dari')} median sektor (${fmt(p, 'x')} vs ${fmt(sp, 'x')})`.replace('setara median', 'setara dengan median'));
    const r = s.values.roe;
    const sr = sec.values.roe;
    if (typeof r === 'number' && typeof sr === 'number') parts.push(`ROE ${rel(r, sr, 'di bawah', 'di atas').replace('setara', 'setara dengan')} median (${fmt(r, 'pct')} vs ${fmt(sr, 'pct')})`);
    if (parts.length) out.push(`${s.ticker}: ${parts.join(', ')}.`);
  }
  return out;
}

/**
 * @param {{ repo: string, getPrices: () => object|null, onPick: (t: string) => void }} ctx
 */
export function initCompare(ctx) {
  const st = { list: read(), data: null, error: null };

  async function ensure() {
    if (st.data) return;
    try {
      st.data = await loadFundamentals(ctx.repo);
      st.error = null;
      $('cmpCodes').innerHTML = Object.entries(st.data.tickers || {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([t, f]) => `<option value="${esc(t)}">${esc(f.name || '')}</option>`)
        .join('');
    } catch (e) {
      st.error = e.message;
    }
    render();
  }

  function add(t) {
    t = String(t || '').trim().toUpperCase();
    const msg = $('cmpMsg');
    msg.textContent = '';
    if (!/^[A-Z]{4}$/.test(t)) {
      msg.textContent = 'Isi kode saham 4 huruf, mis. BBCA.';
      return;
    }
    if (st.list.includes(t)) return;
    if (st.list.length >= MAX_COMPARE) {
      msg.textContent = `Maksimal ${MAX_COMPARE} saham. Hapus salah satu dulu.`;
      return;
    }
    st.list.push(t);
    write(st.list);
    render();
  }

  function render() {
    $('cmpChips').innerHTML = st.list.map((t) => `<button type="button" class="chip" data-rm="${esc(t)}" title="Hapus dari perbandingan">${esc(t)} ✕</button>`).join('') || '<span class="muted small">Belum ada saham. Tambahkan 2-4 kode.</span>';
    const box = $('cmpResult');
    if (st.error) {
      box.innerHTML = `<p class="hint">Data fundamental belum tersedia (${esc(st.error)}). ${NO_DATA_HINT}</p>`;
      return;
    }
    if (!st.data) {
      box.innerHTML = '<p class="hint">Memuat data…</p>';
      return;
    }
    if (!st.list.length) {
      box.innerHTML = '';
      return;
    }
    const res = compareStocks(st.data, ctx.getPrices()?.tickers || {}, st.list);
    const summary = compareSummary(res);
    const head = [
      ...res.stocks.map((s) => `<th class="num">${esc(s.ticker)}${s.missing ? '<div class="muted small">tidak ada data</div>' : `<div class="muted small">${esc(s.sectorLabel)}</div>`}</th>`),
      ...res.sectors.map((s) => `<th class="num cmp-sector">Median sektor<div class="muted small">${esc(s.label)} · ${s.values.count} saham</div></th>`),
    ].join('');
    const body = res.rows
      .map(
        (r) => `<tr><td>${esc(r.label)}${r.hint ? `<div class="muted small">${esc(r.hint)}</div>` : ''}</td>${r.cells
          .map((v, i) => `<td class="num${i === r.best ? ' cmp-best' : ''}${i >= res.stocks.length ? ' cmp-sector' : ''}">${cell(v, r.format)}</td>`)
          .join('')}</tr>`,
      )
      .join('');
    box.innerHTML = `
      ${summary.length ? `<ul class="cmp-summary">${summary.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <div class="tablewrap"><table class="cmp-table"><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table></div>
      <p class="muted small">Sel berwarna = terbaik di antara saham yang dibandingkan. Median sektor dihitung dari semua saham IDX di sektor itu yang punya harga (median lebih tahan terhadap angka ekstrem daripada rata-rata).</p>
      <p class="row">${res.stocks
        .filter((s) => !s.missing)
        .map((s) => `<button type="button" class="ghost" data-analyze="${esc(s.ticker)}">Analisis lengkap ${esc(s.ticker)}</button>`)
        .join('')}</p>
      <p class="fine">Sumber: ${esc(st.data.source || 'Yahoo Finance')}, data ${new Date(st.data.updatedAt).toLocaleDateString('id-ID', { dateStyle: 'medium' })}. Tidak resmi; bukan saran investasi.</p>`;
  }

  $('cmpForm').addEventListener('submit', (e) => {
    e.preventDefault();
    add($('cmpInput').value);
    $('cmpInput').value = '';
  });
  $('cmpChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    st.list = st.list.filter((t) => t !== b.dataset.rm);
    write(st.list);
    render();
  });
  $('cmpResult').addEventListener('click', (e) => {
    const a = e.target.closest('[data-analyze]');
    if (a) ctx.onPick(a.dataset.analyze);
  });

  return {
    show() {
      render();
      ensure();
    },
    add(t) {
      add(t);
    },
    refresh() {
      if (st.data) render();
    },
  };
}
