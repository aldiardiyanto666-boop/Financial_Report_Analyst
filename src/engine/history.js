// Riwayat hasil analisis: ringkasan ringkas per analisis supaya bisa dibandingkan dari waktu ke waktu.
// Disimpan di browser (localStorage) dan bisa diekspor ke file JSON, atau lewat CLI `--save history/`.

const metric = (r, id) => r.metrics.find((m) => m.id === id)?.value ?? null;
const countStatus = (items, st) => items.filter((c) => c.status === st).length;

export function summarizeForHistory(report) {
  const c = report.checks;
  const all = [...c.graham1937, ...c.defensive, ...c.enterprising, ...c.bondSafetyII];
  return {
    id: `${report.company.ticker || 'NA'}-${report.asOf}-${report.generatedAt}`,
    generatedAt: report.generatedAt,
    ticker: report.company.ticker || null,
    name: report.company.name || null,
    asOf: report.asOf,
    basis: report.basis.method,
    price: report.price.value,
    priceDate: report.price.date,
    eps: metric(report, 'eps'),
    bvps: metric(report, 'bvps'),
    ncavps: metric(report, 'ncavps'),
    pe: metric(report, 'pe'),
    pb: metric(report, 'pb'),
    currentRatio: metric(report, 'currentRatio'),
    growthValue: report.valuation.growthValue.value,
    grahamNumber: report.valuation.grahamNumber.value,
    riskScore: report.risk.score,
    riskLevel: report.risk.level,
    defensivePass: `${countStatus(c.defensive, 'lulus')}/${c.defensive.length}`,
    enterprisingPass: `${countStatus(c.enterprising, 'lulus')}/${c.enterprising.length}`,
    checksPass: countStatus(all, 'lulus'),
    checksFail: countStatus(all, 'gagal'),
    checksNA: countStatus(all, 'data kurang'),
    newsNotes: report.newsNotes.length,
  };
}

/** Tambah ringkasan ke daftar riwayat (tanpa duplikat id), urut terbaru dulu. */
export function addToHistory(list, summary) {
  return [summary, ...(list || []).filter((x) => x.id !== summary.id)].sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt)));
}
