// Halaman Screener: saring semua saham IDX dengan kriteria Graham dari prices/fundamentals.json.
import { runScreen, PRESETS, sectorsIn, sectorLabel } from '../engine/screener.js';
import { loadFundamentals, NO_DATA_HINT } from './fundamentals-data.js';
import { fmt } from '../format.js';
import { screenFairValue, SHORT_LABEL, FAIR_STATUS } from '../engine/fair-value.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* abaikan */
    }
  },
};
const PAGE = 50;

/**
 * @param {{ repo: string, getPrices: () => object|null, getNames: () => Record<string,string>, onPick: (ticker: string) => void }} ctx
 */
export function initScreener(ctx) {
  const st = { data: null, error: null, loading: null, shown: PAGE, open: null, opts: store.get('fa.screener', { preset: 'defensive', onlyPassing: true }) };

  const fields = { scrSector: 'sector', scrMaxPe: 'maxPe', scrMaxPb: 'maxPb', scrMinDy: 'minDy', scrMinRoe: 'minRoe' };
  const pct = new Set(['minDy', 'minRoe']);
  for (const [id, key] of Object.entries(fields)) {
    const v = st.opts[key];
    if (v != null && v !== '') $(id).value = pct.has(key) ? v * 100 : v;
  }
  $('scrOnlyPass').checked = st.opts.onlyPassing !== false;
  $('scrNoFin').checked = !!st.opts.excludeFinancial;

  function readOpts() {
    const o = { preset: st.opts.preset || 'defensive', onlyPassing: $('scrOnlyPass').checked, excludeFinancial: $('scrNoFin').checked };
    for (const [id, key] of Object.entries(fields)) {
      const raw = $(id).value.trim();
      if (raw === '') continue;
      if (key === 'sector') o.sector = raw;
      else {
        const n = Number(raw.replace(',', '.'));
        if (Number.isFinite(n)) o[key] = pct.has(key) ? n / 100 : n;
      }
    }
    st.opts = o;
    store.set('fa.screener', o);
    return o;
  }

  async function load() {
    if (st.data || st.loading) return st.loading;
    st.loading = (async () => {
      try {
        st.data = await loadFundamentals(ctx.repo);
        st.error = null;
        const sel = $('scrSector');
        sel.innerHTML = `<option value="">Semua sektor</option>${sectorsIn(st.data)
          .map((s) => `<option value="${esc(s)}">${esc(sectorLabel(s))}</option>`)
          .join('')}`;
        if (st.opts.sector) sel.value = st.opts.sector;
      } catch (e) {
        st.error = e.message;
      }
      render();
    })();
    return st.loading;
  }

  function testPill(t) {
    const cls = t.pass == null ? 'na' : t.pass ? 'lulus' : 'gagal';
    const word = t.pass == null ? 'data kurang' : t.pass ? 'lulus' : 'gagal';
    return `<span class="pill ${cls}" title="${esc(t.note || '')}">${esc(t.label)}: ${word}</span>`;
  }

  function render() {
    const opts = readOpts();
    for (const b of document.querySelectorAll('#scrPreset [data-preset]')) b.setAttribute('aria-pressed', String(b.dataset.preset === opts.preset));
    $('scrPresetNote').textContent = PRESETS[opts.preset].note;
    const box = $('scrResult');
    if (st.error) {
      $('scrInfo').textContent = 'Data belum tersedia';
      box.innerHTML = `<p class="hint">Data fundamental belum tersedia (${esc(st.error)}). ${NO_DATA_HINT}</p>`;
      return;
    }
    if (!st.data) {
      box.innerHTML = '<p class="hint">Memuat data semua saham…</p>';
      return;
    }
    const prices = ctx.getPrices()?.tickers || {};
    const rows = runScreen(st.data, prices, { ...opts, names: ctx.getNames() });
    const total = Object.keys(st.data.tickers || {}).length;
    $('scrInfo').textContent = `${total} saham · data ${new Date(st.data.updatedAt).toLocaleDateString('id-ID', { dateStyle: 'medium' })}`;
    const shown = rows.slice(0, st.shown);
    const head = `<p class="muted small"><b>${rows.length}</b> saham ${opts.onlyPassing ? 'lolos (tidak ada uji yang gagal)' : 'cocok dengan filter'}. Urut: paling sedikit gagal, paling banyak lulus, lalu P/E terendah. Klik baris untuk rincian.</p>`;
    if (!rows.length) {
      box.innerHTML = `${head}<p class="hint">Tidak ada saham yang cocok. Coba longgarkan filter, atau hapus centang "Hanya yang tidak gagal satu uji pun".</p>`;
      return;
    }
    box.innerHTML = `${head}
      <div class="tablewrap"><table class="scr-table">
        <thead><tr><th>Saham</th><th>Sektor</th><th class="num">Harga</th><th class="num">P/E</th><th class="num">P/B</th><th class="num">Div. yield</th><th class="num">ROE</th><th class="num" title="Harga sekarang dibanding harga wajar √(22,5 × EPS × nilai buku)">vs harga wajar</th><th class="num">Uji lulus</th></tr></thead>
        <tbody>${shown
          .map((r) => {
            const m = r.metrics;
            const open = st.open === r.ticker;
            const fv = screenFairValue(m);
            const fvCell = fv.diff == null ? `<span class="pill na">${esc(SHORT_LABEL[fv.status])}</span>` : `${Math.abs(fv.diff) < 0.005 ? '±' : fv.diff < 0 ? '−' : '+'}${Math.abs(fv.diff * 100).toLocaleString('id-ID', { maximumFractionDigits: 0 })}% <span class="pill ${FAIR_STATUS[fv.status].tone}">${esc(SHORT_LABEL[fv.status])}</span>`;
            return `<tr class="scr-row" data-t="${esc(r.ticker)}" aria-expanded="${open}">
              <td class="nm"><b>${esc(r.ticker)}</b> <span class="muted small">${esc(r.name || '')}</span></td>
              <td class="sec">${esc(sectorLabel(r.sector))}</td>
              <td class="num">${fmt(m.price, 'perShare')}</td>
              <td class="num">${fmt(m.pe, 'x')}</td>
              <td class="num">${fmt(m.pb, 'x')}</td>
              <td class="num">${fmt(m.dy, 'pct')}</td>
              <td class="num">${fmt(m.roe, 'pct')}</td>
              <td class="num scr-fv">${fvCell}</td>
              <td class="num scr-score"><span class="pill ${r.failed ? 'gagal' : r.passed === r.total ? 'lulus' : 'na'}">${r.passed}/${r.total}</span></td>
            </tr>${
              open
                ? `<tr class="detail"><td colspan="9">
                ${fv.fairValue != null ? `<p class="small"><b>Harga wajar ${fmt(fv.fairValue, 'perShare')}</b>, harga beli aman ≤ ${fmt(fv.buyBelow, 'perShare')} (diskon ⅓). ${esc(FAIR_STATUS[fv.status].label)}.${fv.status === 'jebakan' ? ' Pernah rugi di tahun yang tersedia (atau rugi di tahun buku terakhir).' : ''} Untuk hitungan lengkap dengan pertumbuhan laba, buka analisis lengkap.</p>` : ''}
                <div class="scr-tests">${r.tests.map(testPill).join('')}</div>
                <p class="small muted">EPS ${fmt(m.eps, 'perShare')} · nilai buku/saham ${fmt(m.bvps, 'perShare')} · Graham Number ${fmt(m.grahamNumber, 'perShare')} · NCAV/saham ${fmt(m.ncavps, 'perShare')} · current ratio ${fmt(m.currentRatio, 'x')} · pertumbuhan EPS ${m.epsFrom ?? '?'}-${m.epsTo ?? '?'} ${fmt(m.epsGrowth, 'pct')} · kapitalisasi ${fmt(m.mcap, 'money')}</p>
                <button type="button" data-analyze="${esc(r.ticker)}">Analisis lengkap ${esc(r.ticker)}</button>
                <button type="button" class="ghost" data-compare="${esc(r.ticker)}">+ Bandingkan</button>
              </td></tr>`
                : ''
            }`;
          })
          .join('')}</tbody>
      </table></div>
      ${rows.length > st.shown ? `<p><button type="button" class="ghost" data-more>Tampilkan ${Math.min(PAGE, rows.length - st.shown)} lagi (dari ${rows.length})</button></p>` : ''}
      <p class="fine">Sumber: ${esc(st.data.source || 'Yahoo Finance')}. Tidak resmi, bisa berbeda dari laporan keuangan; sektor keuangan memakai uji yang berlaku saja. Bukan saran investasi.</p>`;
  }

  $('scrPreset').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    st.opts.preset = b.dataset.preset;
    store.set('fa.screener', st.opts);
    st.shown = PAGE;
    render();
  });
  for (const id of [...Object.keys(fields), 'scrOnlyPass', 'scrNoFin']) {
    $(id).addEventListener(id.startsWith('scrM') ? 'input' : 'change', () => {
      st.shown = PAGE;
      render();
    });
  }
  $('scrResult').addEventListener('click', (e) => {
    const a = e.target.closest('[data-analyze]');
    if (a) return ctx.onPick(a.dataset.analyze);
    const c = e.target.closest('[data-compare]');
    if (c) return ctx.onCompare?.(c.dataset.compare);
    if (e.target.closest('[data-more]')) {
      st.shown += PAGE;
      return render();
    }
    const r = e.target.closest('tr.scr-row');
    if (r) {
      st.open = st.open === r.dataset.t ? null : r.dataset.t;
      render();
    }
  });

  return {
    show() {
      load();
      render();
    },
    refresh() {
      if (st.data) render();
    },
  };
}
