# Membuat PDF contoh laporan keuangan fiktif (dua bahasa, gaya laporan auditan IDX) untuk test pembaca PDF.
# Jalankan: python3 test/fixtures/make-pdf.py  (butuh reportlab). Hasil: test/fixtures/contoh-laporan-CNTH.pdf
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
import os

out = os.path.join(os.path.dirname(__file__), 'contoh-laporan-CNTH.pdf')
c = canvas.Canvas(out, pagesize=A4)
W, H = A4

def page(title_lines, rows, cols=('Catatan/', '2025', '2024'), multi=False):
    y = H - 50
    c.setFont('Helvetica-Bold', 10)
    for t in title_lines:
        c.drawCentredString(W / 2, y, t); y -= 13
    y -= 8
    c.setFont('Helvetica-Bold', 8)
    c.drawString(250, y, cols[0]);
    for i, h in enumerate(cols[1:]):
        c.drawRightString(330 + 60 * (i + 1), y, h)
    y -= 14
    c.setFont('Helvetica', 8)
    for r in rows:
        label, note, vals, en = r
        c.drawString(40, y, label)
        if note: c.drawString(250, y, note)
        for i, v in enumerate(vals):
            c.drawRightString(330 + 60 * (i + 1), y, v)
        if en: c.drawString(470 if not multi else 520, y, en)
        y -= 12
    c.showPage()

# Halaman judul dan ikhtisar 5 tahun (harus dilewati)
c.setFont('Helvetica-Bold', 14); c.drawCentredString(W/2, H/2, 'PT CONTOH MAKMUR Tbk DAN ENTITAS ANAK')
c.setFont('Helvetica', 10); c.drawCentredString(W/2, H/2 - 20, 'Laporan keuangan konsolidasian 31 Desember 2025 dan 2024')
c.showPage()
page(['IKHTISAR KEUANGAN'], [
    ('Jumlah aset', '', ['9.500.000', '8.200.000', '7.900.000', '7.000.000', '6.500.000'], ''),
    ('Laba tahun berjalan', '', ['700.000', '600.000', '550.000', '500.000', '450.000'], ''),
], cols=('', '2025', '2024', '2023', '2022', '2021'))

T = ['PT CONTOH MAKMUR Tbk DAN ENTITAS ANAK', 'LAPORAN POSISI KEUANGAN KONSOLIDASIAN', '31 DESEMBER 2025 DAN 2024',
     '(Disajikan dalam jutaan Rupiah, kecuali dinyatakan lain)']
page(T, [
    ('ASET', '', [], 'ASSETS'),
    ('ASET LANCAR', '', [], 'CURRENT ASSETS'),
    ('Kas dan setara kas', '2c,4', ['1.250.000', '980.000'], 'Cash and cash equivalents'),
    ('Piutang usaha', '5', ['800.000', '760.000'], 'Trade receivables'),
    ('Piutang lain-lain', '6', ['50.000', '40.000'], 'Other receivables'),
    ('Persediaan', '2f,7', ['1.100.000', '1.050.000'], 'Inventories'),
    ('Jumlah aset lancar', '', ['3.200.000', '2.830.000'], 'Total current assets'),
    ('ASET TIDAK LANCAR', '', [], 'NON-CURRENT ASSETS'),
    ('Aset tetap - neto', '9', ['5.900.000', '5.100.000'], 'Fixed assets - net'),
    ('Goodwill', '10', ['400.000', '270.000'], 'Goodwill'),
    ('Jumlah aset tidak lancar', '', ['6.300.000', '5.370.000'], 'Total non-current assets'),
    ('JUMLAH ASET', '', ['9.500.000', '8.200.000'], 'TOTAL ASSETS'),
])
page(T, [
    ('LIABILITAS DAN EKUITAS', '', [], 'LIABILITIES AND EQUITY'),
    ('Utang bank jangka pendek', '11', ['300.000', '250.000'], 'Short-term bank loans'),
    ('Utang usaha', '12', ['900.000', '850.000'], 'Trade payables'),
    ('Bagian lancar atas pinjaman', '', [], 'Current maturities of'),
    ('   jangka panjang', '13', ['200.000', '180.000'], '   long-term loans'),
    ('Jumlah liabilitas jangka pendek', '', ['1.600.000', '1.450.000'], 'Total current liabilities'),
    ('Pinjaman jangka panjang', '13', ['1.400.000', '1.300.000'], 'Long-term loans'),
    ('Liabilitas imbalan kerja', '14', ['300.000', '250.000'], 'Employee benefits liabilities'),
    ('Jumlah liabilitas jangka panjang', '', ['1.700.000', '1.550.000'], 'Total non-current liabilities'),
    ('JUMLAH LIABILITAS', '', ['3.300.000', '3.000.000'], 'TOTAL LIABILITIES'),
    ('Saldo laba', '', [], 'Retained earnings'),
    ('   Telah ditentukan penggunaannya', '', ['100.000', '100.000'], '   Appropriated'),
    ('Saldo laba belum ditentukan penggunaannya', '', ['3.900.000', '3.400.000'], 'Unappropriated'),
    ('Ekuitas yang dapat diatribusikan kepada pemilik entitas induk', '', ['5.900.000', '4.950.000'], ''),
    ('Kepentingan nonpengendali', '', ['300.000', '250.000'], 'Non-controlling interests'),
    ('JUMLAH EKUITAS', '', ['6.200.000', '5.200.000'], 'TOTAL EQUITY'),
    ('JUMLAH LIABILITAS DAN EKUITAS', '', ['9.500.000', '8.200.000'], 'TOTAL LIABILITIES AND EQUITY'),
])
T2 = ['PT CONTOH MAKMUR Tbk DAN ENTITAS ANAK', 'LAPORAN LABA RUGI DAN PENGHASILAN KOMPREHENSIF LAIN KONSOLIDASIAN',
      'UNTUK TAHUN YANG BERAKHIR PADA TANGGAL 31 DESEMBER 2025 DAN 2024', '(Disajikan dalam jutaan Rupiah, kecuali dinyatakan lain)']
page(T2, [
    ('PENJUALAN NETO', '2l,20', ['10.000.000', '9.000.000'], 'NET SALES'),
    ('BEBAN POKOK PENJUALAN', '21', ['(7.000.000)', '(6.400.000)'], 'COST OF GOODS SOLD'),
    ('LABA BRUTO', '', ['3.000.000', '2.600.000'], 'GROSS PROFIT'),
    ('Beban penjualan', '22', ['(900.000)', '(800.000)'], 'Selling expenses'),
    ('Beban umum dan administrasi', '22', ['(800.000)', '(700.000)'], 'General and administrative expenses'),
    ('LABA USAHA', '', ['1.300.000', '1.100.000'], 'OPERATING INCOME'),
    ('Pendapatan keuangan', '', ['50.000', '40.000'], 'Finance income'),
    ('Beban keuangan', '23', ['(150.000)', '(140.000)'], 'Finance costs'),
    ('LABA SEBELUM PAJAK PENGHASILAN', '', ['1.200.000', '1.000.000'], 'PROFIT BEFORE INCOME TAX'),
    ('BEBAN PAJAK PENGHASILAN - NETO', '24', ['(300.000)', '(250.000)'], 'INCOME TAX EXPENSE - NET'),
    ('LABA TAHUN BERJALAN', '', ['900.000', '750.000'], 'PROFIT FOR THE YEAR'),
    ('Laba tahun berjalan yang dapat diatribusikan kepada:', '', [], 'Profit for the year attributable to:'),
    ('Pemilik entitas induk', '', ['850.000', '700.000'], 'Owners of the parent'),
    ('Kepentingan nonpengendali', '', ['50.000', '50.000'], 'Non-controlling interests'),
    ('LABA PER SAHAM DASAR (Rupiah penuh)', '25', ['85,00', '70,00'], 'BASIC EARNINGS PER SHARE (full amount)'),
])
page(['LAPORAN PERUBAHAN EKUITAS KONSOLIDASIAN'], [
    ('Laba tahun berjalan', '', ['850.000', '0', '0', '50.000', '900.000'], ''),
    ('Dividen tunai', '26', ['(350.000)', '0', '0', '0', '(350.000)'], ''),
], cols=('', 'Modal', 'Tambahan', 'Lain', 'NCI', 'Jumlah'))
T3 = ['PT CONTOH MAKMUR Tbk DAN ENTITAS ANAK', 'LAPORAN ARUS KAS KONSOLIDASIAN', 'UNTUK TAHUN YANG BERAKHIR PADA TANGGAL 31 DESEMBER 2025 DAN 2024', '(Disajikan dalam jutaan Rupiah)']
page(T3, [
    ('ARUS KAS DARI AKTIVITAS OPERASI', '', [], 'CASH FLOWS FROM OPERATING ACTIVITIES'),
    ('Penerimaan kas dari pelanggan', '', ['9.900.000', '8.900.000'], 'Cash receipts from customers'),
    ('Kas neto diperoleh dari aktivitas operasi', '', ['1.400.000', '1.100.000'], 'Net cash provided by operating activities'),
    ('ARUS KAS DARI AKTIVITAS INVESTASI', '', [], 'CASH FLOWS FROM INVESTING ACTIVITIES'),
    ('Perolehan aset tetap', '9', ['(1.100.000)', '(900.000)'], 'Acquisitions of fixed assets'),
    ('ARUS KAS DARI AKTIVITAS PENDANAAN', '', [], 'CASH FLOWS FROM FINANCING ACTIVITIES'),
    ('Pembayaran dividen', '26', ['(350.000)', '(300.000)'], 'Payment of dividends'),
])
c.save()
print(out)
