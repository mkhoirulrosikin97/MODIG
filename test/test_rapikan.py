# Jalankan: python3 -m unittest discover -s test   (butuh: pip install python-docx)
import importlib.util, io, pathlib, unittest
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL, WD_TAB_ALIGNMENT
from docx.shared import Cm, Pt

spec = importlib.util.spec_from_file_location('rapikan', pathlib.Path(__file__).parent.parent / 'api' / 'rapikan.py')
R = importlib.util.module_from_spec(spec); spec.loader.exec_module(R)

NAMA = 'Hilda Mulyadin'
JAB = 'Kepala Biro Keuangan dan BMN,'
BODY = ('Sehubungan dengan Surat Keputusan Menteri tentang penetapan status penggunaan barang milik negara berupa rumah negara, '
        'bersama ini kami mohon penandatanganan berita acara serah terima pengalihan status penggunaan sebagaimana terlampir.')
PENUTUP = 'Demikian disampaikan, atas perhatian dan kerja samanya diucapkan terima kasih.'
NOMOR_ND, NOMOR_SD = 'SEK.3-BM.03.01-85/XI/2026', 'SEK.3-BM.01.02-65'


def simpan(d):
    b = io.BytesIO(); d.save(b); return b.getvalue()


def nota_dinas(nama=NAMA, tembusan=None, isi=BODY):
    d = Document()
    d.styles['Normal'].font.name, d.styles['Normal'].font.size = 'Calibri', Pt(12)
    d.styles['Normal'].paragraph_format.space_after = Pt(10)
    for t, bold in (('KEMENTERIAN HAK ASASI MANUSIA', 0), ('REPUBLIK INDONESIA', 0), ('SEKRETARIAT JENDERAL', 1), ('NOTA DINAS', 0)):
        p = d.add_paragraph(); p.alignment = AL.CENTER; p.add_run(t).bold = bool(bold)
    p = d.add_paragraph(); p.alignment = AL.CENTER; p.add_run('Nomor : ')
    t = d.add_table(rows=0, cols=3)
    for a, b in (('Yth', 'Sekretaris Jenderal'), ('Dari', 'Kepala Biro Keuangan dan Barang Milik Negara'), ('Hal', 'Permohonan Penandatanganan Berita Acara'), ('Lampiran', '1 (satu) Berkas'), ('Tanggal', '')):
        c = t.add_row().cells; c[0].text, c[1].text, c[2].text = a, ':', b
    d.add_paragraph(isi)
    d.add_paragraph(PENUTUP)
    d.add_paragraph(''); d.add_paragraph(nama)
    if tembusan:
        d.add_paragraph('')
        d.add_paragraph('Tembusan:')
        for x in tembusan: d.add_paragraph(x)
    return simpan(d)


def surat_dinas(nama=NAMA, nomor_lama='SEK.3-BM.01.02-64\t18 November 2026', kop=None, jabatan=JAB, isi=BODY):
    d = Document()
    d.styles['Normal'].font.name, d.styles['Normal'].font.size = 'Arial', Pt(12)
    for i, t in enumerate(kop or R.KOP_BAKU):
        p = d.add_paragraph(); p.alignment = AL.CENTER
        r = p.add_run(t); r.font.size, r.bold = Pt(9 if i >= 3 else 12), (i == 2)
    p = d.add_paragraph(); p.paragraph_format.tab_stops.add_tab_stop(Cm(3.5)); p.paragraph_format.tab_stops.add_tab_stop(Cm(17), WD_TAB_ALIGNMENT.RIGHT)
    p.add_run('Nomor\t: ' + nomor_lama)
    for t in ('Sifat\t: Segera', 'Lampiran\t: -', 'Hal\t: Undangan Kegiatan Penelitian Perubahan Rencana Kebutuhan BMN TA 2027', '', 'Yth.',
              '1.\tSekretaris Direktorat Jenderal Pelayanan dan Kepatuhan HAM', '2.\tKepala Pusat Pengembangan Sumber Daya Manusia HAM', 'di tempat'):
        d.add_paragraph(t)
    d.add_paragraph(isi)
    d.add_paragraph(PENUTUP)
    if jabatan: d.add_paragraph(jabatan)
    d.add_paragraph(''); d.add_paragraph(nama)
    return simpan(d)


def teks(d): return [p.text for p in d.paragraphs]
def buka(b): return Document(io.BytesIO(b))
def jalan(data, jenis, nomor=NOMOR_ND, tgl='2026-11-26'):
    hasil, lap = R.rapikan(data, jenis, nomor, tgl); return buka(hasil), lap
def merah(d): return [r.text for p in d.paragraphs for r in p.runs if r.font.color is not None and r.font.color.rgb is not None and str(r.font.color.rgb) == 'FF0000']


class NotaDinas(unittest.TestCase):
    def test_kertas_margin_font_spasi_justify(self):
        d, _ = jalan(nota_dinas(), 'Nota Dinas')
        s = d.sections[0]
        self.assertEqual((round(s.page_width.cm, 1), round(s.page_height.cm, 1)), (21.0, 29.7))
        self.assertEqual(tuple(round(m.cm, 1) for m in (s.top_margin, s.bottom_margin, s.left_margin, s.right_margin)), (1.8, 1.8, 2.0, 2.0))
        body = next(p for p in d.paragraphs if p.text == BODY)
        self.assertEqual((body.alignment, body.paragraph_format.line_spacing, body.paragraph_format.space_before.pt, body.paragraph_format.space_after.pt), (AL.JUSTIFY, 1.2, 0, 0))
        for p in d.paragraphs:
            for r in p.runs:
                self.assertEqual((r.font.name, r.font.size.pt), ('Arial', 11))
        self.assertEqual(next(p for p in d.paragraphs if p.text == 'NOTA DINAS').alignment, AL.CENTER)

    def test_nomor_tanggal(self):
        d, _ = jalan(nota_dinas(), 'Nota Dinas')
        self.assertIn('Nomor : ' + NOMOR_ND, teks(d))
        self.assertEqual(d.tables[0].rows[-1].cells[2].text, '26 November 2026')

    def test_blok_ttd_tanpa_jabatan(self):
        d, _ = jalan(nota_dinas(), 'Nota Dinas')
        t = teks(d); i = t.index(PENUTUP); n = t.index(NAMA)
        self.assertEqual(t[i + 1:n], ['', '', '', ' ' * 7 + '${ttd_pengirim}', '', ''])   # 3 kosong, kode (7 spasi), 2 kosong
        self.assertNotIn(R.ATURAN['Surat Dinas']['jabatan_baku'], t)                       # Nota Dinas tidak punya baris jabatan
        for p in d.paragraphs[i + 1:n + 1]:
            self.assertAlmostEqual(p.paragraph_format.left_indent.cm, 10.16, places=2)
            self.assertEqual(p.alignment, AL.LEFT)
        self.assertEqual(PENUTUP, t[i])                                                    # kalimat penutup tidak ikut tergeser
        self.assertNotEqual(d.paragraphs[i].paragraph_format.left_indent and round(d.paragraphs[i].paragraph_format.left_indent.cm, 1), 10.2)

    def test_tembusan_langsung_di_bawah_nama(self):
        d, _ = jalan(nota_dinas(), 'Nota Dinas')
        t = teks(d); n = t.index(NAMA)
        self.assertEqual(t[n + 1:n + 4], ['', 'Tembusan:', 'Sekretaris Jenderal (sebagai laporan).'])
        self.assertEqual(next(p for p in d.paragraphs if p.text == 'Tembusan:').alignment, AL.LEFT)

    def test_penandatangan_lain_tanpa_tembusan_otomatis(self):
        d, _ = jalan(nota_dinas(nama='Budi Santoso'), 'Nota Dinas')
        self.assertNotIn('Tembusan:', teks(d))

    def test_tiga_tembusan_tidak_dihapus(self):
        tem = ['1. Sekretaris Jenderal (sebagai laporan);', '2. Kepala Biro Hukum;', '3. Kepala Biro Umum.']
        d, lap = jalan(nota_dinas(tembusan=tem), 'Nota Dinas')
        t = teks(d); n = t.index(NAMA)
        self.assertEqual(t[n + 1:n + 6], ['', 'Tembusan:'] + tem)    # tepat satu baris kosong di atas Tembusan, isinya utuh
        self.assertFalse(any('ditambahkan' in x and 'Tembusan' in x for x in lap))

    def test_tembusan_tanpa_sekjen_ditandai_merah(self):
        d, lap = jalan(nota_dinas(tembusan=['1. Kepala Biro Hukum.']), 'Nota Dinas')
        self.assertIn('Tembusan:', merah(d))
        self.assertTrue(any(x.startswith('PERIKSA') and 'Tembusan' in x for x in lap))
        self.assertIn('1. Kepala Biro Hukum.', teks(d))

    def test_nama_tidak_ditemukan_tidak_merusak(self):
        data = nota_dinas(nama='Hormat kami, mohon bantuan Bapak agar segera ditindaklanjuti sebagaimana mestinya.')
        d, lap = jalan(data, 'Nota Dinas')
        self.assertTrue(any(x.startswith('PERIKSA: nama penandatangan') for x in lap))
        self.assertIn('Hormat kami, mohon bantuan Bapak agar segera ditindaklanjuti sebagaimana mestinya.', teks(d))


class SuratDinas(unittest.TestCase):
    def jalan(self, **kw):
        return jalan(surat_dinas(**kw), 'Surat Dinas', NOMOR_SD, '2026-11-19')

    def test_kertas_nomor_dan_tanggal_satu_baris(self):
        d, _ = self.jalan()
        self.assertEqual(round(d.sections[0].page_width.cm, 1), 21.0)
        self.assertIn('Nomor\t: SEK.3-BM.01.02-65\t19 November 2026', teks(d))

    def test_nomor_kosong_tetap_terisi(self):
        d, _ = self.jalan(nomor_lama='')
        self.assertIn('Nomor\t: SEK.3-BM.01.02-65\t19 November 2026', teks(d))

    def test_kop_format_tidak_berubah_dan_sesuai(self):
        d, lap = self.jalan()
        self.assertEqual(d.paragraphs[3].runs[0].font.size.pt, 9)
        self.assertIn('Kop surat sesuai', lap)
        body = next(p for p in d.paragraphs if p.text == BODY)
        self.assertEqual((body.alignment, body.runs[0].font.name, body.runs[0].font.size.pt), (AL.JUSTIFY, 'Arial', 11))

    def test_kop_salah_ditandai_merah_tidak_diubah(self):
        kop = list(R.KOP_BAKU); kop[1] = 'REPUBLIK INDONESA'; kop[3] = 'Jalan H.R. Rasuna Said Kav. 4-5 Kuningan Jakarta Selatan 12940'
        d, lap = self.jalan(kop=kop)
        self.assertEqual(teks(d)[1], 'REPUBLIK INDONESA')                 # isi tidak diperbaiki
        self.assertEqual(sorted(x for x in merah(d) if x.startswith(('REPUBLIK', 'Jalan')) and len(x) > 10), sorted(['REPUBLIK INDONESA', kop[3]]))
        self.assertEqual(len([x for x in lap if x.startswith('Kop ditandai merah')]), 2)

    def test_blok_ttd_dengan_jabatan(self):
        d, _ = self.jalan()
        t = teks(d); j = t.index(JAB); n = t.index(NAMA)
        self.assertEqual(t[j + 1:n], ['', '', ' ' * 7 + '${ttd_pengirim}', '', ''])
        self.assertEqual(t[n + 1:n + 3], ['Tembusan:', 'Sekretaris Jenderal (sebagai laporan).'])
        for p in d.paragraphs[j:n + 1]:
            self.assertAlmostEqual(p.paragraph_format.left_indent.cm, 10.16, places=2)

    def test_jabatan_hilang_ditambahkan_untuk_hilda(self):
        d, lap = self.jalan(jabatan=None)
        t = teks(d); self.assertEqual(t[t.index(NAMA) - 6], JAB)
        self.assertTrue(any('ditambahkan' in x and 'Jabatan' in x for x in lap))

    def test_jabatan_hilang_penandatangan_lain_hanya_diperingatkan(self):
        d, lap = self.jalan(jabatan=None, nama='Budi Santoso')
        self.assertNotIn(JAB, teks(d))
        self.assertTrue(any('jabatan penandatangan tidak ditemukan' in x for x in lap))


class SuratDinasKepalaTabel(unittest.TestCase):
    """Kepala surat berbentuk tabel [Nomor/Sifat/Lampiran/Hal | : | isi | tanggal], seperti contoh pengguna."""
    def dok(self):
        d = Document()
        for i, t in enumerate(R.KOP_BAKU):
            p = d.add_paragraph(); p.alignment = AL.CENTER; p.add_run(t)
        tb = d.add_table(rows=1, cols=4); c = tb.rows[0].cells
        def isi(sel, baris):
            sel.paragraphs[0].text = baris[0]
            for b in baris[1:]: sel.add_paragraph(b)
        isi(c[0], ['Nomor', 'Sifat', 'Lampiran', 'Hal']); isi(c[1], [':'] * 4)
        isi(c[2], ['SEK.3-BM.03.01-1', 'Segera', '-', 'Undangan Narasumber']); isi(c[3], ['   1 November 2026'])
        d.add_paragraph('Yth. Direktur')
        d.add_paragraph('Rujukan:', style='List Number')
        d.add_paragraph('Dasar hukum pertama;', style='List Number 2')
        d.add_paragraph(BODY); d.add_paragraph(PENUTUP)
        d.add_paragraph(JAB); d.add_paragraph(''); d.add_paragraph(NAMA)
        return simpan(d)

    def test_nomor_dan_tanggal_diisi_di_tabel(self):
        d, lap = jalan(self.dok(), 'Surat Dinas', 'SEK.3-BM.03.01-99', '2026-12-08')
        c = d.tables[0].rows[0].cells
        self.assertEqual(c[2].paragraphs[0].text, 'SEK.3-BM.03.01-99')
        self.assertEqual(c[2].paragraphs[3].text, 'Undangan Narasumber')     # baris lain di sel itu tidak tersentuh
        self.assertEqual(c[3].paragraphs[0].text.strip(), '8 Desember 2026')
        self.assertFalse(any('PERIKSA' in x and 'Nomor' in x for x in lap))

    def test_kop_hanya_paragraf_sebelum_tabel(self):
        _, lap = jalan(self.dok(), 'Surat Dinas', 'SEK.3-BM.03.01-99', '2026-12-08')
        self.assertTrue(any('6 paragraf di atas baris Nomor' in x for x in lap))

    def test_spasi_1_15_dan_jarak_6pt_hanya_penutup_dan_jabatan(self):
        d, _ = jalan(self.dok(), 'Surat Dinas', 'SEK.3-BM.03.01-99', '2026-12-08')
        p = {x.text: x for x in d.paragraphs}
        self.assertEqual(p[PENUTUP].paragraph_format.space_before.pt, 6)
        self.assertEqual(p[JAB].paragraph_format.space_before.pt, 6)
        self.assertEqual(p[BODY].paragraph_format.space_before.pt, 0)
        self.assertEqual(p[PENUTUP].paragraph_format.line_spacing, 1.2)

    def test_baca_kepala_tabel(self):
        r = R.baca(self.dok())
        self.assertEqual((r['nomor'], r['sifat'], r['hal'], r['tanggal']), ('SEK.3-BM.03.01-1', 'Segera', 'Undangan Narasumber', '2026-11-01'))


class SuratKeputusan(unittest.TestCase):
    JENIS = 'Surat Keputusan'

    def test_hanya_ukuran_kertas(self):
        data = nota_dinas()
        d, lap = jalan(data, self.JENIS)
        s = d.sections[0]
        self.assertEqual((round(s.page_width.inches, 2), round(s.page_height.inches, 2)), (8.5, 13.0))
        self.assertEqual(teks(d), teks(buka(data)))                            # isi tidak berubah
        self.assertEqual(buka(data).sections[0].top_margin, s.top_margin)       # margin tidak disentuh
        self.assertTrue(any('belum diberikan' in x for x in lap))


class SuratPerintah(SuratKeputusan):
    JENIS = 'Surat Perintah'  # aturan sama dengan Surat Keputusan: hanya ukuran kertas 8,5 x 13 inci

    def test_sama_di_kedua_versi(self):
        hasil, _ = R.rapikan(nota_dinas(), 'Surat Perintah', lengkap=False)
        self.assertEqual(round(buka(hasil).sections[0].page_height.inches, 1), 13.0)


class IsiTidakBerubah(unittest.TestCase):
    ASLI = 'Terimakasih atas  kerja samanya yang yang baik, silahkan dibaca diatas,mohon segera .'

    def test_typo_hanya_ditandai_merah(self):
        for data, jenis in ((nota_dinas(isi=self.ASLI), 'Nota Dinas'), (surat_dinas(isi=self.ASLI), 'Surat Dinas')):
            d, lap = jalan(data, jenis)
            self.assertIn(self.ASLI, teks(d))                                    # kalimat utuh, tidak diperbaiki
            m = merah(d)
            for harus in ('Terimakasih', '  ', 'yang yang', 'silahkan', 'diatas', ',', ' .'):
                self.assertIn(harus, m, harus)
            self.assertTrue(any('sebaiknya "terima kasih"' in x for x in lap))
            self.assertEqual(len(m), 7)                                          # hanya 7 potongan yang merah
            teks_merah = ''.join(m)
            for aman in ('samanya', 'kerja', 'baik', 'dibaca', 'Demikian'):         # kata yang benar tidak ikut merah
                self.assertNotIn(aman, teks_merah)

    def test_semua_paragraf_asli_tetap_ada(self):
        for data, jenis in ((nota_dinas(), 'Nota Dinas'), (surat_dinas(), 'Surat Dinas')):
            asli = [p.text for p in buka(data).paragraphs if p.text.strip() and not p.text.startswith('Nomor')]
            baru = teks(jalan(data, jenis)[0])
            for t in asli:
                self.assertIn(t, baru)

    def test_idempoten(self):
        for data, jenis in ((nota_dinas(), 'Nota Dinas'), (surat_dinas(), 'Surat Dinas')):
            h1, _ = R.rapikan(data, jenis, NOMOR_ND, '2026-11-26')
            h2, _ = R.rapikan(h1, jenis, NOMOR_ND, '2026-11-26')
            self.assertEqual(teks(buka(h1)), teks(buka(h2)))


class Umum(unittest.TestCase):
    def test_jenis_tanpa_aturan_ditolak(self):
        with self.assertRaises(R.Galat):
            R.rapikan(nota_dinas(), 'Memo', 'x', '2026-01-01')

    def test_bukan_docx(self):
        with self.assertRaises(R.Galat):
            R.rapikan(b'bukan docx', 'Nota Dinas', 'x', '2026-01-01')


class Baca(unittest.TestCase):
    def test_surat_dinas(self):
        h = R.baca(surat_dinas())
        self.assertEqual((h['jenis'], h['nomor'], h['kode'], h['tanggal'], h['sifat'], h['lampiran']), ('Surat Dinas', 'SEK.3-BM.01.02-64', 'BM.01.02', '2026-11-18', 'Segera', ''))
        self.assertEqual(h['hal'], 'Undangan Kegiatan Penelitian Perubahan Rencana Kebutuhan BMN TA 2027')
        self.assertEqual(h['tujuan'], ['Sekretaris Direktorat Jenderal Pelayanan dan Kepatuhan HAM', 'Kepala Pusat Pengembangan Sumber Daya Manusia HAM'])
        self.assertEqual((h['penandatangan'], h['jabatan']), (NAMA, JAB))
        self.assertEqual(h['peringatan'], [])

    def test_nota_dinas_setelah_dirapikan(self):
        hasil, _ = R.rapikan(nota_dinas(), 'Nota Dinas', NOMOR_ND, '2026-11-26')
        h = R.baca(hasil)
        self.assertEqual((h['jenis'], h['nomor'], h['kode'], h['tanggal'], h['sifat'], h['jabatan']), ('Nota Dinas', NOMOR_ND, 'BM.03.01', '2026-11-26', 'Biasa', ''))
        self.assertEqual((h['hal'], h['tujuan'], h['penandatangan']), ('Permohonan Penandatanganan Berita Acara', ['Sekretaris Jenderal'], NAMA))

    def test_penandatangan_dikenal_walau_bergelar(self):
        for nama, harus in (('Hilda Mulyadin, S.E., M.Si.', 'Hilda Mulyadin'), ('HILDA  MULYADIN', 'Hilda Mulyadin'), ('Novita Ilmaris', 'Novita Ilmaris')):
            self.assertEqual(R.baca(nota_dinas(nama=nama))['penandatangan'], harus, nama)
            self.assertEqual(R.baca(surat_dinas(nama=nama))['penandatangan'], harus, nama)

    def test_penandatangan_lain_tetap_terbaca_apa_adanya(self):
        self.assertEqual(R.baca(nota_dinas(nama='Budi Santoso'))['penandatangan'], 'Budi Santoso')

    def test_nama_bergelar_dirapikan_dan_tembusan_hilda(self):
        d, _ = jalan(nota_dinas(nama='Hilda Mulyadin, S.E., M.Si.'), 'Nota Dinas')
        t = teks(d); n = t.index('Hilda Mulyadin, S.E., M.Si.')
        self.assertEqual(t[n + 1:n + 4], ['', 'Tembusan:', 'Sekretaris Jenderal (sebagai laporan).'])

    def test_peringatan_bila_kosong(self):
        d = Document(); d.add_paragraph('Halo')
        self.assertTrue(R.baca(simpan(d))['peringatan'])


class VersiPimpinan(unittest.TestCase):
    """Versi untuk diajukan ke pimpinan: tanpa nomor, tanggal surat, dan kode ${ttd_pengirim}; format lain sama dengan versi lengkap."""
    def pimpinan(self, data, jenis):
        hasil, lap = R.rapikan(data, jenis, lengkap=False); return buka(hasil), lap

    def test_nota_dinas_tanpa_nomor_tanggal_dan_kode(self):
        d, lap = self.pimpinan(nota_dinas(), 'Nota Dinas')
        t = teks(d)
        self.assertIn('Nomor : ', t)                                                 # baris Nomor dibiarkan apa adanya (kosong)
        self.assertEqual(d.tables[0].rows[-1].cells[2].text, '')                     # Tanggal tetap kosong
        self.assertFalse(any('${' in x for x in t))                                  # tidak ada kode ttd
        self.assertFalse(any('Nomor diisi' in x or 'Tanggal diisi' in x for x in lap))
        self.assertTrue(any('Versi untuk pimpinan' in x for x in lap))

    def test_ruang_tanda_tangan_sama_dengan_versi_lengkap(self):
        lengkap, _ = jalan(nota_dinas(), 'Nota Dinas')
        pimp, _ = self.pimpinan(nota_dinas(), 'Nota Dinas')
        a, b = teks(lengkap), teks(pimp)
        self.assertEqual(len(a), len(b))                                             # jumlah baris sama, hanya baris kode yang kosong
        self.assertEqual(b[b.index(PENUTUP) + 1:b.index(NAMA)], [''] * 6)
        self.assertEqual(b[b.index(NAMA) + 1:b.index(NAMA) + 4], ['', 'Tembusan:', 'Sekretaris Jenderal (sebagai laporan).'])

    def test_kode_lama_di_draf_ikut_dibuang(self):
        data = nota_dinas()
        d0 = buka(data); n = next(p for p in d0.paragraphs if p.text == NAMA); n.insert_paragraph_before('${ttd_pengirim}')
        d, _ = self.pimpinan(simpan(d0), 'Nota Dinas')
        self.assertFalse(any('${' in x for x in teks(d)))

    def test_surat_dinas_tanpa_nomor_tanggal_kode_tapi_jabatan_tetap(self):
        d, _ = self.pimpinan(surat_dinas(), 'Surat Dinas')
        t = teks(d)
        self.assertIn('Nomor\t: SEK.3-BM.01.02-64\t18 November 2026', t)            # isi lama tidak disentuh
        self.assertFalse(any('${' in x for x in t))
        j = t.index(JAB); self.assertEqual(t[j + 1:t.index(NAMA)], [''] * 5)

    def test_kertas_font_margin_tetap_dirapikan(self):
        d, _ = self.pimpinan(nota_dinas(), 'Nota Dinas')
        self.assertEqual(round(d.sections[0].page_width.cm, 1), 21.0)
        self.assertAlmostEqual(d.sections[0].left_margin.cm, 2, places=1)

    def test_versi_lengkap_wajib_nomor_dan_tanggal(self):
        with self.assertRaises(R.Galat):
            R.rapikan(nota_dinas(), 'Nota Dinas', None, None)
        with self.assertRaises(R.Galat):
            R.rapikan(nota_dinas(), 'Nota Dinas', NOMOR_ND, '')

    def test_surat_keputusan_sama_di_kedua_versi(self):
        hasil, _ = R.rapikan(nota_dinas(), 'Surat Keputusan', lengkap=False)
        self.assertEqual(round(buka(hasil).sections[0].page_width.inches, 1), 8.5)   # hanya ukuran kertas, tanpa memerlukan nomor

SURAT_MASUK = [
    'KEMENTERIAN HAK ASASI MANUSIA', 'INSPEKTORAT JENDERAL', 'Jakarta, 2 Desember 2026', 'Nomor : SEK.5-KU.01.02-33/XII/2026', 'Sifat : Segera',
    'Lampiran : -', 'Hal : Rapat Sosialisasi Anti', 'Korupsi di Lingkungan Kementerian', 'Yth. Kepala Biro Keuangan dan BMN', 'di Jakarta',
    'Dengan hormat, sesuai Peraturan Nomor 1 Tahun 2024 kami mengundang Saudara.', 'Jakarta, 2 Desember 2026', 'Plt. Sekretaris Inspektorat Jenderal,',
    'Nama Pejabat', 'Tembusan:']


def surat_masuk_docx(baris=SURAT_MASUK):
    d = Document()
    for b in baris:
        d.add_paragraph(b)
    o = io.BytesIO(); d.save(o)
    return o.getvalue()


class SuratMasukBaca(unittest.TestCase):
    def cek(self, h):
        self.assertEqual(h['sifat'], ['Segera'])
        self.assertEqual(h['nomor_surat'], 'SEK.5-KU.01.02-33/XII/2026')
        self.assertEqual(h['tgl_surat'], '2026-12-02')
        self.assertEqual(h['asal'], 'Plt. Sekretaris Inspektorat Jenderal')
        self.assertEqual(h['perihal'], 'Rapat Sosialisasi Anti Korupsi di Lingkungan Kementerian')
        self.assertEqual(h['catatan'], [])

    def test_dari_word(self):
        self.cek(R.ekstrak_masuk(R.teks_surat(surat_masuk_docx())))

    def test_dari_pdf(self):
        try:
            from reportlab.pdfgen import canvas
        except ImportError:
            self.skipTest('reportlab tidak terpasang')
        o = io.BytesIO(); c = canvas.Canvas(o)
        for i, b in enumerate(SURAT_MASUK):
            c.drawString(60, 800 - i * 18, b)
        c.save()
        self.cek(R.ekstrak_masuk(R.teks_surat(o.getvalue())))

    def test_label_terpisah_dan_sifat_ganda(self):
        h = R.ekstrak_masuk('Nomor\n: B-12/SJ/2026\nSifat : Penting dan Rahasia\nHal\n: Undangan\nJakarta, 5 Januari 2027\nKepala Biro Umum,\nBudi')
        self.assertEqual((h['nomor_surat'], h['sifat'], h['perihal'], h['tgl_surat'], h['asal']),
                         ('B-12/SJ/2026', ['Penting', 'Rahasia'], 'Undangan', '2027-01-05', 'Kepala Biro Umum'))

    def test_atas_nama_dan_sangat_segera(self):
        h = R.ekstrak_masuk('Nomor : 1/2\nSifat : Sangat Segera\nJakarta, 1 Maret 2026\na.n. Menteri Hak Asasi Manusia\nSekretaris Jenderal,\nNama')
        self.assertEqual((h['sifat'], h['asal']), (['Segera'], 'a.n. Menteri Hak Asasi Manusia Sekretaris Jenderal'))

    def test_tanpa_sifat_dianggap_biasa_dan_dicatat(self):
        h = R.ekstrak_masuk('Nomor : 1/2\nHal : Uji\nJakarta, 1 Maret 2026')
        self.assertEqual(h['sifat'], ['Biasa'])
        self.assertTrue(any('Sifat' in x for x in h['catatan']))

    def test_scan_tanpa_teks_dan_format_tak_didukung(self):
        self.assertTrue(R.ekstrak_masuk('')['catatan'])
        with self.assertRaises(R.Galat):
            R.teks_surat(b'GIF89a....')


class Sesi(unittest.TestCase):
    # Vektor dari lib/auth.js (test/auth.test.js): password "rahasia-uji", exp 1000604800.
    TOKEN = '1000604800.82c0809381e163a8b2b5700b6596d7f77e2c231f78b8dcdca5ffe17d212af67c'

    def setUp(self):
        import os
        self.env = {k: os.environ.pop(k, None) for k in ('APP_PASSWORD', 'SESSION_SECRET')}
        os.environ['APP_PASSWORD'] = 'rahasia-uji'

    def tearDown(self):
        import os
        for k, v in self.env.items():
            os.environ.pop(k, None)
            if v is not None: os.environ[k] = v

    def test_token_dari_node_diterima_python(self):
        self.assertTrue(R.sesi_valid('a=1; modig_sesi=' + self.TOKEN + '; b=2', sekarang=1000600000))

    def test_kedaluwarsa_dipalsukan_dan_kosong_ditolak(self):
        self.assertFalse(R.sesi_valid('modig_sesi=' + self.TOKEN, sekarang=1000700000))             # lewat masa berlaku
        self.assertFalse(R.sesi_valid('modig_sesi=' + self.TOKEN.replace('1000604800', '2000604800'), sekarang=1000600000))
        self.assertFalse(R.sesi_valid('modig_sesi=abc') or R.sesi_valid('') or R.sesi_valid(None))

    def test_ganti_password_mencabut_sesi(self):
        import os
        os.environ['APP_PASSWORD'] = 'lain'
        self.assertFalse(R.sesi_valid('modig_sesi=' + self.TOKEN, sekarang=1000600000))


if __name__ == '__main__':
    unittest.main()
