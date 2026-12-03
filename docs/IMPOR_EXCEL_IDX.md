# Impor file Excel laporan keuangan dari IDX

Situs IDX (idx.co.id) dilindungi Cloudflare dan menolak unduhan otomatis, dan halaman web statis tidak bisa mengambil data dari situs lain (CORS). Jadi laporan **diunduh sendiri lewat browser**, lalu diubah ke JSON dengan skrip ini. Tidak perlu AI untuk langkah ini, karena file Excel IDX sudah berisi angka persis dari XBRL.

## Langkah

1. Di [halaman laporan keuangan IDX](https://www.idx.co.id/id/perusahaan-tercatat/laporan-keuangan-dan-tahunan), pilih emiten, tahun, dan periode, lalu unduh file **`FinancialStatement-<tahun>-<periode>-<KODE>.xlsx`** (bukan PDF).
   - Untuk analisis TTM cukup dua file: laporan **Tahunan** terakhir dan laporan **kuartal terbaru** (I, II, atau III).
2. Jalankan:

   ```
   node scripts/idx-xlsx-to-json.js FinancialStatement-2025-Tahunan-BBCA.xlsx FinancialStatement-2026-III-BBCA.xlsx --out data
   node src/cli.js data/BBCA.json
   ```

   File dari emiten yang sama digabung menjadi satu `data/<KODE>.json`.

## Apa yang diambil

| Sheet IDX | Isi | Dipakai untuk |
|---|---|---|
| `1000000` | Informasi umum | nama, kode, sektor, tanggal periode, pembulatan (`unit`), status audit |
| `x210000` / `x220000` | Laporan posisi keuangan | `balanceSheet` |
| `x311000`-`x322000` | Laporan laba rugi | `incomeStatement` |
| `x510000` / `x520000` | Laporan arus kas | `cashFlow` |
| `x410000`, `x410000PY` | Perubahan ekuitas | `dividendsPaid` (dividen tunai untuk pemilik entitas induk) |

`x` = kode industri (1 umum, 3 infrastruktur, 4 bank, dst.). Setiap file menghasilkan dua periode: periode berjalan dan kolom pembanding tahun lalu (untuk laporan kuartal, kolom pembanding tidak memuat neraca karena tanggalnya 31 Desember).

## Keterbatasan

- **Jumlah saham tidak ada di XBRL IDX.** `sharesOutstanding` diturunkan dari laba induk / EPS dasar (rata-rata tertimbang), selisihnya biasanya di bawah 0,5%. Ganti dengan angka dari catatan laporan bila perlu.
- **Penyusutan** hanya terisi bila laba rugi disajikan per sifat beban (mis. TLKM). Untuk emiten lain angka penyusutan ada di catatan dan belum diambil.
- **Bank**: `revenue` = pendapatan bunga + pendapatan operasional lain; pos neraca lancar dan utang tidak diisi karena rasio itu tidak berlaku untuk bank.
- **Laba dari operasi yang dihentikan** dicatat sebagai `nonRecurringItems` (mis. penjualan bisnis es krim UNVR 2025).
- Sektor ditentukan otomatis dari klasifikasi IDX (telekomunikasi dan infrastruktur → `utility`, keuangan → `financial`, lainnya → `industrial`). Ubah di JSON bila kurang tepat.

Contoh hasil nyata: [`examples/idx/`](../examples/idx/) (BBCA, TLKM, UNVR, ASII; FY2024-FY2025 dan 9M2025-9M2026).
