# Harga saham: manual atau otomatis gratis lewat Google Sheets

Default-nya harga diisi manual di halaman web (atau `market.price` di JSON / `--price` di CLI). Lihat harga di aplikasi broker (Bibit, IPOT, dll.) atau di Google Finance.

## Mengapa tidak membaca situs Google Finance / broker langsung?

- Halaman web statis (GitHub Pages) berjalan di browser. Browser memblokir permintaan ke situs lain yang tidak mengizinkannya (aturan CORS); google.com/finance, Bibit, dan IPOT tidak mengizinkan.
- Mengambil isi halaman secara otomatis (scraping) melanggar ketentuan layanan dan mudah rusak saat tampilan situs berubah.
- Bibit dan IPOT tidak menyediakan API harga publik.

## Cara otomatis yang gratis: Google Sheets + GOOGLEFINANCE

1. Buat Google Sheet baru. Di sel A1 dan B1 tulis judul `Kode` dan `Harga`. Mulai baris 2, satu saham per baris:

   | A | B |
   |---|---|
   | BBCA | `=GOOGLEFINANCE("IDX:BBCA","price")` |
   | TLKM | `=GOOGLEFINANCE("IDX:TLKM","price")` |

2. **File > Bagikan > Publikasikan ke web**. Pilih sheet tersebut dan format **Nilai yang dipisahkan koma (.csv)**, lalu Publikasikan. Salin link yang berakhiran `output=csv`.
3. Di halaman web, buka "Ambil harga otomatis dari Google Sheets", tempel link, isi kode saham, klik **Ambil harga**. Link disimpan di browser Anda untuk berikutnya.

Catatan:
- Harga GOOGLEFINANCE bisa tertunda hingga sekitar 20 menit, dan CSV publikasi diperbarui Google secara berkala (bisa beberapa menit).
- Bila browser menolak mengambil CSV (pesan error jaringan/CORS), isi harga manual. Ini bergantung pada kebijakan Google dan belum bisa dijamin.

## Riwayat harian, mingguan, bulanan

Di Google Sheets:

```
=GOOGLEFINANCE("IDX:BBCA","close",TODAY()-365,TODAY(),"WEEKLY")
```

Ganti `"WEEKLY"` dengan `"DAILY"`. Untuk bulanan, ambil `"DAILY"` lalu pilih akhir bulan, atau pakai rentang yang lebih panjang dengan `"WEEKLY"`.

**Batasan dari Google:** sejak 2016 data *riwayat* GOOGLEFINANCE tidak bisa diakses di luar Google Sheets (lewat API, Apps Script, maupun ekspor), jadi di CSV publikasi biasanya muncul `#N/A`. Solusinya: salin hasil rumus riwayat, lalu **Tempel khusus > Hanya nilai** (Ctrl+Shift+V) di tab lain, dan publikasikan tab itu. Halaman web membaca tabel `Date,Close` dan menampilkan perubahan, tertinggi, dan terendah dalam rentang itu. Harga terkini (`"price"`) tidak terkena batasan ini.

Sumber: [GOOGLEFINANCE (Bantuan Google Docs Editors)](https://support.google.com/docs/answer/3093281), [Historical GOOGLEFINANCE data no longer accessible outside of Google Sheets (Google Workspace Updates, 2016)](https://workspaceupdates.googleblog.com/2016/09/historical-googlefinance-data-no-longer.html).
