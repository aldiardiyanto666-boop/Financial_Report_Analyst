// Format angka untuk tampilan (bahasa Indonesia).
const num = (x) => typeof x === 'number' && Number.isFinite(x);

export function fmt(value, format, currency = 'IDR') {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'ya' : 'tidak';
  if (!num(value)) return String(value);
  const id = (v, d) => v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
  switch (format) {
    case 'pct':
      return `${id(value * 100, 2)}%`;
    case 'x':
      return `${id(value, 2)}x`;
    case 'days':
      return `${id(value, 0)} hari`;
    case 'perShare':
      return `${currency === 'IDR' ? 'Rp' : currency} ${id(value, 2)}`;
    case 'money': {
      const abs = Math.abs(value);
      const pre = currency === 'IDR' ? 'Rp' : currency;
      if (abs >= 1e12) return `${pre} ${id(value / 1e12, 2)} T`;
      if (abs >= 1e9) return `${pre} ${id(value / 1e9, 2)} M`;
      if (abs >= 1e6) return `${pre} ${id(value / 1e6, 2)} jt`;
      return `${pre} ${id(value, 0)}`;
    }
    default:
      return id(value, 2);
  }
}

export const VALUATION_LABELS = {
  noGrowthValue: ['Nilai tanpa pertumbuhan (EPS x 8,5)', 'perShare'],
  growthValue: ['Nilai V = EPS x (8,5 + 2g)', 'perShare'],
  growthValueRevised: ['Nilai revisi 1974 (x 4,4 / Y)', 'perShare'],
  grahamNumber: ['Harga maksimum P/E x P/B <= 22,5', 'perShare'],
  netNetBuyLimit: ['Harga beli maksimum net-net (2/3 NCAV)', 'perShare'],
  tangibleBook120: ['120% nilai buku berwujud per saham', 'perShare'],
  earningsYieldSpread: ['Earnings yield - imbal hasil obligasi', 'pct'],
  maxPEFromBondYield: ['P/E maksimum dari imbal hasil obligasi', 'x'],
  discountToValue: ['Diskon harga terhadap nilai', 'pct'],
  bargain: ['Bargain (nilai >= 150% harga)', 'bool'],
};

export const CHECK_GROUPS = {
  graham1937: 'Standar Graham & Meredith 1937',
  defensive: 'Kriteria defensive investor (II Bab 14)',
  enterprising: 'Kriteria enterprising investor (II Bab 15)',
  bondSafetyII: 'Keamanan utang (II Bab 11)',
};

export const METHOD_LABELS = {
  FY: 'setahun penuh',
  TTM: 'TTM (FY lalu + YTD sekarang - YTD tahun lalu)',
  TTM_CHAIN: 'TTM dari gabungan periode berurutan',
  ANNUALIZED: 'DISETAHUNKAN (x 12 / bulan), hati-hati bias musiman',
};
