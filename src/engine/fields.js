// Daftar field input. Satu sumber kebenaran untuk validasi, normalisasi, dan dokumentasi.
// kind: "flow"  = angka arus satu periode (laba rugi, arus kas) -> bisa disetahunkan / TTM
//       "stock" = angka posisi pada tanggal neraca -> tidak pernah disetahunkan
//       "perShare" = angka per saham (tidak dikali `unit`)
//       "count" = jumlah lembar (tidak dikali `unit`)

export const INCOME_FIELDS = {
  revenue: { kind: 'flow', label: 'Pendapatan / penjualan neto' },
  costOfRevenue: { kind: 'flow', label: 'Beban pokok pendapatan (positif)' },
  operatingExpenses: { kind: 'flow', label: 'Beban usaha: penjualan + umum & administrasi (positif)' },
  depreciationAmortization: { kind: 'flow', label: 'Penyusutan dan amortisasi (positif)' },
  operatingIncome: { kind: 'flow', label: 'Laba usaha (laba operasi)' },
  interestExpense: { kind: 'flow', label: 'Beban keuangan / beban bunga (positif) = beban tetap' },
  interestIncome: { kind: 'flow', label: 'Pendapatan keuangan / bunga' },
  nonRecurringItems: { kind: 'flow', label: 'Pos tidak berulang setelah pajak (positif = keuntungan, negatif = kerugian)' },
  pretaxIncome: { kind: 'flow', label: 'Laba sebelum pajak penghasilan' },
  incomeTax: { kind: 'flow', label: 'Beban pajak penghasilan (positif = beban)' },
  netIncome: { kind: 'flow', label: 'Laba tahun/periode berjalan (konsolidasi)' },
  netIncomeParent: { kind: 'flow', label: 'Laba yang dapat diatribusikan ke pemilik entitas induk' },
  preferredDividends: { kind: 'flow', label: 'Dividen saham preferen' },
  eps: { kind: 'perShare', label: 'Laba per saham dasar sesuai laporan (untuk pengecekan)' },
  creditLossExpense: { kind: 'flow', label: 'Bank/pembiayaan: beban kerugian penurunan nilai kredit (positif = beban)' },
  insurancePremiums: { kind: 'flow', label: 'Asuransi: pendapatan premi' },
  insuranceClaims: { kind: 'flow', label: 'Asuransi: beban klaim (positif)' },
};

export const BALANCE_FIELDS = {
  cash: { kind: 'stock', label: 'Kas dan setara kas' },
  shortTermInvestments: { kind: 'stock', label: 'Investasi jangka pendek / surat berharga lancar' },
  receivables: { kind: 'stock', label: 'Piutang usaha + piutang lain-lain (neto, lancar)' },
  inventory: { kind: 'stock', label: 'Persediaan' },
  totalCurrentAssets: { kind: 'stock', label: 'Jumlah aset lancar' },
  grossFixedAssets: { kind: 'stock', label: 'Aset tetap bruto (harga perolehan)' },
  accumulatedDepreciation: { kind: 'stock', label: 'Akumulasi penyusutan (positif)' },
  netFixedAssets: { kind: 'stock', label: 'Aset tetap neto' },
  intangibleAssets: { kind: 'stock', label: 'Goodwill + aset takberwujud' },
  deferredCharges: { kind: 'stock', label: 'Biaya/beban ditangguhkan' },
  totalAssets: { kind: 'stock', label: 'Jumlah aset' },
  shortTermDebt: { kind: 'stock', label: 'Pinjaman bank / utang jangka pendek berbunga' },
  currentPortionLongTermDebt: { kind: 'stock', label: 'Utang jangka panjang yang jatuh tempo dalam 1 tahun' },
  totalCurrentLiabilities: { kind: 'stock', label: 'Jumlah liabilitas jangka pendek' },
  longTermDebt: { kind: 'stock', label: 'Utang berbunga jangka panjang (bank, obligasi, sukuk), porsi tidak lancar' },
  leaseLiabilities: { kind: 'stock', label: 'Liabilitas sewa (total lancar + tidak lancar)' },
  totalLiabilities: { kind: 'stock', label: 'Jumlah liabilitas' },
  preferredStockCarrying: { kind: 'stock', label: 'Saham preferen, nilai tercatat di ekuitas' },
  preferredLiquidationValue: { kind: 'stock', label: 'Saham preferen, nilai likuidasi (default = nilai tercatat)' },
  preferredDividendArrears: { kind: 'stock', label: 'Tunggakan dividen preferen' },
  minorityInterest: { kind: 'stock', label: 'Kepentingan nonpengendali' },
  retainedEarnings: { kind: 'stock', label: 'Saldo laba (ditentukan + belum ditentukan penggunaannya)' },
  equityParent: { kind: 'stock', label: 'Ekuitas yang dapat diatribusikan ke pemilik entitas induk' },
  totalEquity: { kind: 'stock', label: 'Jumlah ekuitas' },
  grossLoans: { kind: 'stock', label: 'Bank/pembiayaan: kredit dan pembiayaan yang diberikan (bruto)' },
  loanLossAllowance: { kind: 'stock', label: 'Bank/pembiayaan: cadangan kerugian penurunan nilai kredit (positif)' },
  customerDeposits: { kind: 'stock', label: 'Bank: dana pihak ketiga (giro + tabungan + deposito, termasuk syariah)' },
  realEstateAssets: { kind: 'stock', label: 'Properti: aset real estat / persediaan properti + tanah untuk dikembangkan' },
};

export const CASHFLOW_FIELDS = {
  operatingCashFlow: { kind: 'flow', label: 'Arus kas neto dari aktivitas operasi' },
  capitalExpenditure: { kind: 'flow', label: 'Belanja modal / perolehan aset tetap (positif)' },
  depreciationAmortization: { kind: 'flow', label: 'Penyusutan dan amortisasi (jika tidak ada di laba rugi)' },
  dividendsPaid: { kind: 'flow', label: 'Dividen tunai dibayar ke pemegang saham biasa (positif)' },
};

export const PERIOD_FIELDS = {
  sharesOutstanding: { kind: 'count', label: 'Jumlah saham beredar (lembar, tanpa saham treasuri)' },
  dividendsPerShare: { kind: 'perShare', label: 'Dividen per saham untuk periode ini' },
};

export const HISTORY_FIELDS = {
  year: { kind: 'key', label: 'Tahun buku' },
  eps: { kind: 'perShare', label: 'Laba per saham' },
  dividendsPerShare: { kind: 'perShare', label: 'Dividen per saham' },
  revenue: { kind: 'flow', label: 'Pendapatan' },
  netIncomeParent: { kind: 'flow', label: 'Laba diatribusikan ke induk' },
  pretaxIncome: { kind: 'flow', label: 'Laba sebelum pajak' },
  interestExpense: { kind: 'flow', label: 'Beban bunga' },
};

export const SECTORS = ['industrial', 'utility', 'railroad', 'retail', 'financial', 'other'];

export const PERIOD_TYPES = {
  FY: 12,
  '9M': 9,
  H1: 6,
  H2: 6,
  Q1: 3,
  Q2: 3,
  Q3: 3,
  Q4: 3,
  M: 1,
  CUSTOM: null,
};
