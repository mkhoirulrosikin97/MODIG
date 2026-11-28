# Jalankan: python3 -m unittest discover -s test   (butuh: pip install python-docx)
import importlib.util, io, pathlib, unittest
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL
from docx.shared import Cm, Pt
from docx.enum.text import WD_TAB_ALIGNMENT

spec = importlib.util.spec_from_file_location('rapikan', pathlib.Path(__file__).parent.parent / 'api' / 'rapikan.py')
R = importlib.util.module_from_spec(spec); spec.loader.exec_module(R)

NAMA = 'Hilda Mulyadin'
BODY = ('Sehubungan dengan Surat Keputusan Menteri tentang penetapan status penggunaan barang milik negara berupa rumah negara, '
        'bersama ini kami mohon penandatanganan berita acara serah terima pengalihan status penggunaan sebagaimana terlampir.')


def contoh(nama=NAMA, tembusan=None, tabel=True, jabatan='Kepala Biro Keuangan dan Barang Milik Negara,'):
    d = Document()
    d.styles['Normal'].font.name, d.styles['Normal'].font.size = 'Calibri', Pt(12)
    d.styles['Normal'].paragraph_format.space_after = Pt(10)
    for t, bold in (('KEMENTERIAN HAK ASASI MANUSIA', 0), ('REPUBLIK INDONESIA', 0), ('SEKRETARIAT JENDERAL', 1)):
        p = d.add_paragraph(); p.alignment = AL.CENTER; p.add_run(t).bold = bool(bold)
    p = d.add_paragraph(); p.alignment = AL.CENTER; p.add_run('NOTA DINAS')
    if tabel:
        p = d.add_paragraph(); p.alignment = AL.CENTER; p.add_run('Nomor : ')
        t = d.add_table(rows=0, cols=3)
        for a, b in (('Yth', 'Sekretaris Jenderal'), ('Dari', 'Kepala Biro Keuangan dan Barang Milik Negara'), ('Hal', 'Permohonan Penandatanganan Berita Acara'), ('Lampiran', '1 (satu) Berkas'), ('Tanggal', '')):
            c = t.add_row().cells; c[0].text, c[1].text, c[2].text = a, ':', b
    else:  # versi bertab dalam satu paragraf
        p = d.add_paragraph(); p.alignment = AL.CENTER; p.add_run('Nomor : SEK.3-XX')
        d.add_paragraph('Yth\t:\tSekretaris Jenderal'); d.add_paragraph('Tanggal\t:\t1 Januari 2020')
    d.add_paragraph(BODY)
    d.add_paragraph('Demikian disampaikan, atas perhatian Bapak diucapkan terima kasih.')
    d.add_paragraph(jabatan)
    d.add_paragraph(''); d.add_paragraph('')
    d.add_paragraph(nama)
    if tembusan:
        d.add_paragraph('Tembusan:')
        for x in tembusan: d.add_paragraph(x)
    b = io.BytesIO(); d.save(b); return b.getvalue()


def jalankan(**kw):
    hasil, lap = R.rapikan(contoh(**kw), 'Nota Dinas', 'SEK.3-BM.03.01-85/XI/2026', '2026-11-26')
    return Document(io.BytesIO(hasil)), lap


def teks(d): return [p.text for p in d.paragraphs]


class Rapikan(unittest.TestCase):
    def test_margin_font_spasi_justify(self):
        d, _ = jalankan()
        s = d.sections[0]
        self.assertEqual(tuple(round(m.cm, 1) for m in (s.top_margin, s.bottom_margin, s.left_margin, s.right_margin)), (1.8, 1.8, 2.0, 2.0))  # Word menyimpan twip, jadi dibulatkan
        body = next(p for p in d.paragraphs if p.text == BODY)
        self.assertEqual(body.alignment, AL.JUSTIFY)
        self.assertEqual(body.paragraph_format.line_spacing, 1.2)
        self.assertEqual((body.paragraph_format.space_before.pt, body.paragraph_format.space_after.pt), (0, 0))
        for p in d.paragraphs:
            for r in p.runs:
                self.assertEqual((r.font.name, r.font.size.pt), ('Arial', 11))
        judul = next(p for p in d.paragraphs if p.text == 'NOTA DINAS')
        self.assertEqual(judul.alignment, AL.CENTER)  # yang rata tengah tidak diubah

    def test_nomor_dan_tanggal_tabel(self):
        d, lap = jalankan()
        self.assertIn('Nomor : SEK.3-BM.03.01-85/XI/2026', teks(d))
        self.assertEqual(d.tables[0].rows[-1].cells[2].text, '26 November 2026')
        self.assertEqual(d.tables[0].rows[-1].cells[1].text, ':')

    def test_nomor_dan_tanggal_bertab(self):
        d, _ = jalankan(tabel=False)
        self.assertIn('Nomor : SEK.3-BM.03.01-85/XI/2026', teks(d))
        self.assertIn('Tanggal\t:\t26 November 2026', teks(d))

    def test_blok_ttd(self):
        d, _ = jalankan()
        t = teks(d); i = t.index('Kepala Biro Keuangan dan Barang Milik Negara,'); n = t.index(NAMA)
        antara = t[i + 1:n]
        self.assertEqual(len(antara), 7)
        self.assertEqual(antara[3], '${ttd_pengirim}')
        self.assertEqual([x for x in antara if x != '${ttd_pengirim}'], [''] * 6)
        for k in range(i, n + 1):
            p = d.paragraphs[k]
            self.assertAlmostEqual(p.paragraph_format.left_indent.cm, 10.16, places=2)
            self.assertEqual(p.alignment, AL.LEFT)
        self.assertEqual(t[i - 1], '')  # ada baris kosong sebelum jabatan

    def test_tembusan_ditambah_untuk_hilda(self):
        d, _ = jalankan()
        t = teks(d); n = t.index(NAMA)
        self.assertEqual(t[n + 1:n + 4], ['', 'Tembusan:', 'Sekretaris Jenderal (sebagai laporan).'])

    def test_tanpa_tembusan_untuk_penandatangan_lain(self):
        d, _ = jalankan(nama='Budi Santoso')
        self.assertNotIn('Tembusan:', teks(d))

    def test_tembusan_sudah_ada_tidak_digandakan(self):
        d, lap = jalankan(tembusan=['Sekretaris Jenderal (sebagai laporan).'])
        self.assertEqual(teks(d).count('Sekretaris Jenderal (sebagai laporan).'), 1)
        self.assertTrue(any('sudah ada' in x for x in lap))

    def test_tembusan_lain_diperingatkan(self):
        d, lap = jalankan(tembusan=['Kepala Biro Hukum.'])
        self.assertTrue(any(x.startswith('PERIKSA') and 'Tembusan' in x for x in lap))

    def test_jenis_lain_ditolak(self):
        with self.assertRaises(R.Galat):
            R.rapikan(contoh(), 'Surat Keputusan', 'x', '2026-01-01')

    def test_bukan_docx(self):
        with self.assertRaises(R.Galat):
            R.rapikan(b'bukan docx', 'Nota Dinas', 'x', '2026-01-01')

    def test_idempoten(self):
        h1, _ = R.rapikan(contoh(), 'Nota Dinas', 'SEK.3-BM.03.01-85/XI/2026', '2026-11-26')
        h2, _ = R.rapikan(h1, 'Nota Dinas', 'SEK.3-BM.03.01-85/XI/2026', '2026-11-26')
        self.assertEqual(teks(Document(io.BytesIO(h1))), teks(Document(io.BytesIO(h2))))


def surat_dinas(nama=NAMA, nomor_lama='SEK.3-BM.01.02-64\t18 November 2026'):
    d = Document()
    d.styles['Normal'].font.name, d.styles['Normal'].font.size = 'Arial', Pt(12)
    for t, ukuran, bold in (('KEMENTERIAN HAK ASASI MANUSIA', 12, 0), ('SEKRETARIAT JENDERAL', 12, 1), ('Jalan H.R. Rasuna Said Kav. 4-5 Kuningan, Jakarta Selatan 12940', 9, 0)):
        p = d.add_paragraph(); p.alignment = AL.CENTER
        r = p.add_run(t); r.font.size, r.bold = Pt(ukuran), bool(bold)
    p = d.add_paragraph(); p.paragraph_format.tab_stops.add_tab_stop(Cm(3.5)); p.paragraph_format.tab_stops.add_tab_stop(Cm(17), WD_TAB_ALIGNMENT.RIGHT)
    p.add_run('Nomor\t: ' + nomor_lama)
    for t in ('Sifat\t: Segera', 'Lampiran\t: -', 'Hal\t: Undangan Kegiatan Penelitian Perubahan Rencana Kebutuhan BMN TA 2027', '', 'Yth.',
              '1.\tSekretaris Direktorat Jenderal Pelayanan dan Kepatuhan HAM', '2.\tKepala Pusat Pengembangan Sumber Daya Manusia HAM', 'di tempat'):
        d.add_paragraph(t)
    d.add_paragraph(BODY)
    d.add_paragraph('Demikian disampaikan, atas perhatian Bapak diucapkan terima kasih.')
    d.add_paragraph('Kepala Biro Keuangan dan Barang Milik Negara,'); d.add_paragraph(''); d.add_paragraph(nama)
    b = io.BytesIO(); d.save(b); return b.getvalue()


class SuratDinas(unittest.TestCase):
    def jalan(self, **kw):
        hasil, lap = R.rapikan(surat_dinas(**kw), 'Surat Dinas', 'SEK.3-BM.01.02-65', '2026-11-19')
        return Document(io.BytesIO(hasil)), lap

    def test_nomor_dan_tanggal_satu_baris(self):
        d, _ = self.jalan()
        self.assertIn('Nomor\t: SEK.3-BM.01.02-65\t19 November 2026', teks(d))

    def test_nomor_kosong_tetap_terisi(self):
        d, _ = self.jalan(nomor_lama='')
        self.assertIn('Nomor\t: SEK.3-BM.01.02-65\t19 November 2026', teks(d))

    def test_kop_tidak_berubah_isi_surat_dirapikan(self):
        d, lap = self.jalan()
        alamat = d.paragraphs[2].runs[0]
        self.assertEqual(alamat.font.size.pt, 9)       # kop dibiarkan
        self.assertEqual(d.paragraphs[0].alignment, AL.CENTER)
        body = next(p for p in d.paragraphs if p.text == BODY)
        self.assertEqual((body.alignment, body.runs[0].font.name, body.runs[0].font.size.pt), (AL.JUSTIFY, 'Arial', 11))
        self.assertTrue(any('Kop surat' in x for x in lap))

    def test_blok_ttd_dan_tembusan_sama(self):
        d, _ = self.jalan()
        t = teks(d)
        self.assertEqual(t[t.index(NAMA) + 1:t.index(NAMA) + 4], ['', 'Tembusan:', 'Sekretaris Jenderal (sebagai laporan).'])
        self.assertEqual(t[t.index('Kepala Biro Keuangan dan Barang Milik Negara,') + 4], '${ttd_pengirim}')


class Baca(unittest.TestCase):
    def test_surat_dinas(self):
        h = R.baca(surat_dinas())
        self.assertEqual((h['jenis'], h['nomor'], h['kode'], h['tanggal'], h['sifat'], h['lampiran']),
                         ('Surat Dinas', 'SEK.3-BM.01.02-64', 'BM.01.02', '2026-11-18', 'Segera', ''))
        self.assertEqual(h['hal'], 'Undangan Kegiatan Penelitian Perubahan Rencana Kebutuhan BMN TA 2027')
        self.assertEqual(h['tujuan'], ['Sekretaris Direktorat Jenderal Pelayanan dan Kepatuhan HAM', 'Kepala Pusat Pengembangan Sumber Daya Manusia HAM'])
        self.assertEqual((h['penandatangan'], h['jabatan']), (NAMA, 'Kepala Biro Keuangan dan Barang Milik Negara,'))
        self.assertEqual(h['peringatan'], [])

    def test_nota_dinas_dalam_tabel(self):
        hasil, _ = R.rapikan(contoh(), 'Nota Dinas', 'SEK.3-BM.03.01-85/XI/2026', '2026-11-26')
        h = R.baca(hasil)
        self.assertEqual((h['jenis'], h['nomor'], h['kode'], h['tanggal'], h['sifat']), ('Nota Dinas', 'SEK.3-BM.03.01-85/XI/2026', 'BM.03.01', '2026-11-26', 'Biasa'))
        self.assertEqual((h['hal'], h['tujuan'], h['penandatangan']), ('Permohonan Penandatanganan Berita Acara', ['Sekretaris Jenderal'], NAMA))

    def test_peringatan_bila_kosong(self):
        d = Document(); d.add_paragraph('Halo'); b = io.BytesIO(); d.save(b)
        self.assertTrue(R.baca(b.getvalue())['peringatan'])


if __name__ == '__main__':
    unittest.main()
