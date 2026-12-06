# Finance Advisor: analisis saham IDX dengan rumus Graham

Alat pribadi untuk menganalisis laporan keuangan emiten (IDX) dengan rumus Benjamin Graham:

- **The Interpretation of Financial Statements** (Graham & Meredith, 1937): modal kerja, current/quick ratio, nilai buku berwujud, NCAV, coverage beban tetap metode over-all, rasio kapitalisasi, penyusutan, metode rasio Bethlehem Steel.
- **The Intelligent Investor** (edisi revisi ke-4): V = EPS × (8,5 + 2g), batas P/E × P/B ≤ 22,5, kriteria defensive (Bab 14) dan enterprising (Bab 15), coverage Bab 11, margin of safety Bab 20, net-net ≤ 2/3 NCAV.

Setiap angka di laporan mencantumkan rumus dan halaman sumbernya. Hasilnya diringkas menjadi **kesimpulan dalam bahasa sehari-hari** (kekuatan keuangan, harga vs nilai, kelayakan untuk investor defensive/enterprising, risiko). Ditambah **skor risiko berbasis aturan** (Altman Z/Z'', tren utang, pinjaman bank vs penjualan, konsistensi laba, kualitas arus kas), **pemantauan harga semua saham IDX**, **riwayat dividen otomatis**, grafik, dan **riwayat analisis**.

> Alat bantu hitung, bukan saran investasi.

## Cara pakai

1. **Pantau pasar**: halaman menampilkan harga semua saham IDX (diperbarui tiap 5 menit di jam bursa), bisa dicari dan diurutkan.
2. **Unggah laporan keuangan** yang Anda punya. Satu file pun cukup; analisis langsung berjalan.
   - **PDF** laporan keuangan (tahun berapa pun): teksnya dibaca di browser dengan pdf.js (`vendor/pdfjs`, tanpa dikirim ke mana pun), lalu muncul **tabel periksa** berisi angka yang terbaca beserta baris asalnya. Perbaiki bila perlu, lalu "Pakai angka ini". PDF hasil scan (gambar) tidak bisa dibaca; pakai opsi AI.
   - **Excel** dari [IDX](https://www.idx.co.id/id/perusahaan-tercatat/laporan-keuangan-dan-tahunan) (`FinancialStatement-<tahun>-<Tahunan|I|II|III>-<KODE>.xlsx`), tersedia sejak 2022.
   - **JSON** hasil AI dari PDF ([template prompt](docs/PROMPT_PDF_KE_JSON.md)), atau tombol **Isi angka manual**.
3. **Data lain diambil otomatis**: harga dan riwayat dividen (tahun dividen berturut-turut) (lihat [docs/HARGA_SAHAM.md](docs/HARGA_SAHAM.md)). Semua bisa diganti manual di "Pengaturan lanjutan". **g** (perkiraan pertumbuhan laba) dihitung otomatis dari riwayat EPS di laporan yang diunggah (lihat di bawah); geser penggesernya untuk memakai angka sendiri.
   - Ingin hasil lebih lengkap? Halaman menunjukkan file IDX tambahan yang menambah tahun data (opsional). Situs IDX memblokir unduhan otomatis, jadi file itu hanya bisa diunduh manual.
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

## Data pasar otomatis

Workflow GitHub Actions terjadwal (gratis) mengambil harga semua saham IDX dan yield SBN 10 tahun tiap 5 menit di jam bursa, serta daftar saham, riwayat harga, dan dividen sekali sehari. Hasilnya disimpan di branch `price-data` dan dibaca halaman web. Halaman memuat ulang data saat dibuka dan tiap 2 menit. Harga per detik tidak tersedia gratis (Yahoo tertunda ±15 menit). Detail: [docs/HARGA_SAHAM.md](docs/HARGA_SAHAM.md).

### Screener

Menu **Screener** menyaring semua saham IDX dengan kriteria Graham (defensive, enterprising, net-net, Graham Number) plus filter sektor, P/E, P/B, dividend yield, dan ROE ([`src/engine/screener.js`](src/engine/screener.js)). Datanya `prices/fundamentals.json` di branch `price-data`, dibuat mode full workflow dari Yahoo Finance (quote: EPS, nilai buku, dividen; fundamentals-timeseries: laporan tahunan ringkas ±4 tahun; assetProfile: sektor). Ini saringan awal; data 10/20 tahun dan angka laporan resmi tetap lewat analisis lengkap.

Menu **Bandingkan** menaruh 2-4 saham berdampingan (P/E, P/B, P/E × P/B, harga vs Graham Number, dividend yield, ROE, current ratio, utang/modal kerja, pertumbuhan EPS, uji defensive) dengan **median sektornya**, ditambah ringkasan bahasa sehari-hari ([`src/engine/compare.js`](src/engine/compare.js)). Median dipakai karena lebih tahan terhadap angka ekstrem daripada rata-rata.

### Bagaimana g otomatis dihitung?

Graham tidak memberi rumus g, tetapi meminta perkiraan yang konservatif dan mengingatkan bahwa pertumbuhan di atas ±7-8% per tahun sulit dipercaya. Aturan di [`src/engine/growth.js`](src/engine/growth.js):

1. Pertumbuhan EPS historis per tahun: ≥ 6 tahun data memakai rata-rata 3 tahun awal vs 3 tahun akhir; 2-5 tahun memakai EPS pertama vs terakhir.
2. Dipakai 75%-nya, dibatasi 0-7%, dibulatkan ke 0,5%.
3. Laba naik-turun (turun di lebih dari sepertiga tahun) dipotong setengah; rugi tahun terakhir atau laba awal ≤ 0 memberi g = 0.
4. Butuh EPS minimal 2 tahun buku (satu laporan tahunan sudah memuat 2 tahun).

### Kenapa yield obligasi pemerintah (SBN) dipakai?

Graham selalu membandingkan saham dengan alternatif paling aman. *The Intelligent Investor* Bab 20: earnings yield saham (laba / harga) harus jauh di atas bunga obligasi berkualitas; kalau selisihnya tipis, obligasi memberi hasil serupa dengan risiko lebih kecil, jadi saham itu tidak punya margin of safety. Bab 14 memakai bunga obligasi untuk batas P/E wajar. Yield SBN tidak dipakai untuk menghitung nilai perusahaan, hanya sebagai pembanding. Angkanya diambil otomatis tiap 5 menit di jam bursa (endpoint quote publik CNBC, gratis); cadangannya [`prices/sbn10y.json`](prices/sbn10y.json) (Trading Economics, 7,79% per 2 Desember 2026). Bisa diganti sementara di pengaturan lanjutan.

### Rasio kualitas bisnis (pelengkap)

Tab **Kualitas** menambahkan rasio modern di luar buku Graham, dihitung dari laporan yang diunggah ([`src/engine/quality.js`](src/engine/quality.js)):

- **ROE** = laba milik induk / rata-rata ekuitas induk awal dan akhir tahun. ≥ 15% baik, 8-15% cukup.
- **ROIC** = laba usaha × (1 - pajak efektif, default 22%) / rata-rata (utang berbunga + ekuitas - kas). Tidak dihitung untuk sektor keuangan.
- **Kualitas laba** = arus kas operasi / laba bersih (periode terakhir dan gabungan hingga 5 tahun buku), plus rasio akrual Sloan (1996).
- **Piotroski F-score** (2000): 9 uji biner tahun buku terakhir vs sebelumnya. Aset awal tahun dipakai bila neraca 2 tahun lalu tersedia. Bila beban pokok tidak ada (mis. telekomunikasi), uji margin memakai margin usaha.

Ringkasannya masuk ke kesimpulan (paragraf "Kualitas bisnis") dan tab Semua angka.

### Harga sekarang vs harga wajar

[`src/engine/fair-value.js`](src/engine/fair-value.js) merangkum valuasi menjadi satu keterangan di atas kesimpulan:

- **Harga wajar** = nilai terendah dari V = EPS × (8,5 + 2g) (*The Intelligent Investor* Bab 11) dan √(22,5 × EPS × nilai buku per saham) (Bab 14).
- **Harga beli aman** = 2/3 harga wajar: "bargain" bila nilai ≥ 150% harga (Bab 7), margin of safety (Bab 20).
- Status: **layak dipertimbangkan untuk dibeli** (≤ harga beli aman, tanpa tanda bahaya), **diskon belum cukup aman**, **belum direkomendasikan** (murah tetapi rugi dalam 5 tahun terakhir, keuangan gagal uji kekuatan Graham, ukuran sektor lemah, atau skor risiko tinggi), **di atas harga wajar**.
- **Potensi naik** = harga wajar / harga − 1: jarak ke nilai, bukan ramalan waktu.

Screener memakai versi ringkas (Graham Number dan riwayat rugi) karena data Yahoo tidak memuat g.

### Ukuran khusus sektor (bank, asuransi, pembiayaan, properti)

Uji neraca Graham (current ratio, modal kerja, NCAV) dirancang untuk perusahaan industri. [`src/engine/sector-rules.js`](src/engine/sector-rules.js) menambahkan ukuran yang lazim di sektornya, tampil di atas tab **Kriteria Graham** dan di kesimpulan:

| Jenis | Ukuran | Patokan |
|---|---|---|
| Bank | LDR = kredit bruto / dana pihak ketiga | sehat 75-92% (BI) |
| | Biaya kredit = beban penurunan nilai / rata-rata kredit | baik ≤ 1% |
| | Pendapatan bunga bersih / rata-rata aset (pendekatan NIM) | baik ≥ 4% |
| | ROA, ekuitas / aset | ROA > 1,5% (SE BI 13/24/DPNP/2011) |
| | CAR, NPL gross (isian pengguna dari laporan tahunan) | CAR ≥ 15% baik; NPL ≤ 2% baik, batas OJK 5% |
| Asuransi | Rasio klaim = klaim / premi; ROA; ekuitas / aset | klaim ≤ 60% baik |
| Pembiayaan | Gearing = utang / ekuitas; biaya kredit; ROA | batas OJK 10x, baik ≤ 4x |
| Properti | Utang berbunga / ekuitas; (laba sebelum pajak + bunga) / bunga; porsi aset real estat; ROA | ≤ 0,5x; ≥ 3x |

Jenis usaha diambil dari `company.subsector` (pembaca Excel IDX mengisinya dari kode subsektor: 2 properti, 4 bank, 5 pembiayaan, 6 sekuritas, 8 asuransi), atau ditebak dari isi neraca. CAR dan NPL resmi memakai aset tertimbang risiko dan klasifikasi kolektibilitas yang tidak ada di laporan keuangan, jadi diisi sendiri bila ingin dinilai.

## Aplikasi yang bisa di-install (PWA)

Halaman web bisa dipasang sebagai aplikasi di Android, iPhone, dan komputer (tombol **Pasang aplikasi** di atas, atau menu browser). [`manifest.webmanifest`](manifest.webmanifest) memberi nama, warna, dan ikon ([`assets/icons/`](assets/icons/), dibuat dari `assets/logo.svg`). [`sw.js`](sw.js) menyimpan halaman agar tetap terbuka tanpa internet:

- `index.html`: jaringan dulu, salinan terakhir bila offline. Jadi aplikasi selalu memakai versi terbaru saat online.
- File ber-penanda versi (`?v=hash` dari `scripts/cache-bust.js`): cache dulu, karena isi untuk penanda yang sama tidak berubah. Versi lama dibuang otomatis.
- Data harga dan fundamental: jaringan dulu, salinan terakhir bila offline.

Laporan yang diunggah tetap di IndexedDB browser, tidak lewat service worker.

## Identitas tampilan

Nama **Finance Advisor**, logo perisai hijau dengan batang naik ([assets/logo.svg](assets/logo.svg)), dan palet terang yang ringan di mata: latar abu-abu sangat muda, kartu putih, teks abu tua, satu aksen hijau zamrud (hijau = naik/lulus, merah = turun/gagal, kuning = data kurang). Ada mode gelap otomatis mengikuti pengaturan perangkat. Warna diatur lewat token di awal `style.css` (`--accent`, `--bg`, `--card`).

## Membatalkan perubahan

Memakai fitur bawaan GitHub, tanpa workflow tambahan:

- **Setiap PR yang digabung adalah titik kembali.** Daftarnya ada di [Pull requests → Closed](../../pulls?q=is%3Apr+is%3Amerged).
- **Batalkan satu PR:** buka PR yang sudah digabung, klik **Revert**, lalu gabungkan PR pembalik yang dibuat GitHub. Perubahan PR lain tetap ada, dan pembatalan ini bisa di-revert lagi.
- **Kembali lebih jauh:** revert beberapa PR mulai dari yang terbaru, atau minta Claude membuat satu PR yang mengembalikan semua file ke keadaan setelah PR tertentu.
- **Repository tetap rapi:** di Settings → General, aktifkan **Automatically delete head branches** agar branch PR terhapus otomatis setelah digabung (bisa dipulihkan dengan tombol *Restore branch* di PR).

Situs (GitHub Pages) ikut berubah sekitar 10 menit setelah PR pembatalan digabung.

## Struktur kode

| Path | Isi |
|---|---|
| `src/engine/fields.js` | Daftar field input (satu sumber untuk validasi, skema, dokumentasi) |
| `src/engine/normalize.js` | Validasi, pengali `unit`, penggabungan beberapa file |
| `src/engine/periods.js` | Basis laba setahun: FY / TTM / TTM gabungan / disetahunkan |
| `src/engine/formulas.js` | Rumus Graham sebagai fungsi murni, dengan halaman sumber |
| `src/engine/analyze.js` | Menyusun metrik, valuasi, dan kriteria |
| `src/engine/risk.js` | Skor risiko berbasis aturan |
| `src/engine/screener.js`, `src/ui/screener.js` | Screener Graham semua saham IDX |
| `src/engine/compare.js`, `src/ui/compare.js` | Perbandingan 2-4 saham + median sektor |
| `src/engine/fair-value.js` | Harga sekarang vs harga wajar, harga beli aman, status layak beli |
| `src/engine/quality.js` | ROE, ROIC, Piotroski F-score, kualitas laba |
| `src/engine/sector-rules.js` | Ukuran khusus bank, asuransi, pembiayaan, properti |
| `src/engine/price.js` | Membaca data harga otomatis |
| `src/engine/market-data.js` | Dividen berturut-turut dan data tahunan pelengkap dari data pasar |
| `src/engine/advice.js` | Rekomendasi file yang perlu diunggah |
| `src/engine/conclusion.js` | Kesimpulan dalam bahasa sehari-hari |
| `src/importers/` | Pembaca file Excel IDX (tanpa dependensi) dan PDF (`pdf-text.js` + `pdf-statement.js`) |
| `src/engine/growth.js` | Perkiraan g otomatis dari riwayat EPS |
| `src/ui/review.js` | Tabel periksa angka PDF / isian manual |
| `vendor/pdfjs/` | pdf.js 4.10.38 (Mozilla, Apache-2.0), dimuat hanya saat ada PDF |
| `src/ui/charts.js` | Grafik SVG |
| `src/ui/responsive-tables.js` | Tabel lebar menjadi kartu bertumpuk di layar HP |
| `scripts/update-prices.js`, `.github/workflows/prices.yml` | Pengambil data pasar terjadwal (semua saham IDX) |
| `src/engine/history.js` | Ringkasan untuk riwayat analisis |
| `src/cli.js` | Perintah terminal |
| `index.html`, `app.js`, `style.css` | Halaman web |
| `manifest.webmanifest`, `sw.js`, `assets/icons/` | Aplikasi yang bisa di-install dan dibuka offline |
| `scripts/cache-bust.js` | Penanda versi (`?v=hash`) untuk app.js, style.css, dan semua modul lewat import map. Jalankan setelah mengubah file web; test gagal bila lupa |
| `src/ui/saved-files.js` | Menyimpan angka laporan yang sudah dibaca di IndexedDB agar refresh tidak perlu unggah ulang |
| `examples/` | Contoh: Bethlehem Steel 1928 (dari buku) dan emiten fiktif multi-periode |
| `schema/financial-report.schema.json` | JSON Schema (dibuat oleh `node scripts/build-schema.js`) |
| `test/` | Test dengan contoh angka dari buku |

## Test

```
npm test
```

Butuh Node.js 18+; tanpa dependensi. Test memakai contoh angka asli dari buku: nilai buku per saham (hlm. 50-53), coverage 1935 American Gas & Electric / American Rolling Mill / Union Pacific (hlm. 66), seluruh rasio Bethlehem Steel 1928 (hlm. 81-88), effective par, factor/margin of safety, earnings & dividend yield, V = EPS × (8,5 + 2g), batas 22,5, P/E maksimum dari imbal hasil obligasi, dan spread earnings yield Bab 20. Beberapa angka buku dibulatkan atau dipotong; toleransinya dijelaskan di test.

## Batasan

- Sektor keuangan (bank, asuransi): rasio lancar, NCAV, Altman, dan kapitalisasi utang Graham tidak berlaku; mesin menandainya "data kurang" dan memakai ukuran khusus sektor sebagai gantinya. Label pos bank di pembaca Excel IDX sudah diuji dengan laporan BBCA; label asuransi dan properti belum diuji dengan file asli, jadi periksa angkanya.
- Kriteria multi-tahun (laba 10 tahun, dividen 20 tahun, pertumbuhan EPS) butuh `historicalSummary` atau beberapa laporan tahunan; tanpa itu ditandai "data kurang", bukan "gagal".
- Ambang ukuran perusahaan Graham ($100 juta tahun 1972) tidak relevan langsung untuk Rupiah; isi sendiri batas pendapatan minimum bila ingin memakai kriteria ini.
- Rumus revisi 1974 (× 4,4 / Y) bukan dari *The Intelligent Investor* dan diberi label demikian.
- Skor risiko adalah aturan transparan, bukan prediksi harga dan bukan machine learning.
