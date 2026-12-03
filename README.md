# Financial Report Analyst: mesin perhitungan rumus Graham

Alat pribadi untuk menganalisis laporan keuangan emiten (IDX) dengan rumus Benjamin Graham:

- **The Interpretation of Financial Statements** (Graham & Meredith, 1937): modal kerja, current/quick ratio, nilai buku berwujud, NCAV, coverage beban tetap metode over-all, rasio kapitalisasi, penyusutan, metode rasio Bethlehem Steel.
- **The Intelligent Investor** (edisi revisi ke-4): V = EPS × (8,5 + 2g), batas P/E × P/B ≤ 22,5, kriteria defensive (Bab 14) dan enterprising (Bab 15), coverage Bab 11, margin of safety Bab 20, net-net ≤ 2/3 NCAV.

Setiap angka di laporan mencantumkan rumus dan halaman sumbernya. Hasilnya diringkas menjadi **kesimpulan dalam bahasa sehari-hari** (kekuatan keuangan, harga vs nilai, kelayakan untuk investor defensive/enterprising, risiko). Ditambah **skor risiko berbasis aturan** (Altman Z/Z'', tren utang, pinjaman bank vs penjualan, konsistensi laba, kualitas arus kas), **harga saham otomatis**, grafik, dan **riwayat analisis**.

> Alat bantu hitung, bukan saran investasi.

## Cara pakai

1. **Unduh file Excel laporan keuangan** emiten dari [halaman laporan keuangan IDX](https://www.idx.co.id/id/perusahaan-tercatat/laporan-keuangan-dan-tahunan) (`FinancialStatement-<tahun>-<Tahunan|I|II|III>-<KODE>.xlsx`).
2. **Tarik semua file ke halaman web** (bisa banyak sekaligus, bisa beberapa emiten). Halaman menunjukkan tahun mana yang sudah ada dan **file mana yang sebaiknya diunduh berikutnya**:
   - minimal laporan **Tahunan terbaru** + **kuartal terbaru** (untuk laba 12 bulan terakhir/TTM);
   - untuk kriteria Graham yang lengkap, riwayat **10 tahun**. Satu file Tahunan memuat 2 tahun, jadi cukup 5 file berselang satu tahun (mis. 2025, 2023, 2021, 2019, 2017).
3. **Harga** terisi otomatis (lihat [docs/HARGA_SAHAM.md](docs/HARGA_SAHAM.md)); bisa diganti manual. Geser **g** (perkiraan pertumbuhan) dan isi imbal hasil obligasi; hasil langsung dihitung ulang.
4. Baca **kesimpulan**, lalu telusuri tab Ringkasan, Grafik, Kriteria Graham, Risiko, dan Semua angka. Simpan ke riwayat bila perlu.

Tidak ada file Excel? Ubah PDF laporan ke JSON dengan AI memakai [template prompt](docs/PROMPT_PDF_KE_JSON.md), lalu unggah file JSON-nya. Terminal juga bisa: `node src/cli.js data/*.json --price 9875 --g 5 --bond 6.5`.

**Pembagian kerja:** semua perhitungan dilakukan kode ini dan diuji dengan contoh angka dari buku. AI hanya opsional, untuk mengubah PDF ke JSON atau menafsirkan hasil ([prompt](docs/PROMPT_ANALISA.md)).

### Periode yang tidak setahun penuh

Rumus seperti P/E, earnings yield, coverage, dan perputaran persediaan butuh laba **setahun**. Mesin memilih otomatis, dan selalu menampilkan metode yang dipakai:

1. **TTM** = FY lalu + YTD sekarang − YTD tahun lalu (bila ketiganya ada; paling akurat),
2. **TTM gabungan** dari periode berurutan yang totalnya 12 bulan (mis. 4 kuartal),
3. **Disetahunkan** × 12 / bulan, dengan peringatan bias musiman.

Angka neraca tidak pernah disetahunkan.

## Halaman web gratis di GitHub Pages

Repo ini publik, jadi GitHub Pages gratis dan cukup untuk pemakaian pribadi; tidak perlu hosting berbayar karena semua perhitungan berjalan di browser dan data **tidak dikirim ke server mana pun**.

Mengaktifkan (sekali saja): **Settings > Pages > Build and deployment > Source: Deploy from a branch > Branch: `main`, folder `/ (root)`** > Save. Setelah 1-2 menit situs ada di `https://aldiardiyanto666-boop.github.io/Financial_Report_Analyst/`.

Catatan: file JSON yang Anda unggah di halaman web tidak ikut tersimpan di repo. Yang tersimpan di repo hanya file yang Anda commit sendiri (mis. folder `history/`), dan karena repo publik, isinya bisa dilihat orang.

Menjalankan secara lokal (tanpa internet): `npm run serve` lalu buka `http://localhost:8000`. (Membuka `index.html` langsung dengan klik dua kali tidak bisa karena browser memblokir modul JavaScript dari `file://`.)

## Harga saham

Diambil otomatis oleh workflow GitHub Actions terjadwal (gratis) untuk kode di `prices/tickers.json`, disimpan di branch `price-data`, dan dibaca halaman web. Sumbernya Yahoo Finance (tidak resmi); bila gagal, isi harga manual. Detail dan langkah pengaturan: [docs/HARGA_SAHAM.md](docs/HARGA_SAHAM.md).

## Bahan dari Anda

Tampilan sudah bisa dipakai dengan logo dan warna sementara. Untuk menyesuaikan:

| Bahan | Untuk | Cara pasang |
|---|---|---|
| Logo (SVG, atau PNG persegi minimal 256 px) | Header dan ikon tab browser | Ganti `assets/logo.svg` |
| Nama aplikasi | Judul halaman | `<title>` dan `<h1>` di `index.html` |
| Warna utama (1-2 kode hex) | Tombol, tab, aksen | Token `--accent` di `style.css` |
| Daftar kode saham yang dipantau | Harga otomatis | `prices/tickers.json` |
| Imbal hasil SBN 10 tahun terbaru | Margin of safety Bab 20 | Isian di halaman (tersimpan di browser) |
| Perkiraan pertumbuhan laba per emiten | Nilai V = EPS × (8,5 + 2g) | Penggeser g di halaman |
| Jumlah tahun dividen berturut-turut | Kriteria defensive 20 tahun | Isian di halaman (dari laporan tahunan) |
| File Excel IDX Tahunan 10 tahun terakhir + kuartal terbaru | Kriteria multi-tahun | Unggah di halaman |

## Struktur kode

| Path | Isi |
|---|---|
| `src/engine/fields.js` | Daftar field input (satu sumber untuk validasi, skema, dokumentasi) |
| `src/engine/normalize.js` | Validasi, pengali `unit`, penggabungan beberapa file |
| `src/engine/periods.js` | Basis laba setahun: FY / TTM / TTM gabungan / disetahunkan |
| `src/engine/formulas.js` | Rumus Graham sebagai fungsi murni, dengan halaman sumber |
| `src/engine/analyze.js` | Menyusun metrik, valuasi, dan kriteria |
| `src/engine/risk.js` | Skor risiko berbasis aturan |
| `src/engine/price.js` | Membaca data harga otomatis |
| `src/engine/advice.js` | Rekomendasi file yang perlu diunggah |
| `src/engine/conclusion.js` | Kesimpulan dalam bahasa sehari-hari |
| `src/importers/` | Pembaca file Excel IDX (tanpa dependensi) |
| `src/ui/charts.js` | Grafik SVG |
| `scripts/update-prices.js`, `.github/workflows/prices.yml` | Pengambil harga terjadwal |
| `src/engine/history.js` | Ringkasan untuk riwayat analisis |
| `src/cli.js` | Perintah terminal |
| `index.html`, `app.js`, `style.css` | Halaman web |
| `examples/` | Contoh: Bethlehem Steel 1928 (dari buku) dan emiten fiktif multi-periode |
| `schema/financial-report.schema.json` | JSON Schema (dibuat oleh `node scripts/build-schema.js`) |
| `test/` | Test dengan contoh angka dari buku |

## Test

```
npm test
```

Butuh Node.js 18+; tanpa dependensi. Test memakai contoh angka asli dari buku: nilai buku per saham (hlm. 50-53), coverage 1935 American Gas & Electric / American Rolling Mill / Union Pacific (hlm. 66), seluruh rasio Bethlehem Steel 1928 (hlm. 81-88), effective par, factor/margin of safety, earnings & dividend yield, V = EPS × (8,5 + 2g), batas 22,5, P/E maksimum dari imbal hasil obligasi, dan spread earnings yield Bab 20. Beberapa angka buku dibulatkan atau dipotong; toleransinya dijelaskan di test.

## Batasan

- Sektor keuangan (bank, asuransi): rasio lancar, NCAV, Altman, dan kapitalisasi utang Graham tidak berlaku; mesin menandainya "data kurang" dan memberi peringatan.
- Kriteria multi-tahun (laba 10 tahun, dividen 20 tahun, pertumbuhan EPS) butuh `historicalSummary` atau beberapa laporan tahunan; tanpa itu ditandai "data kurang", bukan "gagal".
- Ambang ukuran perusahaan Graham ($100 juta tahun 1972) tidak relevan langsung untuk Rupiah; isi sendiri batas pendapatan minimum bila ingin memakai kriteria ini.
- Rumus revisi 1974 (× 4,4 / Y) bukan dari *The Intelligent Investor* dan diberi label demikian.
- Skor risiko adalah aturan transparan, bukan prediksi harga dan bukan machine learning.
