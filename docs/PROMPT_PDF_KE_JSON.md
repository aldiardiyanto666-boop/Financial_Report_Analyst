# Template prompt: PDF laporan keuangan → JSON

Pakai dengan AI apa pun yang bisa membaca PDF (Claude di Antigravity, Claude.ai gratis, Gemini, ChatGPT). Lampirkan **satu** PDF laporan keuangan, tempel prompt di bawah, lalu simpan jawabannya sebagai file `.json` (mis. `BBCA_9M2025.json`). Ulangi untuk setiap PDF, lalu unggah semua file ke halaman web atau jalankan `node src/cli.js *.json`.

Tips:
- Untuk laporan interim (Q1, H1, 9M), minta AI juga mengisi kolom pembanding tahun lalu. Itu sudah ada di prompt, dan membuat mesin bisa menghitung TTM alih-alih menyetahunkan.
- Untuk laporan tahunan (annual report), "Ikhtisar Keuangan" 5 tahun akan masuk ke `historicalSummary`.
- Selalu cek ulang 3-4 angka utama (pendapatan, laba induk, total aset, ekuitas) dengan PDF. AI bisa salah baca tabel.
- PDF hasil scan (gambar) lebih rawan salah baca dibanding PDF teks.

```text
Anda adalah asisten ekstraksi data laporan keuangan. Baca PDF laporan keuangan terlampir dan keluarkan HANYA satu objek JSON valid (tanpa penjelasan, tanpa markdown) dengan struktur di bawah. Jangan menghitung rasio apa pun; hanya salin angka dari laporan.

ATURAN
1. Angka sebagai angka JSON tanpa pemisah ribuan dan tanpa "Rp". Contoh: 1234567.5. Angka dalam kurung (1.234) berarti negatif: -1234.
2. "unit" = satuan penyajian laporan: 1 (rupiah penuh), 1000 (ribuan), 1000000 (jutaan), 1000000000 (miliaran). Salin angka apa adanya dalam satuan itu. Pengecualian: sharesOutstanding (lembar saham, angka penuh), eps dan dividendsPerShare (rupiah per saham, angka penuh).
3. Beban ditulis POSITIF: costOfRevenue, operatingExpenses, interestExpense, incomeTax, capitalExpenditure, dividendsPaid, accumulatedDepreciation. Laba/rugi sesuai tanda (rugi = negatif).
4. Bila suatu pos tidak ada di laporan, HILANGKAN field itu. Jangan menebak dan jangan mengisi 0 kecuali laporan menunjukkan nol/tidak ada. Jangan menambah field di luar daftar.
5. "months" = jumlah bulan yang dicakup laporan laba rugi (laporan emiten Indonesia biasanya kumulatif sejak awal tahun buku): 3 bulan → type "Q1", 6 bulan → "H1", 9 bulan → "9M", 12 bulan → "FY". Bulanan → "M" dengan months 1.
6. Buat SATU periode untuk periode berjalan DAN SATU periode untuk kolom pembanding yang ada di PDF (periode yang sama tahun lalu untuk laba rugi/arus kas; untuk neraca interim, pembandingnya biasanya 31 Desember tahun lalu, buat periode FY dengan endDate itu yang hanya berisi balanceSheet bila laba rugi setahunnya tidak ada di PDF).
7. sector: "financial" untuk bank, asuransi, multifinance, sekuritas; "utility" untuk listrik, gas, air, menara/jaringan telekomunikasi; "railroad" untuk transportasi dan jalan tol; "retail" untuk ritel; "industrial" untuk lainnya (manufaktur, tambang, konsumer, properti, dll.).
8. Pemetaan pos (PSAK):
   - revenue = Pendapatan neto / Penjualan neto (bank: pendapatan bunga + pendapatan operasional lainnya)
   - operatingIncome = Laba usaha (hanya bila disajikan)
   - operatingExpenses = beban penjualan + beban umum dan administrasi
   - interestExpense = Beban keuangan / beban bunga
   - netIncome = Laba periode berjalan; netIncomeParent = Laba yang dapat diatribusikan kepada pemilik entitas induk
   - eps = Laba per saham dasar
   - nonRecurringItems = keuntungan/kerugian luar biasa setelah pajak yang disebut jelas di laporan (penjualan aset tetap, penurunan nilai, keuntungan/kerugian selisih kurs yang besar); positif = keuntungan. Bila tidak jelas, hilangkan.
   - depreciationAmortization = penyusutan + amortisasi (dari catatan aset tetap atau arus kas metode tidak langsung)
   - shortTermDebt = utang/pinjaman bank jangka pendek
   - currentPortionLongTermDebt = bagian lancar utang bank jangka panjang, obligasi, sukuk, MTN
   - longTermDebt = utang bank jangka panjang + obligasi + sukuk + MTN, bagian tidak lancar
   - leaseLiabilities = liabilitas sewa (lancar + tidak lancar)
   - intangibleAssets = goodwill + aset takberwujud
   - retainedEarnings = saldo laba (ditentukan + belum ditentukan penggunaannya)
   - equityParent = Ekuitas yang dapat diatribusikan kepada pemilik entitas induk; minorityInterest = Kepentingan nonpengendali; totalEquity = Jumlah ekuitas
   - dividendsPaid = pembayaran dividen kas kepada pemegang saham entitas induk (arus kas pendanaan)
   - dividendsPerShare = dividen tunai per saham yang DIBAYAR dalam periode itu (dari catatan ekuitas/dividen), bila disebut
   - sharesOutstanding = jumlah saham beredar (saham ditempatkan dan disetor dikurangi saham treasuri) pada tanggal neraca
9. Bila PDF memuat ikhtisar keuangan beberapa tahun (laporan tahunan), isi historicalSummary dengan year, eps, dividendsPerShare, revenue, netIncomeParent, pretaxIncome, interestExpense yang tersedia.
10. Isi "_catatan" dengan hal penting: halaman sumber, penyajian kembali (restatement), opini auditor selain wajar tanpa pengecualian, atau pos yang ragu.

STRUKTUR
{
  "schemaVersion": "1.0",
  "unit": 1000000,
  "company": { "name": "", "ticker": "", "exchange": "IDX", "sector": "industrial", "currency": "IDR", "fiscalYearEndMonth": 12 },
  "periods": [
    {
      "label": "9M2025",
      "type": "9M",
      "months": 9,
      "endDate": "2025-09-30",
      "audited": false,
      "sharesOutstanding": 0,
      "dividendsPerShare": 0,
      "incomeStatement": {
        "revenue": 0, "costOfRevenue": 0, "operatingExpenses": 0, "depreciationAmortization": 0,
        "operatingIncome": 0, "interestExpense": 0, "interestIncome": 0, "nonRecurringItems": 0,
        "pretaxIncome": 0, "incomeTax": 0, "netIncome": 0, "netIncomeParent": 0, "preferredDividends": 0, "eps": 0
      },
      "balanceSheet": {
        "cash": 0, "shortTermInvestments": 0, "receivables": 0, "inventory": 0, "totalCurrentAssets": 0,
        "grossFixedAssets": 0, "accumulatedDepreciation": 0, "netFixedAssets": 0, "intangibleAssets": 0, "deferredCharges": 0,
        "totalAssets": 0, "shortTermDebt": 0, "currentPortionLongTermDebt": 0, "totalCurrentLiabilities": 0,
        "longTermDebt": 0, "leaseLiabilities": 0, "totalLiabilities": 0,
        "preferredStockCarrying": 0, "minorityInterest": 0, "retainedEarnings": 0, "equityParent": 0, "totalEquity": 0
      },
      "cashFlow": { "operatingCashFlow": 0, "capitalExpenditure": 0, "depreciationAmortization": 0, "dividendsPaid": 0 }
    }
  ],
  "historicalSummary": [],
  "_catatan": ""
}
```

Skema lengkap dan arti tiap field: [SKEMA_JSON.md](SKEMA_JSON.md).
