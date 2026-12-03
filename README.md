# Financial Report Analyst: mesin perhitungan rumus Graham

Alat pribadi untuk menganalisis laporan keuangan emiten (IDX) dengan rumus Benjamin Graham:

- **The Interpretation of Financial Statements** (Graham & Meredith, 1937): modal kerja, current/quick ratio, nilai buku berwujud, NCAV, coverage beban tetap metode over-all, rasio kapitalisasi, penyusutan, metode rasio Bethlehem Steel.
- **The Intelligent Investor** (edisi revisi ke-4): V = EPS × (8,5 + 2g), batas P/E × P/B ≤ 22,5, kriteria defensive (Bab 14) dan enterprising (Bab 15), coverage Bab 11, margin of safety Bab 20, net-net ≤ 2/3 NCAV.

Setiap angka di laporan mencantumkan rumus dan halaman sumbernya. Ditambah **skor risiko berbasis aturan** (Altman Z/Z'', tren utang, pinjaman bank vs penjualan, konsistensi laba, kualitas arus kas), **catatan berita**, dan **riwayat analisis**.

> Alat bantu hitung, bukan saran investasi.

## Alur kerja

```
PDF laporan keuangan ──(AI gratis: Claude/Gemini/ChatGPT + template prompt)──► file JSON
                                                                                  │
harga saham (manual / Google Sheets GOOGLEFINANCE) ──────────────────────────────►│
                                                                                  ▼
                                        mesin perhitungan (kode ini, deterministik, teruji)
                                                                                  │
                                                                                  ▼
                       laporan: metrik, valuasi, kriteria Graham, skor risiko, riwayat
                                                                                  │
                                         (opsional) salin ke AI untuk ditafsirkan ▼
```

**Mengapa dipisah?** AI bagus membaca PDF dan menjelaskan, tapi sering salah berhitung. Jadi AI hanya dipakai untuk (1) mengubah PDF ke JSON dan (2) menafsirkan hasil. Semua perhitungan dilakukan kode ini dan diuji dengan contoh angka dari buku.

1. **PDF → JSON.** Lampirkan PDF ke AI, tempel [template prompt PDF → JSON](docs/PROMPT_PDF_KE_JSON.md), simpan jawabannya sebagai `.json`. Satu file per PDF; periode boleh bulanan, kuartalan, semesteran, 9 bulan, atau tahunan. Skema: [docs/SKEMA_JSON.md](docs/SKEMA_JSON.md).
2. **Hitung.** Buka halaman web (lihat di bawah), unggah semua file JSON, isi harga, klik *Hitung analisis*. Atau di terminal: `node src/cli.js BBCA_FY2024.json BBCA_9M2025.json --price 9875 --g 5 --bond 6.5`.
3. **Tafsirkan (opsional).** Klik *Salin teks + prompt untuk analisa AI*, tempel ke Claude/AI lain ([prompt](docs/PROMPT_ANALISA.md)).

### Periode yang tidak setahun penuh

Rumus seperti P/E, earnings yield, coverage, dan perputaran persediaan butuh laba **setahun**. Mesin memilih otomatis, dan selalu menampilkan metode yang dipakai:

1. **TTM** = FY lalu + YTD sekarang − YTD tahun lalu (bila ketiganya ada; paling akurat),
2. **TTM gabungan** dari periode berurutan yang totalnya 12 bulan (mis. 4 kuartal),
3. **Disetahunkan** × 12 / bulan, dengan peringatan bias musiman.

Angka neraca tidak pernah disetahunkan.

### Memakai Claude di Antigravity

Claude di Antigravity bisa membaca PDF dan menjalankan perintah terminal di repo ini. Contoh instruksi:

> Ubah `laporan/BBCA_Q3_2025.pdf` ke JSON sesuai `docs/PROMPT_PDF_KE_JSON.md`, simpan ke `data/BBCA_9M2025.json`, lalu jalankan `node src/cli.js data/BBCA_*.json --price 9875 --bond 6.5` dan tafsirkan hasilnya dengan `docs/PROMPT_ANALISA.md`.

Dengan begitu angka dihitung oleh mesin, bukan ditebak oleh AI.

## Halaman web gratis di GitHub Pages

Repo ini publik, jadi GitHub Pages gratis dan cukup untuk pemakaian pribadi; tidak perlu hosting berbayar karena semua perhitungan berjalan di browser dan data **tidak dikirim ke server mana pun**.

Mengaktifkan (sekali saja): **Settings > Pages > Build and deployment > Source: Deploy from a branch > Branch: `main`, folder `/ (root)`** > Save. Setelah 1-2 menit situs ada di `https://aldiardiyanto666-boop.github.io/Financial_Report_Analyst/`.

Catatan: file JSON yang Anda unggah di halaman web tidak ikut tersimpan di repo. Yang tersimpan di repo hanya file yang Anda commit sendiri (mis. folder `history/`), dan karena repo publik, isinya bisa dilihat orang.

Menjalankan secara lokal (tanpa internet): `npm run serve` lalu buka `http://localhost:8000`. (Membuka `index.html` langsung dengan klik dua kali tidak bisa karena browser memblokir modul JavaScript dari `file://`.)

## Harga saham

Default diisi manual. Opsi otomatis gratis: Google Sheets dengan `=GOOGLEFINANCE("IDX:BBCA","price")` yang dipublikasikan sebagai CSV; halaman web bisa membaca link CSV itu. Situs Google Finance, Bibit, dan IPOT tidak bisa dibaca langsung dari halaman web (diblokir browser dan tanpa API publik). Detail dan batasan riwayat harga: [docs/HARGA_SAHAM.md](docs/HARGA_SAHAM.md).

## Struktur kode

| Path | Isi |
|---|---|
| `src/engine/fields.js` | Daftar field input (satu sumber untuk validasi, skema, dokumentasi) |
| `src/engine/normalize.js` | Validasi, pengali `unit`, penggabungan beberapa file |
| `src/engine/periods.js` | Basis laba setahun: FY / TTM / TTM gabungan / disetahunkan |
| `src/engine/formulas.js` | Rumus Graham sebagai fungsi murni, dengan halaman sumber |
| `src/engine/analyze.js` | Menyusun metrik, valuasi, dan kriteria |
| `src/engine/risk.js` | Skor risiko berbasis aturan |
| `src/engine/price.js` | Harga dari CSV Google Sheets |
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
