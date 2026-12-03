// Grafik SVG kecil tanpa library. Satu seri per grafik (satu sumbu), tooltip saat diarahkan.
// Warna lewat CSS custom properties (--series-1, --grid, --text-*), jadi mode gelap ikut otomatis.

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};

function niceTicks(min, max, count = 4) {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v / step) * step);
  return { lo, hi, ticks };
}

function tooltip(host) {
  let tip = host.querySelector('.viz-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'viz-tip';
    tip.hidden = true;
    host.appendChild(tip);
  }
  return {
    show(html, x, y) {
      tip.innerHTML = html;
      tip.hidden = false;
      const w = host.clientWidth;
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.min(Math.max(x - tw / 2, 0), w - tw)}px`;
      tip.style.top = `${Math.max(y - tip.offsetHeight - 10, 0)}px`;
    },
    hide() {
      tip.hidden = true;
    },
  };
}

/**
 * Grafik garis dengan crosshair.
 * @param {HTMLElement} host
 * @param {{x: string, y: number}[]} points
 * @param {{format: (v:number)=>string, height?: number, label?: string}} opts
 */
export function lineChart(host, points, opts) {
  host.innerHTML = '';
  host.classList.add('viz');
  if (points.length < 2) {
    host.innerHTML = '<p class="hint">Belum ada data.</p>';
    return;
  }
  const W = Math.max(host.clientWidth || 600, 280);
  const H = opts.height || 220;
  const m = { l: 56, r: 12, t: 12, b: 26 };
  const ys = points.map((p) => p.y);
  const { lo, hi, ticks } = niceTicks(Math.min(...ys), Math.max(...ys));
  const sx = (i) => m.l + (i / (points.length - 1)) * (W - m.l - m.r);
  const sy = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img', 'aria-label': opts.label || 'grafik garis' }, host);
  for (const t of ticks) {
    el('line', { x1: m.l, x2: W - m.r, y1: sy(t), y2: sy(t), class: 'viz-grid' }, svg);
    el('text', { x: m.l - 6, y: sy(t) + 4, 'text-anchor': 'end', class: 'viz-axis' }, svg).textContent = (opts.short || opts.format)(t);
  }
  const labelEvery = Math.ceil(points.length / 5);
  points.forEach((p, i) => {
    if (i % labelEvery === 0) el('text', { x: sx(i), y: H - 8, 'text-anchor': 'middle', class: 'viz-axis' }, svg).textContent = p.x;
  });
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  el('path', { d: `${d}L${sx(points.length - 1)},${sy(lo)}L${sx(0)},${sy(lo)}Z`, class: 'viz-area' }, svg);
  el('path', { d, class: 'viz-line' }, svg);
  const last = points.length - 1;
  el('circle', { cx: sx(last), cy: sy(points[last].y), r: 4, class: 'viz-dot' }, svg);
  const cross = el('line', { y1: m.t, y2: H - m.b, class: 'viz-cross', visibility: 'hidden' }, svg);
  const dot = el('circle', { r: 5, class: 'viz-dot', visibility: 'hidden' }, svg);
  const tip = tooltip(host);
  const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - m.l) / (W - m.l - m.r)) * (points.length - 1));
    const k = Math.min(Math.max(i, 0), last);
    const p = points[k];
    cross.setAttribute('x1', sx(k));
    cross.setAttribute('x2', sx(k));
    cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', sx(k));
    dot.setAttribute('cy', sy(p.y));
    dot.setAttribute('visibility', 'visible');
    tip.show(`<b>${opts.format(p.y)}</b><br>${p.x}`, (sx(k) / W) * r.width, (sy(p.y) / H) * r.height);
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerleave', () => {
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    tip.hide();
  });
}

/**
 * Grafik kolom vertikal (satu seri). Kolom dengan `muted: true` digambar lebih pucat (mis. TTM / disetahunkan).
 * @param {{x: string, y: number, muted?: boolean, note?: string}[]} items
 */
export function columnChart(host, items, opts) {
  host.innerHTML = '';
  host.classList.add('viz');
  if (!items.length) {
    host.innerHTML = '<p class="hint">Belum ada data.</p>';
    return;
  }
  const W = Math.max(host.clientWidth || 600, 280);
  const H = opts.height || 200;
  const m = { l: 56, r: 8, t: 18, b: 26 };
  const ys = items.map((i) => i.y);
  const { lo, hi, ticks } = niceTicks(Math.min(0, ...ys), Math.max(0, ...ys));
  const band = (W - m.l - m.r) / items.length;
  const bw = Math.min(24, band * 0.6);
  const sy = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img', 'aria-label': opts.label || 'grafik kolom' }, host);
  for (const t of ticks) {
    el('line', { x1: m.l, x2: W - m.r, y1: sy(t), y2: sy(t), class: t === 0 ? 'viz-base' : 'viz-grid' }, svg);
    el('text', { x: m.l - 6, y: sy(t) + 4, 'text-anchor': 'end', class: 'viz-axis' }, svg).textContent = (opts.short || opts.format)(t);
  }
  const tip = tooltip(host);
  items.forEach((it, i) => {
    const cx = m.l + band * i + band / 2;
    const y0 = sy(0);
    const y1 = sy(it.y);
    const top = Math.min(y0, y1);
    const h = Math.max(Math.abs(y1 - y0), 1);
    const r = Math.min(4, h, bw / 2);
    // Ujung data membulat 4px, sisi dasar lurus.
    const up = it.y >= 0;
    const x0 = cx - bw / 2;
    const x1 = cx + bw / 2;
    const d = up
      ? `M${x0},${y0}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x1 - r}Q${x1},${top} ${x1},${top + r}V${y0}Z`
      : `M${x0},${y0}V${top + h - r}Q${x0},${top + h} ${x0 + r},${top + h}H${x1 - r}Q${x1},${top + h} ${x1},${top + h - r}V${y0}Z`;
    el('path', { d, class: it.y < 0 ? 'viz-bar neg' : it.muted ? 'viz-bar muted' : 'viz-bar' }, svg);
    if (items.length <= 8 || i === items.length - 1) {
      el('text', { x: cx, y: up ? top - 5 : top + h + 12, 'text-anchor': 'middle', class: 'viz-value' }, svg).textContent = opts.short ? opts.short(it.y) : opts.format(it.y);
    }
    el('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'viz-axis' }, svg).textContent = it.x;
    const hit = el('rect', { x: cx - band / 2, y: m.t, width: band, height: H - m.t - m.b, fill: 'transparent' }, svg);
    hit.addEventListener('pointerenter', () => {
      const rr = svg.getBoundingClientRect();
      tip.show(`<b>${opts.format(it.y)}</b><br>${it.x}${it.note ? `<br>${it.note}` : ''}`, (cx / W) * rr.width, (top / H) * rr.height);
    });
    hit.addEventListener('pointerleave', () => tip.hide());
  });
}

/**
 * Perbandingan harga dengan patokan nilai: batang horizontal per patokan + garis vertikal harga.
 * @param {{label: string, value: number, note?: string}[]} refs
 * @param {number|null} price
 */
export function valuationChart(host, refs, price, opts) {
  host.innerHTML = '';
  host.classList.add('viz');
  const rows = refs.filter((r) => typeof r.value === 'number' && r.value > 0);
  if (!rows.length) {
    host.innerHTML = '<p class="hint">Patokan nilai belum bisa dihitung (EPS atau nilai buku tidak positif).</p>';
    return;
  }
  const W = Math.max(host.clientWidth || 600, 280);
  const labelW = Math.min(190, W * 0.38);
  const rowH = 34;
  const m = { t: 22, b: 8, r: 70 };
  const H = m.t + rows.length * rowH + m.b;
  const max = Math.max(...rows.map((r) => r.value), price || 0) * 1.05;
  const sx = (v) => labelW + (v / max) * (W - labelW - m.r);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img', 'aria-label': 'Harga dibanding patokan nilai Graham' }, host);
  const tip = tooltip(host);
  rows.forEach((r, i) => {
    const y = m.t + i * rowH + rowH / 2;
    el('text', { x: labelW - 8, y: y + 4, 'text-anchor': 'end', class: 'viz-label' }, svg).textContent = r.label;
    const w = Math.max(sx(r.value) - labelW, 2);
    const cls = price == null ? 'viz-bar' : r.value >= price ? 'viz-bar' : 'viz-bar muted';
    el('path', { d: `M${labelW},${y - 9}H${labelW + w - 4}Q${labelW + w},${y - 9} ${labelW + w},${y - 5}V${y + 5}Q${labelW + w},${y + 9} ${labelW + w - 4},${y + 9}H${labelW}Z`, class: cls }, svg);
    el('text', { x: labelW + w + 6, y: y + 4, class: 'viz-value', 'text-anchor': 'start' }, svg).textContent = opts.short(r.value);
    const hit = el('rect', { x: 0, y: y - rowH / 2, width: W, height: rowH, fill: 'transparent' }, svg);
    hit.addEventListener('pointerenter', () => {
      const rr = svg.getBoundingClientRect();
      const diff = price ? ` · harga ${price <= r.value ? `${((1 - price / r.value) * 100).toFixed(0)}% di bawah` : `${((price / r.value - 1) * 100).toFixed(0)}% di atas`}` : '';
      tip.show(`<b>${opts.format(r.value)}</b>${diff}${r.note ? `<br>${r.note}` : ''}`, (sx(r.value) / W) * rr.width, ((y - 10) / H) * rr.height);
    });
    hit.addEventListener('pointerleave', () => tip.hide());
  });
  if (typeof price === 'number') {
    const x = sx(price);
    el('line', { x1: x, x2: x, y1: m.t - 6, y2: H - m.b, class: 'viz-price' }, svg);
    el('text', { x, y: 12, 'text-anchor': x > W - 90 ? 'end' : 'middle', class: 'viz-price-label' }, svg).textContent = `Harga ${opts.short(price)}`;
  }
}

/** Sparkline kecil tanpa sumbu. */
export function sparkline(host, values) {
  host.innerHTML = '';
  if (values.length < 2) return;
  const W = 120;
  const H = 32;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const sx = (i) => (i / (values.length - 1)) * (W - 4) + 2;
  const sy = (v) => H - 3 - ((v - lo) / (hi - lo || 1)) * (H - 6);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' }, host);
  el('path', { d: values.map((v, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(''), class: 'viz-line' }, svg);
  el('circle', { cx: sx(values.length - 1), cy: sy(values[values.length - 1]), r: 2.5, class: 'viz-dot' }, svg);
}
