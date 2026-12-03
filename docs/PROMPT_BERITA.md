# Template prompt: ringkasan berita perusahaan

Tempel prompt ini ke AI bersama teks/link berita (atau minta AI dengan akses web mencari berita terbaru). Hasilnya bisa ditempel ke kolom catatan berita di halaman web, atau ke field `newsNotes` di file JSON.

```text
Ringkas berita tentang perusahaan [NAMA / KODE SAHAM] yang saya berikan (atau yang Anda temukan dari 3 bulan terakhir, sebutkan sumbernya). Fokus pada hal yang memengaruhi laba, arus kas, utang, dividen, tata kelola, atau kelangsungan usaha. Abaikan rumor dan opini harga saham.

Keluarkan HANYA array JSON, satu objek per berita penting (maksimal 5):
[
  { "date": "YYYY-MM-DD", "source": "nama media / keterbukaan informasi IDX", "url": "", "summary": "1-2 kalimat fakta", "sentiment": "positif|netral|negatif", "riskFlag": true }
]
riskFlag = true bila berita menunjukkan risiko material (gagal bayar, litigasi besar, opini auditor, suspensi, kehilangan kontrak utama, rugi besar, penerbitan saham/utang besar).
```
