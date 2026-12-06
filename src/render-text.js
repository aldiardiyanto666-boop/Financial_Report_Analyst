// Laporan teks polos untuk CLI dan untuk ditempel ke AI.
import { fmt, VALUATION_LABELS, CHECK_GROUPS, METHOD_LABELS } from './format.js';

export function renderText(r) {
  const cur = r.company.currency || 'IDR';
  const L = [];
  L.push(`ANALISIS GRAHAM: ${r.company.name || '-'} (${r.company.ticker || '-'}), sektor ${r.company.sector}`);
  L.push(`Neraca per ${r.asOf} (${r.latestPeriod}). Basis laba: ${METHOD_LABELS[r.basis.method]} [${r.basis.components.join('; ')}]`);
  L.push(`Harga: ${fmt(r.price.value, 'perShare', cur)}${r.price.date ? ` per ${r.price.date}` : ''}${r.price.source ? ` (${r.price.source})` : ''}`);
  if (r.conclusion) {
    const c = r.conclusion;
    L.push('', 'KESIMPULAN', c.headline);
    if (c.action) {
      L.push(`AKSI: ${c.action.label.toUpperCase()} (keyakinan data ${c.action.confidence.level}). ${c.action.reason}`);
      for (const x of c.action.conditions) L.push(`  [${x.pass === true ? 'v' : x.pass === false ? 'x' : '?'}] ${x.label}: ${x.detail}`);
    }
    Object.values(c.paragraphs).forEach((p) => L.push(`- ${p}`));
    if (c.missing.length) L.push(`- Data yang sebaiknya dilengkapi: ${c.missing.join('; ')}.`);
    L.push(c.disclaimer);
  }
  if (r.warnings.length) {
    L.push('', 'PERINGATAN');
    r.warnings.forEach((w) => L.push(`! ${w}`));
  }
  L.push('', 'METRIK');
  r.metrics.forEach((m) => L.push(`- ${m.label}: ${fmt(m.value, m.format, cur)}${m.note ? ` (${m.note})` : ''}${m.source ? ` [${m.source}]` : ''}`));
  L.push('', 'VALUASI');
  for (const [k, v] of Object.entries(r.valuation)) {
    const [label, f] = VALUATION_LABELS[k] || [k, ''];
    L.push(`- ${label}: ${fmt(v.value, f, cur)}${v.note ? ` (${v.note})` : ''}${v.source ? ` [${v.source}]` : ''}`);
  }
  for (const [g, items] of Object.entries(r.checks)) {
    L.push('', CHECK_GROUPS[g].toUpperCase());
    items.forEach((c) => {
      const val = fmt(c.value, c.format, cur);
      L.push(`[${c.status.toUpperCase()}] ${c.label}: ${val}; syarat ${c.threshold}${c.note ? `; ${c.note}` : ''} [${c.source}]`);
    });
  }
  L.push('', `SKOR RISIKO (aturan, bukan prediksi): ${r.risk.score ?? '—'} / 100, ${r.risk.level} (${r.risk.coverage})`);
  r.risk.components.forEach((c) => L.push(`- ${c.label}: ${c.points == null ? 'data kurang' : `${c.points}/${c.max} poin`}; ${c.detail} [${c.source}]`));
  L.push('', 'PER PERIODE');
  r.periods.forEach((p) =>
    L.push(
      `- ${p.label} (${p.months} bln, basis ${p.basis}): pendapatan ${fmt(p.revenue, 'money', cur)}, laba induk ${fmt(p.netParent, 'money', cur)}, EPS ${fmt(p.eps, 'perShare', cur)}, CR ${fmt(p.currentRatio, 'x')}, QR ${fmt(p.quickRatio, 'x')}, BVPS ${fmt(p.bvps, 'perShare', cur)}, utang/ekuitas ${fmt(p.debtToEquity, 'x')}`,
    ),
  );
  if (r.series.length) {
    L.push('', 'DERET TAHUNAN (EPS / DPS)');
    r.series.forEach((s) => L.push(`- ${s.year}: EPS ${fmt(s.eps)}, DPS ${fmt(s.dividendsPerShare)} (${s.origin})`));
  }
  return L.join('\n');
}
