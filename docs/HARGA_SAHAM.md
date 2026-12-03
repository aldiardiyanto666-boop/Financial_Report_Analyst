# Harga saham otomatis

Halaman web mengambil harga terkini dan riwayat 1 tahun secara otomatis. Bila tidak tersedia, isi harga manual.

## Cara kerjanya

1. Workflow GitHub Actions [`harga-saham`](../.github/workflows/prices.yml) berjalan **setiap 30 menit pada jam bursa** (Senin-Jumat, 09.00-16.30 WIB).
2. Workflow menjalankan [`scripts/update-prices.js`](../scripts/update-prices.js) untuk setiap kode di [`prices/tickers.json`](../prices/tickers.json), lalu menyimpan hasilnya ke `prices/latest.json` di branch **`price-data`** (selalu satu commit yang ditimpa, jadi riwayat `main` tetap bersih).
3. Halaman web membaca `https://raw.githubusercontent.com/<repo>/price-data/prices/latest.json`. GitHub mengizinkan file ini dibaca dari situs lain, jadi tidak terkena blokir CORS.

Semuanya gratis untuk repo publik (menit GitHub Actions tidak dibatasi untuk repo publik).

## Yang perlu Anda lakukan

1. **Merge PR** yang menambahkan fitur ini ke `main`. Workflow langsung berjalan sekali karena `prices/tickers.json` berubah.
2. Cek tab **Actions** di GitHub: workflow `harga-saham` harus hijau. Bila merah, buka log-nya; pesan `GAGAL` per kode menunjukkan masalahnya.
3. **Tambah kode saham** yang ingin dipantau: edit [`prices/tickers.json`](../prices/tickers.json) langsung di GitHub (ikon pensil), simpan. Workflow berjalan lagi otomatis. Atau di tab Actions pilih `harga-saham` > **Run workflow** dan isi kode tambahan.
4. Bila repo tidak ada aktivitas selama 60 hari, GitHub bisa menonaktifkan jadwal otomatis. Aktifkan kembali dari tab Actions (tombol *Enable workflow*).

## Sumber data dan batasannya

- Sumber: endpoint grafik **Yahoo Finance** dengan kode `KODE.JK` (mis. `BBCA.JK`). Gratis dan tanpa kunci API, tetapi **tidak resmi**: Yahoo bisa mengubah atau membatasinya sewaktu-waktu. Harga bisa tertunda sekitar 10-20 menit.
- Situs Google Finance, Bibit, dan IPOT tidak menyediakan API publik, dan halaman web statis tidak bisa membaca situs mereka langsung (diblokir browser). Rumus `GOOGLEFINANCE` hanya bisa dipakai di dalam Google Sheets, dan Google tidak mengizinkan data riwayatnya diekspor ([Google Workspace Updates, 2016](https://workspaceupdates.googleblog.com/2016/09/historical-googlefinance-data-no-longer.html)).
- Bila sumber gagal, halaman menampilkan pesannya dan Anda tetap bisa mengisi **harga manual** (mis. dari aplikasi broker). Harga manual selalu menimpa harga otomatis.
