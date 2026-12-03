# Data pasar otomatis (harga, dividen, yield SBN)

Finance Advisor memantau **semua saham IDX** tanpa perlu Anda isi apa pun. Bila data otomatis tidak tersedia, harga dan angka lain tetap bisa diisi manual.

## Apa yang diambil, dan seberapa sering

| Data | Kapan diperbarui | Sumber |
|---|---|---|
| Daftar semua saham IDX (±940 kode) | Sekali sehari, 17.30 WIB | Wikipedia "Daftar perusahaan yang tercatat di BEI" + `prices/tickers.json`, disaring: kode tanpa harga di Yahoo dibuang |
| Harga terkini semua saham | Tiap 5 menit, 09.00-16.55 WIB, Senin-Jumat | Yahoo Finance (`KODE.JK`) |
| Yield SBN 10 tahun | Tiap 5 menit di jam bursa | Endpoint quote publik CNBC (`ID10Y-ID`); cadangan `prices/sbn10y.json` |
| Riwayat harga 1 tahun harian + bulanan sejak IPO | Sekali sehari | Yahoo Finance |
| Riwayat dividen (untuk "tahun dividen berturut-turut" dan grafik dividen) | Sekali sehari | Yahoo Finance |

**Kenapa tidak per detik?** Tidak ada sumber gratis yang memberi harga IDX real-time per detik. Data real-time dari bursa dijual berlangganan lewat vendor resmi IDX. Yahoo Finance sendiri sudah tertunda ±10-15 menit, dan jadwal GitHub Actions paling cepat 5 menit, jadi itu yang dipakai (sering tertunda beberapa menit saat GitHub sibuk). Untuk analisis Graham yang memakai laporan tahunan dan kuartalan, harga yang tertunda 15 menit tidak mengubah kesimpulan. Untuk harga detik ini, lihat aplikasi broker Anda dan isi di kolom harga manual.

**Kenapa laporan keuangan tidak diunduh otomatis dari IDX?** Situs IDX memakai perlindungan Cloudflare yang menolak akses dari program (HTTP 403). Menembus perlindungan itu melanggar ketentuan situs, jadi tidak dilakukan. Analisis berjalan dengan file apa pun yang Anda unggah; data pasar di atas hanya melengkapi.

## Cara kerjanya

1. Workflow GitHub Actions [`harga-saham`](../.github/workflows/prices.yml) menjalankan [`scripts/update-prices.js`](../scripts/update-prices.js) sesuai jadwal di atas (mode `quick` untuk harga, `full` untuk semuanya).
2. Hasilnya disimpan di branch **`price-data`** (selalu satu commit yang ditimpa, jadi riwayat `main` tetap bersih):
   - `prices/latest.json`: harga semua saham
   - `prices/universe.json`: daftar kode dan nama
   - `prices/history/<KODE>.json`: riwayat harga, dividen
   - `prices/sbn.json`: yield SBN 10 tahun
3. Halaman web membaca file-file itu lewat `raw.githubusercontent.com` (diizinkan dibaca dari situs lain) dan memuat ulang data saat halaman dibuka, saat tab dibuka kembali, dan tiap 2 menit selama halaman terbuka.

Gratis untuk repo publik.

## Yang perlu Anda lakukan

1. **Merge PR** ke `main`. Workflow langsung berjalan sekali (mode full, ±5-10 menit untuk semua saham).
2. Selesai. Tab **Actions** > `harga-saham` menunjukkan setiap jalannya; hijau berarti data terbaru sudah tersimpan. Bila merah, data lama tetap dipakai dan halaman tetap berfungsi.
3. Kode yang belum ada di Wikipedia (mis. IPO baru) bisa ditambahkan di [`prices/tickers.json`](../prices/tickers.json), atau di tab Actions > `harga-saham` > **Run workflow**.
4. Bila repo tidak ada aktivitas 60 hari, GitHub bisa menonaktifkan jadwal. Aktifkan lagi dari tab Actions (*Enable workflow*).

## Batasan sumber

- Yahoo Finance dan Wikipedia gratis dan tanpa kunci API, tetapi endpoint Yahoo **tidak resmi**: bisa berubah atau dibatasi sewaktu-waktu.
- Riwayat dividen Yahoo untuk IDX umumnya mulai sekitar 2004. Bila dividen dibayar terus sejak awal data, halaman menulis "minimal N tahun"; isi angka yang lebih panjang dari laporan tahunan di pengaturan lanjutan bila Anda tahu.
- Dividen Yahoo dicatat per tanggal ex-date dan disesuaikan dengan stock split.
- Yield SBN diambil dari endpoint quote publik CNBC (gratis, tanpa kunci, tidak resmi). Bila gagal, halaman memakai angka cadangan di `prices/sbn10y.json` (Trading Economics, 7,79% per 2 Des 2026).
- EPS tahunan dari Yahoo untuk saham IDX kosong tanpa login, jadi tidak dipakai; EPS diambil dari laporan yang Anda unggah.
- Situs Google Finance, Bibit, dan IPOT tidak menyediakan API publik dan memblokir pembacaan dari halaman lain.
