// Antarmuka halaman web. Semua perhitungan ada di src/engine (juga dipakai CLI dan test).
import { runAnalysis, fetchPriceFromCsvUrl, googleFinanceSymbol, priceChanges, summarizeForHistory, addToHistory } from './src/engine/index.js';
import { fmt, VALUATION_LABELS, CHECK_GROUPS, METHOD_LABELS } from './src/format.js';
import { renderText } from './src/render-text.js';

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

const state = { files: [], news: [], report: null, priceHistory: null };

// ---------- File ----------
function renderFiles() {
  $('fileList').innerHTML = state.files
    .map((f, i) => {
      const ps = (f.data.periods || []).map((p) => p.label || `${p.type} ${p.endDate}`).join(', ');
      return `<li><span><b>${esc(f.name)}</b> · ${esc(f.data.company?.ticker || '')} · ${esc(ps)}</span><button type="button" data-rm="${i}" class="ghost">hapus</button></li>`;
    })
    .join('');
  const t = state.files.map((f) => f.data.company?.ticker).find(Boolean);
  if (t && !$('ticker').value) $('ticker').value = t;
  updateFormula();
}
$('fileList').addEventListener('click', (e) => {
  const i = e.target.dataset.rm;
  if (i != null) {
    state.files.splice(Number(i), 1);
    renderFiles();
  }
});
function addFile(name, text) {
  try {
    const data = JSON.parse(text);
    state.files.push({ name, data });
    (data.newsNotes || []).forEach((n) => state.news.push(n));
    renderFiles();
    renderNews();
  } catch (e) {
    showErrors([`${name}: JSON tidak valid (${e.message}). Pastikan AI hanya mengeluarkan JSON, tanpa teks lain.`]);
  }
}
$('files').addEventListener('change', async (e) => {
  for (const f of e.target.files) addFile(f.name, await f.text());
  e.target.value = '';
});
$('addPaste').addEventListener('click', () => {
  const t = $('paste').value.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  if (!t) return;
  addFile(`tempel-${state.files.length + 1}.json`, t);
  $('paste').value = '';
});
async function loadExample(path) {
  const res = await fetch(path);
  addFile(path.split('/').pop(), await res.text());
}
$('loadExample').addEventListener('click', () => loadExample('examples/contoh-tbk-fiktif.json'));
$('loadBethlehem').addEventListener('click', () => loadExample('examples/bethlehem-steel-1928.json'));
$('clearFiles').addEventListener('click', () => {
  state.files = [];
  state.news = [];
  renderFiles();
  renderNews();
});

// ---------- Prompt ----------
async function copyPromptFrom(path, button) {
  try {
    const md = await (await fetch(path)).text();
    const m = md.match(/```text\n([\s\S]*?)```/);
    await navigator.clipboard.writeText(m ? m[1] : md);
    flash(button, 'tersalin');
  } catch {
    window.open(path, '_blank');
  }
}
function flash(el, text) {
  const old = el.textContent;
  el.textContent = text;
  setTimeout(() => (el.textContent = old), 1500);
}
$('copyPdfPrompt').addEventListener('click', (e) => copyPromptFrom('docs/PROMPT_PDF_KE_JSON.md', e.target));
$('copyNewsPrompt').addEventListener('click', (e) => copyPromptFrom('docs/PROMPT_BERITA.md', e.target));

// ---------- Harga ----------
const settings = store.get('graham.settings', {});
for (const id of ['csvUrl', 'bond', 'aaa', 'minRev']) if (settings[id]) $(id).value = settings[id];
function saveSettings() {
  store.set('graham.settings', { csvUrl: $('csvUrl').value, bond: $('bond').value, aaa: $('aaa').value, minRev: $('minRev').value });
}
function updateFormula() {
  const sym = googleFinanceSymbol($('ticker').value) || 'IDX:BBCA';
  $('gfFormula').textContent = `=GOOGLEFINANCE("${sym}","price")`;
}
$('ticker').addEventListener('input', updateFormula);
$('fetchPrice').addEventListener('click', async () => {
  saveSettings();
  $('priceMsg').textContent = 'Mengambil...';
  const r = await fetchPriceFromCsvUrl($('csvUrl').value.trim(), $('ticker').value.trim());
  if (r.price != null) {
    $('price').value = r.price;
    $('priceDate').value = new Date().toISOString().slice(0, 10);
    state.priceHistory = r.history.length > 1 ? priceChanges(r.history) : null;
    const h = state.priceHistory;
    $('priceMsg').textContent =
      `Harga ${fmt(r.price, 'perShare')} dari Google Sheets.` +
      (h ? ` Riwayat ${h.from} s.d. ${h.to}: ${fmt(h.changeOverRange, 'pct')}, tertinggi ${fmt(h.high, 'perShare')}, terendah ${fmt(h.low, 'perShare')}.` : '') +
      (r.errors.length ? ` Catatan: ${r.errors.join(' ')}` : '');
  } else {
    $('priceMsg').textContent = `${r.errors.join(' ')} Isi harga secara manual.`;
  }
});

// ---------- Berita ----------
function renderNews() {
  $('newsList').innerHTML = state.news
    .map((n, i) => `<li><span>${esc(n.date || '?')} · ${esc(n.source || '')} · <span class="pill ${n.sentiment === 'negatif' ? 'gagal' : n.sentiment === 'positif' ? 'lulus' : 'na'}">${esc(n.sentiment || 'netral')}</span>${n.riskFlag ? ' <b>risiko</b>' : ''}<br>${esc(n.summary)}</span><button type="button" data-rmn="${i}" class="ghost">hapus</button></li>`)
    .join('');
}
$('newsList').addEventListener('click', (e) => {
  const i = e.target.dataset.rmn;
  if (i != null) {
    state.news.splice(Number(i), 1);
    renderNews();
  }
});
$('addNews').addEventListener('click', () => {
  const summary = $('newsSummary').value.trim();
  if (!summary) return;
  state.news.push({ date: $('newsDate').value || null, source: $('newsSource').value.trim() || null, summary, sentiment: $('newsSent').value, riskFlag: $('newsRisk').checked });
  $('newsSummary').value = '';
  $('newsRisk').checked = false;
  renderNews();
});

// ---------- Analisis ----------
function showErrors(list) {
  const el = $('errors');
  el.hidden = !list.length;
  el.textContent = list.join('\n');
}

$('run').addEventListener('click', () => {
  showErrors([]);
  saveSettings();
  if (!state.files.length) return showErrors(['Belum ada file JSON. Unggah file atau muat contoh dulu.']);
  // Catatan berita dari daftar di halaman menggantikan yang ada di file (sudah dimuat ke daftar saat file dibaca)
  const files = state.files.map((f) => ({ name: f.name, data: { ...f.data, newsNotes: [] } }));
  const n = (id) => ($(id).value === '' ? undefined : Number($(id).value));
  try {
    const report = runAnalysis(files, {
      price: n('price'),
      priceDate: $('priceDate').value || undefined,
      priceSource: n('price') != null ? ($('csvUrl').value && $('priceMsg').textContent.startsWith('Harga') ? 'Google Sheets (GOOGLEFINANCE)' : 'input manual') : undefined,
      growthRatePct: n('g'),
      bondYieldPct: n('bond'),
      aaaYieldPct: n('aaa'),
      minRevenueForSize: n('minRev'),
    });
    report.newsNotes = state.news.map((x) => ({ sentiment: 'netral', riskFlag: false, ...x }));
    if ($('ticker').value && !report.company.ticker) report.company.ticker = $('ticker').value.toUpperCase();
    report.priceHistory = state.priceHistory;
    state.report = report;
    renderReport(report);
  } catch (e) {
    showErrors([e.message]);
  }
});

function tile(k, v, s) {
  return `<div class="tile"><div class="k">${esc(k)}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
}

function renderReport(r) {
  const cur = r.company.currency || 'IDR';
  const m = Object.fromEntries(r.metrics.map((x) => [x.id, x]));
  const v = r.valuation;
  const parts = [];
  parts.push(`<section class="card"><h2>${esc(r.company.name || r.company.ticker || 'Hasil analisis')} ${r.company.ticker ? `(${esc(r.company.ticker)})` : ''}</h2>
    <p class="hint">Neraca per ${esc(r.asOf)} (${esc(r.latestPeriod)}). Basis laba: <b>${esc(METHOD_LABELS[r.basis.method])}</b> [${esc(r.basis.components.join('; '))}]. Sektor: ${esc(r.company.sector)}.</p>`);
  if (r.warnings.length) parts.push(`<div class="warn"><b>Perhatikan</b><ul>${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>`);
  parts.push(`<div class="tiles">
    ${tile('Harga', fmt(r.price.value, 'perShare', cur), esc(r.price.date || ''))}
    ${tile(`EPS (${r.basis.method})`, fmt(m.eps.value, 'perShare', cur))}
    ${tile('P/E', fmt(m.pe.value, 'x'))}
    ${tile('P/B', fmt(m.pb.value, 'x'))}
    ${tile('Nilai V = EPS×(8,5+2g)', fmt(v.growthValue.value, 'perShare', cur), v.growthValue.g == null ? 'isi g' : `g = ${v.growthValue.g}%`)}
    ${tile('Batas P/E×P/B 22,5', fmt(v.grahamNumber.value, 'perShare', cur))}
    ${tile('NCAV per saham', fmt(m.ncavps.value, 'perShare', cur))}
    ${tile('Skor risiko (aturan)', `${r.risk.score ?? '—'} <span class="pill ${esc(r.risk.level === 'data kurang' ? 'na' : r.risk.level)}">${esc(r.risk.level)}</span>`, esc(r.risk.coverage))}
  </div>`);
  parts.push(`<div class="row" style="margin-top:12px">
    <button type="button" id="saveHistory">Simpan ke riwayat</button>
    <button type="button" id="downloadReport">Unduh laporan (JSON)</button>
    <button type="button" id="copyForAI">Salin teks + prompt untuk analisa AI</button>
  </div></section>`);

  // Kriteria
  parts.push('<section class="card"><h2>Kriteria Graham</h2>');
  for (const [g, items] of Object.entries(r.checks)) {
    const pass = items.filter((c) => c.status === 'lulus').length;
    parts.push(`<h3>${esc(CHECK_GROUPS[g])} · ${pass}/${items.length} lulus</h3><div class="tablewrap"><table><thead><tr><th>Status</th><th>Uji</th><th>Nilai</th><th>Syarat</th><th>Sumber</th></tr></thead><tbody>`);
    for (const c of items) {
      parts.push(`<tr><td><span class="pill ${c.status === 'data kurang' ? 'na' : c.status}">${esc(c.status)}</span></td><td>${esc(c.label)}${c.note ? `<div class="hint">${esc(c.note)}</div>` : ''}</td><td class="num">${esc(fmt(c.value, c.format, cur))}</td><td>${esc(c.threshold)}</td><td class="src">${esc(c.source)}</td></tr>`);
    }
    parts.push('</tbody></table></div>');
  }
  parts.push('</section>');

  // Valuasi
  parts.push('<section class="card"><h2>Valuasi</h2><div class="tablewrap"><table><tbody>');
  for (const [k, x] of Object.entries(v)) {
    const [label, f] = VALUATION_LABELS[k] || [k, ''];
    parts.push(`<tr><td>${esc(label)}${x.note ? `<div class="hint">${esc(x.note)}</div>` : ''}</td><td class="num">${esc(fmt(x.value, f, cur))}</td><td class="src">${esc(x.source || '')}</td></tr>`);
  }
  parts.push('</tbody></table></div></section>');

  // Risiko
  parts.push(`<section class="card"><h2>Skor risiko berbasis aturan</h2><p class="hint">${esc(r.risk.note)}</p><div class="tablewrap"><table><thead><tr><th>Komponen</th><th>Poin</th><th>Rincian</th><th>Sumber</th></tr></thead><tbody>`);
  for (const c of r.risk.components) parts.push(`<tr><td>${esc(c.label)}</td><td class="num">${c.points == null ? '—' : `${c.points}/${c.max}`}</td><td>${esc(c.detail)}</td><td class="src">${esc(c.source)}</td></tr>`);
  parts.push('</tbody></table></div></section>');

  // Metrik
  parts.push('<section class="card"><h2>Semua metrik</h2><div class="tablewrap"><table><tbody>');
  for (const x of r.metrics) parts.push(`<tr><td>${esc(x.label)}${x.note ? `<div class="hint">${esc(x.note)}</div>` : ''}</td><td class="num">${esc(fmt(x.value, x.format, cur))}</td><td class="src">${esc(x.source || '')}</td></tr>`);
  parts.push('</tbody></table></div></section>');

  // Per periode
  parts.push('<section class="card"><h2>Per periode</h2><div class="tablewrap"><table><thead><tr><th>Periode</th><th>Basis</th><th>Pendapatan</th><th>Laba induk</th><th>EPS</th><th>CR</th><th>QR</th><th>BVPS</th><th>Utang/ekuitas</th></tr></thead><tbody>');
  for (const p of r.periods) {
    parts.push(`<tr><td>${esc(p.label)}</td><td>${esc(p.basis)}</td><td class="num">${fmt(p.revenue, 'money', cur)}</td><td class="num">${fmt(p.netParent, 'money', cur)}</td><td class="num">${fmt(p.eps, 'perShare', cur)}</td><td class="num">${fmt(p.currentRatio, 'x')}</td><td class="num">${fmt(p.quickRatio, 'x')}</td><td class="num">${fmt(p.bvps, 'perShare', cur)}</td><td class="num">${fmt(p.debtToEquity, 'x')}</td></tr>`);
  }
  parts.push('</tbody></table></div>');
  if (r.series.length) {
    parts.push(`<h3>Deret tahunan</h3><div class="tablewrap"><table><thead><tr><th>Tahun</th><th>EPS</th><th>DPS</th><th>Asal</th></tr></thead><tbody>${r.series
      .map((s) => `<tr><td>${s.year}</td><td class="num">${fmt(s.eps)}</td><td class="num">${fmt(s.dividendsPerShare)}</td><td>${esc(s.origin)}</td></tr>`)
      .join('')}</tbody></table></div>`);
  }
  parts.push('</section>');

  $('result').innerHTML = parts.join('');
  $('result').hidden = false;
  $('saveHistory').addEventListener('click', (e) => {
    const list = addToHistory(store.get('graham.history', []), { ...summarizeForHistory(r), report: r });
    store.set('graham.history', list);
    renderHistory();
    flash(e.target, 'tersimpan');
  });
  $('downloadReport').addEventListener('click', () => download(`analisis_${r.company.ticker || 'saham'}_${r.asOf}.json`, r));
  $('copyForAI').addEventListener('click', async (e) => {
    let prompt = '';
    try {
      const md = await (await fetch('docs/PROMPT_ANALISA.md')).text();
      prompt = (md.match(/```text\n([\s\S]*?)```/) || [, ''])[1];
    } catch {
      /* tanpa prompt */
    }
    await navigator.clipboard.writeText(`${prompt}\n${renderText(r)}`);
    flash(e.target, 'tersalin');
  });
  $('result').scrollIntoView({ behavior: 'smooth' });
}

function download(name, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ---------- Riwayat ----------
function renderHistory() {
  const list = store.get('graham.history', []);
  if (!list.length) {
    $('history').innerHTML = '<p class="hint">Belum ada riwayat.</p>';
    return;
  }
  $('history').innerHTML = `<div class="tablewrap"><table><thead><tr><th>Dianalisis</th><th>Kode</th><th>Per</th><th>Harga</th><th>EPS</th><th>P/E</th><th>P/B</th><th>Nilai V</th><th>Defensive</th><th>Enterprising</th><th>Risiko</th><th></th></tr></thead><tbody>${list
    .map(
      (h, i) =>
        `<tr><td>${esc(h.generatedAt.slice(0, 16).replace('T', ' '))}</td><td>${esc(h.ticker || '')}</td><td>${esc(h.asOf)} (${esc(h.basis)})</td><td class="num">${fmt(h.price, 'perShare')}</td><td class="num">${fmt(h.eps)}</td><td class="num">${fmt(h.pe, 'x')}</td><td class="num">${fmt(h.pb, 'x')}</td><td class="num">${fmt(h.growthValue)}</td><td>${esc(h.defensivePass)}</td><td>${esc(h.enterprisingPass)}</td><td>${h.riskScore ?? '—'} ${esc(h.riskLevel)}</td><td><button type="button" class="ghost" data-open="${i}">buka</button></td></tr>`,
    )
    .join('')}</tbody></table></div>`;
}
$('history').addEventListener('click', (e) => {
  const i = e.target.dataset.open;
  if (i == null) return;
  const h = store.get('graham.history', [])[Number(i)];
  if (h?.report) {
    state.report = h.report;
    renderReport(h.report);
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
    showErrors([`Gagal impor riwayat: ${err.message}`]);
  }
  e.target.value = '';
});
$('clearHistory').addEventListener('click', () => {
  if (confirm('Hapus semua riwayat di browser ini?')) {
    store.set('graham.history', []);
    renderHistory();
  }
});

renderHistory();
updateFormula();
