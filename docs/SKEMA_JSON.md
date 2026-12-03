# Skema JSON input

Mesin perhitungan menerima satu atau beberapa file JSON. Paling praktis: **satu file per PDF laporan** (mis. `BBCA_FY2024.json`, `BBCA_9M2025.json`). Mesin menggabungkannya, mengurutkan periode, lalu memilih basis laba setahun (FY, TTM, atau disetahunkan).

Skema formal (JSON Schema): [`schema/financial-report.schema.json`](../schema/financial-report.schema.json). Contoh lengkap: [`examples/contoh-tbk-fiktif.json`](../examples/contoh-tbk-fiktif.json) dan [`examples/bethlehem-steel-1928.json`](../examples/bethlehem-steel-1928.json).

## Aturan penting

1. **Angka ditulis sebagai angka JSON**, tanpa pemisah ribuan dan tanpa "Rp": `1234567.5`, bukan `"1.234.567,5"`. Negatif pakai tanda minus, bukan kurung. (Mesin masih bisa membaca teks berformat Indonesia, tapi memberi peringatan.)
2. **`unit`** = pengali untuk semua angka rupiah di file itu. Laporan "dalam jutaan Rupiah" → `"unit": 1000000`. Angka per saham (`eps`, `dividendsPerShare`), jumlah lembar saham (`sharesOutstanding`), dan harga **tidak** dikalikan.
3. **Beban ditulis positif** (`costOfRevenue`, `operatingExpenses`, `interestExpense`, `incomeTax`, `capitalExpenditure`, `dividendsPaid`). Laba/rugi ditulis sesuai tanda (rugi = negatif).
4. **Field yang tidak ada di laporan: hilangkan atau `null`.** Jangan menebak. Tulis `0` hanya bila laporan memang menunjukkan nol/tidak ada (mis. perusahaan tanpa utang bank: `"shortTermDebt": 0`). Field tak dikenal diabaikan dengan peringatan.
5. **`months` = jumlah bulan yang dicakup laba rugi dan arus kas**, bukan jenis laporannya. Laporan kuartal II emiten IDX biasanya kumulatif 6 bulan → `type: "H1"`, `months: 6`. Laporan kuartal III biasanya kumulatif 9 bulan → `type: "9M"`, `months: 9`. Pakai `Q1`-`Q4` (3 bulan) hanya untuk angka satu kuartal saja.
6. **Neraca** diisi dengan posisi pada `endDate` periode itu. Kolom pembanding (tahun lalu) di PDF yang sama boleh dijadikan periode tersendiri, sangat dianjurkan untuk laporan interim karena memungkinkan TTM.

## Struktur

```json
{
  "schemaVersion": "1.0",
  "unit": 1000000,
  "company": {
    "name": "PT Contoh Tbk",
    "ticker": "ZZZZ",
    "exchange": "IDX",
    "sector": "industrial",
    "currency": "IDR",
    "fiscalYearEndMonth": 12,
    "consecutiveDividendYears": 12
  },
  "periods": [
    {
      "label": "9M2025",
      "type": "9M",
      "months": 9,
      "endDate": "2025-09-30",
      "audited": false,
      "sharesOutstanding": 2000000000,
      "dividendsPerShare": 120,
      "incomeStatement": { "revenue": 4000000, "netIncomeParent": 488000 },
      "balanceSheet": { "totalCurrentAssets": 2450000, "totalCurrentLiabilities": 850000 },
      "cashFlow": { "operatingCashFlow": 560000 }
    }
  ],
  "historicalSummary": [ { "year": 2023, "eps": 260, "dividendsPerShare": 100 } ],
  "market": { "price": 3000, "priceDate": "2025-11-28", "source": "input manual" },
  "assumptions": { "growthRatePct": 5, "bondYieldPct": 6.5 }
}
```

### company

| Field | Isi |
|---|---|
| `name`, `ticker`, `exchange` | Nama, kode saham (mis. `BBCA`), bursa (`IDX`) |
| `sector` | `industrial` (manufaktur, pertambangan, konsumer, dll.), `utility` (listrik, gas, air, telekomunikasi jaringan), `railroad` (transportasi/infrastruktur jalan tol), `retail`, `financial` (bank, asuransi, multifinance), `other`. Menentukan ambang coverage dan apakah rasio lancar berlaku. |
| `subsector` | Opsional: `bank`, `insurance`, `multifinance`, `securities`, `property`. Memakai ukuran khusus sektor (LDR, biaya kredit, rasio klaim, utang/ekuitas properti, dll.). Bila kosong, ditebak dari isi neraca. |
| `currency` | Default `IDR` |
| `fiscalYearEndMonth` | Bulan akhir tahun buku, default 12 |
| `consecutiveDividendYears` | Opsional. Jumlah tahun dividen berturut-turut (untuk kriteria 20 tahun), bila diketahui dari laporan tahunan |

### periods[]

| Field | Isi |
|---|---|
| `label` | Nama bebas, mis. `FY2024`, `9M2025` |
| `type` | `FY`, `9M`, `H1`, `H2`, `Q1`-`Q4`, `M` (bulanan), `CUSTOM` |
| `months` | 1-12. Otomatis dari `type`; wajib untuk `CUSTOM` |
| `endDate` | Tanggal neraca / akhir periode, `YYYY-MM-DD` |
| `audited` | `true` bila diaudit |
| `sharesOutstanding` | Lembar saham beredar pada `endDate`, tanpa saham treasuri |
| `dividendsPerShare` | Dividen tunai per saham yang **dibayar selama periode ini** (dasar kas, supaya bisa dijumlah/dikurang untuk TTM) |

### incomeStatement

| Field | Isi | Jenis |
|---|---|---|
| `revenue` | Pendapatan / penjualan neto | arus (dikali unit) |
| `costOfRevenue` | Beban pokok pendapatan (positif) | arus (dikali unit) |
| `operatingExpenses` | Beban usaha: penjualan + umum & administrasi (positif) | arus (dikali unit) |
| `depreciationAmortization` | Penyusutan dan amortisasi (positif) | arus (dikali unit) |
| `operatingIncome` | Laba usaha (laba operasi) | arus (dikali unit) |
| `interestExpense` | Beban keuangan / beban bunga (positif) = beban tetap | arus (dikali unit) |
| `interestIncome` | Pendapatan keuangan / bunga | arus (dikali unit) |
| `nonRecurringItems` | Pos tidak berulang setelah pajak (positif = keuntungan, negatif = kerugian) | arus (dikali unit) |
| `pretaxIncome` | Laba sebelum pajak penghasilan | arus (dikali unit) |
| `incomeTax` | Beban pajak penghasilan (positif = beban) | arus (dikali unit) |
| `netIncome` | Laba tahun/periode berjalan (konsolidasi) | arus (dikali unit) |
| `netIncomeParent` | Laba yang dapat diatribusikan ke pemilik entitas induk | arus (dikali unit) |
| `preferredDividends` | Dividen saham preferen | arus (dikali unit) |
| `eps` | Laba per saham dasar sesuai laporan (untuk pengecekan) | per saham |
| `creditLossExpense` | Bank/pembiayaan: beban kerugian penurunan nilai kredit (positif = beban) | arus (dikali unit) |
| `insurancePremiums` | Asuransi: pendapatan premi | arus (dikali unit) |
| `insuranceClaims` | Asuransi: beban klaim (positif) | arus (dikali unit) |

### balanceSheet

| Field | Isi | Jenis |
|---|---|---|
| `cash` | Kas dan setara kas | posisi (dikali unit) |
| `shortTermInvestments` | Investasi jangka pendek / surat berharga lancar | posisi (dikali unit) |
| `receivables` | Piutang usaha + piutang lain-lain (neto, lancar) | posisi (dikali unit) |
| `inventory` | Persediaan | posisi (dikali unit) |
| `totalCurrentAssets` | Jumlah aset lancar | posisi (dikali unit) |
| `grossFixedAssets` | Aset tetap bruto (harga perolehan) | posisi (dikali unit) |
| `accumulatedDepreciation` | Akumulasi penyusutan (positif) | posisi (dikali unit) |
| `netFixedAssets` | Aset tetap neto | posisi (dikali unit) |
| `intangibleAssets` | Goodwill + aset takberwujud | posisi (dikali unit) |
| `deferredCharges` | Biaya/beban ditangguhkan | posisi (dikali unit) |
| `totalAssets` | Jumlah aset | posisi (dikali unit) |
| `shortTermDebt` | Pinjaman bank / utang jangka pendek berbunga | posisi (dikali unit) |
| `currentPortionLongTermDebt` | Utang jangka panjang yang jatuh tempo dalam 1 tahun | posisi (dikali unit) |
| `totalCurrentLiabilities` | Jumlah liabilitas jangka pendek | posisi (dikali unit) |
| `longTermDebt` | Utang berbunga jangka panjang (bank, obligasi, sukuk), porsi tidak lancar | posisi (dikali unit) |
| `leaseLiabilities` | Liabilitas sewa (total lancar + tidak lancar) | posisi (dikali unit) |
| `totalLiabilities` | Jumlah liabilitas | posisi (dikali unit) |
| `preferredStockCarrying` | Saham preferen, nilai tercatat di ekuitas | posisi (dikali unit) |
| `preferredLiquidationValue` | Saham preferen, nilai likuidasi (default = nilai tercatat) | posisi (dikali unit) |
| `preferredDividendArrears` | Tunggakan dividen preferen | posisi (dikali unit) |
| `minorityInterest` | Kepentingan nonpengendali | posisi (dikali unit) |
| `retainedEarnings` | Saldo laba (ditentukan + belum ditentukan penggunaannya) | posisi (dikali unit) |
| `equityParent` | Ekuitas yang dapat diatribusikan ke pemilik entitas induk | posisi (dikali unit) |
| `totalEquity` | Jumlah ekuitas | posisi (dikali unit) |
| `grossLoans` | Bank/pembiayaan: kredit dan pembiayaan yang diberikan (bruto) | posisi (dikali unit) |
| `loanLossAllowance` | Bank/pembiayaan: cadangan kerugian penurunan nilai kredit (positif) | posisi (dikali unit) |
| `customerDeposits` | Bank: dana pihak ketiga (giro + tabungan + deposito, termasuk syariah) | posisi (dikali unit) |
| `realEstateAssets` | Properti: aset real estat, persediaan properti, dan tanah untuk dikembangkan | posisi (dikali unit) |

### cashFlow

| Field | Isi | Jenis |
|---|---|---|
| `operatingCashFlow` | Arus kas neto dari aktivitas operasi | arus (dikali unit) |
| `capitalExpenditure` | Belanja modal / perolehan aset tetap (positif) | arus (dikali unit) |
| `depreciationAmortization` | Penyusutan dan amortisasi (jika tidak ada di laba rugi) | arus (dikali unit) |
| `dividendsPaid` | Dividen tunai dibayar ke pemegang saham biasa (positif) | arus (dikali unit) |

### historicalSummary[]

| Field | Isi | Jenis |
|---|---|---|
| `year` | Tahun buku | kunci |
| `eps` | Laba per saham | per saham |
| `dividendsPerShare` | Dividen per saham | per saham |
| `revenue` | Pendapatan | arus (dikali unit) |
| `netIncomeParent` | Laba diatribusikan ke induk | arus (dikali unit) |
| `pretaxIncome` | Laba sebelum pajak | arus (dikali unit) |
| `interestExpense` | Beban bunga | arus (dikali unit) |

Catatan pengisian untuk laporan Indonesia (PSAK):

- `revenue`: "Pendapatan neto" / "Penjualan neto". Bank: total pendapatan bunga + pendapatan operasional lain (dan pilih sektor `financial`).
- `operatingIncome`: "Laba usaha" bila disajikan. Bila tidak, isi `costOfRevenue` dan `operatingExpenses` agar mesin menghitungnya.
- `interestExpense`: "Beban keuangan" / "Beban bunga". Ini yang dipakai sebagai beban tetap (coverage).
- `netIncomeParent`: "Laba tahun berjalan yang dapat diatribusikan kepada pemilik entitas induk". EPS dihitung dari angka ini.
- `nonRecurringItems`: opsional; keuntungan/kerugian luar biasa setelah pajak (penjualan aset, selisih kurs besar, penurunan nilai). Graham memisahkannya dari laba reguler (1937 hlm. 112). Positif = keuntungan (akan dikurangkan dari laba).
- `shortTermDebt`: "Utang bank jangka pendek" / "Pinjaman jangka pendek".
- `longTermDebt`: utang bank jangka panjang + obligasi + sukuk + MTN, **porsi tidak lancar**. Porsi lancarnya ke `currentPortionLongTermDebt`.
- `intangibleAssets`: goodwill + aset takberwujud (merek, lisensi, perangkat lunak).
- `deferredCharges`: biaya ditangguhkan (bukan aset pajak tangguhan, kecuali ingin lebih konservatif).
- `retainedEarnings`: saldo laba ditentukan + belum ditentukan penggunaannya (untuk Altman Z).
- `equityParent`: "Ekuitas yang dapat diatribusikan kepada pemilik entitas induk". Bila ada saham preferen di ekuitas, nilainya ikut di sini dan juga diisi di `preferredStockCarrying`.
- `minorityInterest`: "Kepentingan nonpengendali" (di ekuitas).
- `dividendsPaid`: "Pembayaran dividen kas" di arus kas pendanaan, yang ke pemegang saham entitas induk.

## historicalSummary (opsional, sangat membantu)

Kriteria Graham butuh deret panjang: laba positif 10 tahun, pertumbuhan EPS 10 tahun, dividen 20 tahun, coverage rata-rata 7-10 tahun. Laporan tahunan (annual report) biasanya memuat "Ikhtisar Keuangan" 5 tahun. Masukkan ke `historicalSummary` (angka rupiah memakai `unit` file yang sama). Tahun yang juga ada sebagai periode `FY` akan memakai angka dari periode itu.

## market dan assumptions

- `market.price` / `priceDate` / `source`: harga saham. Bisa juga diisi di halaman web (menimpa isi file).
- `assumptions.growthRatePct`: g untuk V = EPS × (8,5 + 2g), persen per tahun.
- `assumptions.bondYieldPct`: imbal hasil obligasi pembanding (mis. SBN 10 tahun), persen.
- `assumptions.aaaYieldPct`: Y untuk rumus revisi 1974 (opsional, bukan dari buku).
- `assumptions.minRevenueForSize`: batas pendapatan minimum (rupiah penuh) untuk kriteria ukuran defensive.

## Cara mesin memilih basis laba setahun

1. Periode terakhir `FY` → dipakai apa adanya.
2. Periode interim + ada FY sebelumnya + periode yang sama tahun lalu → **TTM** = FY lalu + YTD sekarang − YTD tahun lalu.
3. Ada beberapa periode berurutan yang totalnya 12 bulan (mis. 4 kuartal) → **TTM gabungan**.
4. Selain itu → **disetahunkan** (× 12 / bulan) dan ditandai peringatan, karena bisa bias musiman.

Angka neraca tidak pernah disetahunkan.
