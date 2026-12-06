# Membuat 4 PDF laporan keuangan fiktif dengan tata letak berbeda untuk menguji ketepatan pembaca PDF
# (test/pdf-akurasi.test.js). Jalankan: python3 test/fixtures/make-pdf-uji.py  (butuh reportlab).
# A: dua bahasa, jutaan Rupiah, tahunan, saldo laba dirinci | B: bahasa Inggris, ribuan, format 1,234,567, interim 9 bulan
# C: bahasa Indonesia, Rupiah penuh, 3 kolom (disajikan kembali), neraca 2 halaman, label terlipat | D: hasil scan tanpa teks
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
W, H = A4
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'uji-')

def fmt(v, loc):
    if v is None: return ''
    if v == 0: return '-'
    if isinstance(v, str): return v
    s = f"{abs(v):,}"
    if loc == 'id': s = s.replace(',', '.')
    return f"({s})" if v < 0 else s

def table(c, title, rows, cols, loc, xs=(390, 450), en_x=470, note_x=250, start=None):
    y = start or H - 50
    c.setFont('Helvetica-Bold', 10)
    for t in title:
        c.drawCentredString(W / 2, y, t); y -= 13
    y -= 8
    c.setFont('Helvetica-Bold', 8)
    for h, x in zip(cols, xs): c.drawRightString(x, y, h)
    y -= 14
    for r in rows:
        label, note, vals, en = (list(r) + [None, None, None, None])[:4]
        bold = label.isupper() or label.lower().startswith(('jumlah', 'total'))
        c.setFont('Helvetica-Bold' if bold else 'Helvetica', 8)
        c.drawString(40, y, label)
        if note: c.drawString(note_x, y, note)
        vxs = xs[1:] if len(xs) > len(vals or []) and vals else xs
        for v, x in zip(vals or [], vxs): c.drawRightString(x, y, fmt(v, loc))
        if en: c.setFont('Helvetica-Oblique', 7); c.drawString(en_x, y, en)
        y -= 12
    return y

# ---------- A: dua bahasa, jutaan Rupiah, tahunan (angka sama dengan uji rumus) ----------
c = canvas.Canvas(OUT + 'A-USNT-tahunan-2025.pdf', pagesize=A4)
c.setFont('Helvetica-Bold', 14); c.drawCentredString(W/2, H/2, 'PT UJI SENTOSA Tbk DAN ENTITAS ANAK')
c.setFont('Helvetica', 10); c.drawCentredString(W/2, H/2-18, 'Laporan keuangan konsolidasian tanggal 31 Desember 2025 dan 2024')
c.drawCentredString(W/2, H/2-32, 'beserta laporan auditor independen'); c.showPage()
table(c, ['IKHTISAR DATA KEUANGAN PENTING', '(dalam jutaan Rupiah)'], [
    ('Penjualan neto', '', [4000000, 3700000, 3400000, 3100000, 2900000]),
    ('Jumlah aset', '', [3000000, 2780000, 2600000, 2400000, 2200000]),
    ('Laba tahun berjalan', '', [436800, 405600, 390000, 350000, 320000]),
], ['2025', '2024', '2023', '2022', '2021'], 'id', xs=(250, 320, 390, 460, 530)); c.showPage()
T = ['PT UJI SENTOSA Tbk DAN ENTITAS ANAK', 'LAPORAN POSISI KEUANGAN KONSOLIDASIAN', '31 DESEMBER 2025 DAN 2024', '(Disajikan dalam jutaan Rupiah, kecuali dinyatakan lain)']
table(c, T, [
    ('ASET', '', [], 'ASSETS'), ('ASET LANCAR', '', [], 'CURRENT ASSETS'),
    ('Kas dan setara kas', '2c,4', [400000, 350000], 'Cash and cash equivalents'),
    ('Investasi jangka pendek', '5', [100000, 80000], 'Short-term investments'),
    ('Piutang usaha - neto', '6', [270000, 255000], 'Trade receivables - net'),
    ('Piutang lain-lain', '', [30000, 25000], 'Other receivables'),
    ('Persediaan', '2f,7', [500000, 470000], 'Inventories'),
    ('Jumlah aset lancar', '', [1300000, 1180000], 'Total current assets'),
    ('ASET TIDAK LANCAR', '', [], 'NON-CURRENT ASSETS'),
    ('Aset tetap - neto', '8', [1600000, 1500000], 'Fixed assets - net'),
    ('Goodwill', '9', [60000, 60000], 'Goodwill'),
    ('Aset takberwujud', '10', [40000, 40000], 'Intangible assets'),
    ('Jumlah aset tidak lancar', '', [1700000, 1600000], 'Total non-current assets'),
    ('JUMLAH ASET', '', [3000000, 2780000], 'TOTAL ASSETS'),
    ('LIABILITAS DAN EKUITAS', '', [], 'LIABILITIES AND EQUITY'), ('LIABILITAS JANGKA PENDEK', '', [], 'CURRENT LIABILITIES'),
    ('Utang bank jangka pendek', '11', [150000, 160000], 'Short-term bank loans'),
    ('Utang usaha', '12', [220000, 210000], 'Trade payables'),
    ('Utang pajak', '', [30000, 28000], 'Taxes payable'),
    ('Beban akrual', '', [50000, 42000], 'Accrued expenses'),
    ('Bagian lancar atas pinjaman bank jangka panjang', '13', [50000, 40000], 'Current maturities of long-term loans'),
    ('Jumlah liabilitas jangka pendek', '', [500000, 480000], 'Total current liabilities'),
    ('LIABILITAS JANGKA PANJANG', '', [], 'NON-CURRENT LIABILITIES'),
    ('Pinjaman bank jangka panjang - setelah dikurangi bagian lancar', '13', [400000, 450000], 'Long-term bank loans'),
    ('Liabilitas imbalan kerja', '', [100000, 70000], 'Employee benefits liability'),
    ('Jumlah liabilitas jangka panjang', '', [500000, 520000], 'Total non-current liabilities'),
    ('JUMLAH LIABILITAS', '', [1000000, 1000000], 'TOTAL LIABILITIES'),
    ('EKUITAS', '', [], 'EQUITY'),
    ('Modal saham', '14', [500000, 500000], 'Share capital'),
    ('Tambahan modal disetor', '', [200000, 160000], 'Additional paid-in capital'),
    ('Saldo laba', '', [], 'Retained earnings'),
    ('  Telah ditentukan penggunaannya', '', [100000, 90000], 'Appropriated'),
    ('  Belum ditentukan penggunaannya', '', [1100000, 950000], 'Unappropriated'),
    ('Ekuitas yang dapat diatribusikan kepada pemilik entitas induk', '', [1900000, 1700000], 'Equity attributable to owners of the parent'),
    ('Kepentingan nonpengendali', '', [100000, 80000], 'Non-controlling interests'),
    ('JUMLAH EKUITAS', '', [2000000, 1780000], 'TOTAL EQUITY'),
    ('JUMLAH LIABILITAS DAN EKUITAS', '', [3000000, 2780000], 'TOTAL LIABILITIES AND EQUITY'),
], ['Catatan/Notes', '2025', '2024'], 'id', xs=(300, 410, 480), en_x=490, note_x=300); c.showPage()
T2 = ['PT UJI SENTOSA Tbk DAN ENTITAS ANAK', 'LAPORAN LABA RUGI DAN PENGHASILAN KOMPREHENSIF LAIN KONSOLIDASIAN', 'UNTUK TAHUN YANG BERAKHIR 31 DESEMBER 2025 DAN 2024', '(Disajikan dalam jutaan Rupiah, kecuali laba per saham)']
table(c, T2, [
    ('Penjualan neto', '15', [4000000, 3700000], 'Net sales'),
    ('Beban pokok penjualan', '16', [-2800000, -2620000], 'Cost of goods sold'),
    ('LABA BRUTO', '', [1200000, 1080000], 'GROSS PROFIT'),
    ('Beban penjualan', '17', [-350000, -330000], 'Selling expenses'),
    ('Beban umum dan administrasi', '17', [-250000, -230000], 'General and administrative expenses'),
    ('LABA USAHA', '', [600000, 520000], 'OPERATING INCOME'),
    ('Pendapatan keuangan', '', [10000, 48000], 'Finance income'),
    ('Beban keuangan', '18', [-50000, -48000], 'Finance costs'),
    ('LABA SEBELUM PAJAK PENGHASILAN', '', [560000, 520000], 'INCOME BEFORE INCOME TAX'),
    ('Beban pajak penghasilan', '19', [-123200, -114400], 'Income tax expense'),
    ('LABA TAHUN BERJALAN', '', [436800, 405600], 'PROFIT FOR THE YEAR'),
    ('Laba tahun berjalan yang dapat diatribusikan kepada:', '', [], 'Profit for the year attributable to:'),
    ('Pemilik entitas induk', '', [400000, 370000], 'Owners of the parent'),
    ('Kepentingan nonpengendali', '', [36800, 35600], 'Non-controlling interests'),
    ('LABA PER SAHAM DASAR (Rupiah penuh)', '20', ['400', '370'], 'BASIC EARNINGS PER SHARE (full amount)'),
], ['Catatan/Notes', '2025', '2024'], 'id', xs=(300, 410, 480), en_x=490, note_x=300); c.showPage()
T3 = ['PT UJI SENTOSA Tbk DAN ENTITAS ANAK', 'LAPORAN ARUS KAS KONSOLIDASIAN', 'UNTUK TAHUN YANG BERAKHIR 31 DESEMBER 2025 DAN 2024', '(Disajikan dalam jutaan Rupiah)']
table(c, T3, [
    ('ARUS KAS DARI AKTIVITAS OPERASI', '', [], 'CASH FLOWS FROM OPERATING ACTIVITIES'),
    ('Penerimaan kas dari pelanggan', '', [3960000, 3650000], 'Cash receipts from customers'),
    ('Pembayaran kas kepada pemasok dan karyawan', '', [-3290000, -3060000], 'Cash paid to suppliers and employees'),
    ('Pembayaran pajak penghasilan', '', [-150000, -120000], 'Income tax paid'),
    ('Kas neto diperoleh dari aktivitas operasi', '', [520000, 470000], 'Net cash provided by operating activities'),
    ('ARUS KAS DARI AKTIVITAS INVESTASI', '', [], 'CASH FLOWS FROM INVESTING ACTIVITIES'),
    ('Perolehan aset tetap', '8', [-150000, -140000], 'Acquisition of fixed assets'),
    ('Kas neto digunakan untuk aktivitas investasi', '', [-170000, -150000], 'Net cash used in investing activities'),
    ('ARUS KAS DARI AKTIVITAS PENDANAAN', '', [], 'CASH FLOWS FROM FINANCING ACTIVITIES'),
    ('Pembayaran dividen kas', '21', [-160000, -150000], 'Payment of cash dividends'),
    ('Pembayaran pinjaman bank', '', [-40000, -30000], 'Repayment of bank loans'),
    ('Kas neto digunakan untuk aktivitas pendanaan', '', [-300000, -260000], 'Net cash used in financing activities'),
], ['Catatan/Notes', '2025', '2024'], 'id', xs=(300, 410, 480), en_x=490, note_x=300); c.showPage(); c.save()

# ---------- B: bahasa Inggris saja, ribuan Rupiah, format 1,234,567, interim 9 bulan ----------
c = canvas.Canvas(OUT + 'B-BMCE-interim-9M2026.pdf', pagesize=A4)
TB = ['PT BUMI CONTOH ENERGI Tbk AND SUBSIDIARIES', 'INTERIM CONSOLIDATED STATEMENT OF FINANCIAL POSITION', 'As of September 30, 2026 and December 31, 2025', '(Expressed in thousands of Rupiah, unless otherwise stated)']
table(c, TB, [
    ('ASSETS', '', []), ('CURRENT ASSETS', '', []),
    ('Cash and cash equivalents', '4', [812450, 640300]),
    ('Trade receivables - net', '5', [1250000, 1100000]),
    ('Other receivables', '', [45500, 38200]),
    ('Inventories - net', '6', [980700, 1020400]),
    ('Prepaid expenses', '', [60000, 52000]),
    ('Total current assets', '', [3148650, 2850900]),
    ('NON-CURRENT ASSETS', '', []),
    ('Property, plant and equipment - net', '7', [5420000, 5300000]),
    ('Right-of-use assets', '', [210000, 230000]),
    ('Total non-current assets', '', [5630000, 5530000]),
    ('TOTAL ASSETS', '', [8778650, 8380900]),
    ('LIABILITIES AND EQUITY', '', []), ('CURRENT LIABILITIES', '', []),
    ('Short-term bank loans', '8', [600000, 750000]),
    ('Trade payables', '', [700000, 650000]),
    ('Current maturities of long-term loans', '9', [300000, 300000]),
    ('Current portion of lease liabilities', '', [40000, 45000]),
    ('Total current liabilities', '', [1640000, 1745000]),
    ('NON-CURRENT LIABILITIES', '', []),
    ('Long-term loans - net of current maturities', '9', [2100000, 2250000]),
    ('Lease liabilities - net of current portion', '', [150000, 170000]),
    ('Total non-current liabilities', '', [2250000, 2420000]),
    ('TOTAL LIABILITIES', '', [3890000, 4165000]),
    ('EQUITY', '', []),
    ('Share capital', '', [1000000, 1000000]),
    ('Retained earnings', '', [3638650, 3015900]),
    ('Equity attributable to owners of the parent', '', [4638650, 4015900]),
    ('Non-controlling interests', '', [250000, 200000]),
    ('TOTAL EQUITY', '', [4888650, 4215900]),
    ('TOTAL LIABILITIES AND EQUITY', '', [8778650, 8380900]),
], ['Notes', 'September 30, 2026', 'December 31, 2025'], 'en', xs=(250, 390, 480)); c.showPage()
TB2 = ['PT BUMI CONTOH ENERGI Tbk AND SUBSIDIARIES', 'INTERIM CONSOLIDATED STATEMENT OF PROFIT OR LOSS', 'For the nine-month periods ended September 30, 2026 and 2025', '(Expressed in thousands of Rupiah, except earnings per share)']
table(c, TB2, [
    ('Revenues', '10', [6300000, 5800000]),
    ('Cost of revenues', '11', [-4410000, -4118000]),
    ('GROSS PROFIT', '', [1890000, 1682000]),
    ('Operating expenses', '', [-780000, -730000]),
    ('Operating income', '', [1110000, 952000]),
    ('Finance income', '', [18000, 15000]),
    ('Finance costs', '', [-198000, -215000]),
    ('Income before income tax', '', [930000, 752000]),
    ('Income tax expense', '', [-204600, -165440]),
    ('Profit for the period', '', [725400, 586560]),
    ('Profit for the period attributable to:', '', []),
    ('Owners of the parent', '', [672750, 545000]),
    ('Non-controlling interests', '', [52650, 41560]),
    ('Basic earnings per share (full amount)', '', ['67.28', '54.50']),
], ['Notes', '2026', '2025'], 'en', xs=(250, 390, 480)); c.showPage()
TB3 = ['PT BUMI CONTOH ENERGI Tbk AND SUBSIDIARIES', 'INTERIM CONSOLIDATED STATEMENT OF CASH FLOWS', 'For the nine-month periods ended September 30, 2026 and 2025', '(Expressed in thousands of Rupiah)']
table(c, TB3, [
    ('CASH FLOWS FROM OPERATING ACTIVITIES', '', []),
    ('Net cash provided by operating activities', '', [1050000, 880000]),
    ('CASH FLOWS FROM INVESTING ACTIVITIES', '', []),
    ('Acquisitions of property, plant and equipment', '', [-420000, -390000]),
    ('CASH FLOWS FROM FINANCING ACTIVITIES', '', []),
    ('Dividends paid', '', [-50000, -45000]),
], ['Notes', '2026', '2025'], 'en', xs=(250, 390, 480)); c.showPage(); c.save()

# ---------- C: bahasa Indonesia saja, Rupiah penuh, 3 kolom (disajikan kembali), neraca terpotong 2 halaman, label terlipat ----------
c = canvas.Canvas(OUT + 'C-TKSR-tahunan-2025.pdf', pagesize=A4)
TC = ['PT TEKSTIL SARI RAYA Tbk', 'LAPORAN POSISI KEUANGAN', '31 Desember 2025, 31 Desember 2024 dan 1 Januari 2024', '(Disajikan dalam Rupiah, kecuali dinyatakan lain)']
cols = ['Catatan', '31 Des 2025', '31 Des 2024*)', '1 Jan 2024*)']
xs = (240, 360, 450, 540)
table(c, TC, [
    ('ASET LANCAR', '', []),
    ('Kas dan bank', '3', [25400000000, 19800000000, 17000000000]),
    ('Piutang usaha', '', []),
    ('  Pihak ketiga', '4', [48000000000, 45000000000, 41000000000]),
    ('Persediaan', '5', [96500000000, 88000000000, 80000000000]),
    ('Uang muka', '', [3100000000, 2900000000, 2500000000]),
    ('Jumlah Aset Lancar', '', [173000000000, 155700000000, 140500000000]),
    ('ASET TIDAK LANCAR', '', []),
    ('Aset tetap, setelah dikurangi akumulasi', '', []),
    ('  penyusutan', '6', [210000000000, 205000000000, 199000000000]),
    ('Jumlah Aset Tidak Lancar', '', [210000000000, 205000000000, 199000000000]),
    ('JUMLAH ASET', '', [383000000000, 360700000000, 339500000000]),
], cols, 'id', xs=xs, note_x=200); c.showPage()
table(c, ['PT TEKSTIL SARI RAYA Tbk', 'LAPORAN POSISI KEUANGAN (lanjutan)', '31 Desember 2025, 31 Desember 2024 dan 1 Januari 2024'], [
    ('LIABILITAS JANGKA PENDEK', '', []),
    ('Utang bank jangka pendek', '7', [95000000000, 80000000000, 70000000000]),
    ('Utang usaha', '', [41000000000, 39000000000, 36000000000]),
    ('Bagian lancar atas pinjaman', '', []),
    ('  bank jangka panjang', '8', [12000000000, 12000000000, 10000000000]),
    ('Jumlah Liabilitas Jangka Pendek', '', [148000000000, 131000000000, 116000000000]),
    ('LIABILITAS JANGKA PANJANG', '', []),
    ('Utang bank jangka panjang', '8', [60000000000, 72000000000, 80000000000]),
    ('Jumlah Liabilitas', '', [208000000000, 203000000000, 196000000000]),
    ('EKUITAS', '', []),
    ('Modal saham', '', [100000000000, 100000000000, 100000000000]),
    ('Saldo laba', '', [75000000000, 57700000000, 43500000000]),
    ('Jumlah Ekuitas', '', [175000000000, 157700000000, 143500000000]),
    ('JUMLAH LIABILITAS DAN EKUITAS', '', [383000000000, 360700000000, 339500000000]),
], cols, 'id', xs=xs, note_x=200); c.showPage()
table(c, ['PT TEKSTIL SARI RAYA Tbk', 'LAPORAN LABA RUGI DAN PENGHASILAN KOMPREHENSIF LAIN', 'Untuk tahun yang berakhir pada tanggal 31 Desember 2025 dan 2024', '(Disajikan dalam Rupiah)'], [
    ('PENJUALAN NETO', '9', [412000000000, 390000000000]),
    ('BEBAN POKOK PENJUALAN', '10', [-350000000000, -333000000000]),
    ('LABA BRUTO', '', [62000000000, 57000000000]),
    ('Beban usaha', '', [-24000000000, -23000000000]),
    ('LABA USAHA', '', [38000000000, 34000000000]),
    ('Beban bunga', '', [-14800000000, -14300000000]),
    ('LABA SEBELUM PAJAK PENGHASILAN', '', [23200000000, 19700000000]),
    ('BEBAN PAJAK PENGHASILAN', '', [-5104000000, -4334000000]),
    ('LABA TAHUN BERJALAN', '', [18096000000, 15366000000]),
    ('LABA PER SAHAM DASAR', '', ['18,10', '15,37']),
], ['Catatan', '2025', '2024'], 'id', xs=(240, 360, 450), note_x=200); c.showPage()
table(c, ['PT TEKSTIL SARI RAYA Tbk', 'LAPORAN ARUS KAS', 'Untuk tahun yang berakhir pada tanggal 31 Desember 2025 dan 2024'], [
    ('ARUS KAS DARI AKTIVITAS OPERASI', '', []),
    ('Arus kas bersih yang diperoleh dari', '', []),
    ('  aktivitas operasi', '', [21500000000, 17200000000]),
    ('Pembelian aset tetap', '', [-15000000000, -16000000000]),
    ('Pembayaran dividen', '', [-796000000, -1166000000]),
], ['Catatan', '2025', '2024'], 'id', xs=(240, 360, 450), note_x=200); c.showPage(); c.save()

# ---------- D: PDF hasil scan (tanpa teks) ----------
c = canvas.Canvas(OUT + 'D-scan-tanpa-teks.pdf', pagesize=A4)
for k in range(40): c.rect(40, H - 60 - k * 18, 400 + (k % 3) * 40, 8, fill=1)
c.showPage(); c.save()
print('selesai')
