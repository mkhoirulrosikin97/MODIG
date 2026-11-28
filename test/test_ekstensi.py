# Uji ekstensi terhadap halaman tiruan form Srikandi (bukan situs aslinya). Butuh: pip install playwright && playwright install chromium
import base64, json, pathlib, unittest
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

AKAR = pathlib.Path(__file__).parent
URL = 'https://srikandi.arsip.go.id/pembuatan-naskah-keluar/registrasi-naskah-keluar'
PAKET = dict(nomor='SEK.3-BM.01.02-64', jenis='Surat Dinas', sifat='Segera', kode='BM.01.02', hal='Undangan Kegiatan Penelitian BMN TA 2027',
             ringkas='Undangan Kegiatan Penelitian BMN TA 2027', penandatangan='Hilda Mulyadin',
             tujuan=['Sekretaris Direktorat Jenderal Pelayanan dan Kepatuhan HAM', 'Kepala Pusat Pengembangan Sumber Daya Manusia HAM'],
             file=dict(nama='surat rapi.docx', b64=base64.b64encode(b'PK-contoh').decode()))


@unittest.skipUnless(sync_playwright, 'playwright tidak terpasang')
class Ekstensi(unittest.TestCase):
    def test_isi_form(self):
        with sync_playwright() as p:
            b = p.chromium.launch(); pg = b.new_page()
            pg.route('https://srikandi.arsip.go.id/**', lambda r: r.fulfill(body=(AKAR / 'fixture/srikandi_mock.html').read_text(), content_type='text/html'))
            pg.add_init_script("window.chrome={storage:{local:{get:(k,cb)=>cb({paket:%s}),set:()=>{},remove:(k,cb)=>cb&&cb()}}}" % json.dumps(PAKET))
            pg.goto(URL)
            pg.add_script_tag(path=str(AKAR.parent / 'ekstensi-srikandi/srikandi.js'))  # ekstensi asli berjalan di document_idle
            pg.wait_for_selector('#modig-isi', timeout=5000)
            self.assertTrue(pg.is_visible('#modig-pil'))
            self.assertEqual(pg.evaluate('window.__simpan'), False)
            pg.click('#modig-isi')
            pg.wait_for_function("document.querySelectorAll('#modig-log li').length >= 9", timeout=20000)
            log = pg.inner_text('#modig-log')
            vals = pg.evaluate("[...document.querySelectorAll('.sel .val')].map(e => e.textContent)")
            self.assertEqual(vals[0], 'Surat Dinas')                                     # Jenis (bukan 'Nota Dinas...')
            self.assertEqual(pg.eval_on_selector('select', 'e => e.options[e.selectedIndex].text'), 'Segera')
            self.assertEqual(vals[1], 'BM.01.02 - Penetapan Status BMN')                 # Klasifikasi cocok dengan kode
            self.assertEqual(pg.input_value('#nomor'), 'SEK.3-BM.01.02-64')
            self.assertEqual(pg.evaluate('window.__halState'), PAKET['hal'])             # event input sampai ke "state"
            self.assertEqual(pg.input_value('#ringkas'), PAKET['ringkas'])
            self.assertEqual(vals[2], '; '.join(PAKET['tujuan']))                         # dua tujuan, multi-pilih
            self.assertEqual(vals[3], 'Hilda Mulyadin - Kepala Biro Keuangan dan BMN')
            self.assertEqual(pg.inner_text('#cnt'), '1 file selected')
            self.assertEqual((pg.evaluate('window.__simpan'), pg.evaluate('window.__nomorDiambil')), (False, False))  # tidak menekan Simpan / Ambil Nomor
            self.assertNotIn('⚠', log)
            pg.click('#modig-diag')
            self.assertIn('Jenis Naskah', pg.input_value('#modig-log textarea'))
            b.close()


    def test_tombol_selalu_tampil_dan_bisa_tempel_data(self):
        with sync_playwright() as p:
            b = p.chromium.launch(); pg = b.new_page()
            pg.route('https://srikandi.arsip.go.id/**', lambda r: r.fulfill(body=(AKAR / 'fixture/srikandi_mock.html').read_text(), content_type='text/html'))
            pg.add_init_script("window.chrome={storage:{local:{get:(k,cb)=>cb({}),set:()=>{},remove:(k,cb)=>cb&&cb()}}}")  # belum ada data
            pg.goto(URL)
            pg.add_script_tag(path=str(AKAR.parent / 'ekstensi-srikandi/srikandi.js'))
            pg.wait_for_selector('#modig-pil')                                   # tombol tampil walau belum ada data
            self.assertFalse(pg.is_visible('#modig-panel'))
            pg.click('#modig-pil')
            self.assertIn('Belum ada data', pg.inner_text('#modig-panel'))
            pg.fill('#modig-tempel', json.dumps(PAKET))                          # tempel manual dari MODIG
            pg.wait_for_selector('#modig-isi')
            pg.click('#modig-isi')
            pg.wait_for_function("document.querySelectorAll('#modig-log li').length >= 9", timeout=20000)
            self.assertEqual(pg.input_value('#nomor'), 'SEK.3-BM.01.02-64')
            self.assertEqual(pg.evaluate('window.__simpan'), False)
            b.close()


if __name__ == '__main__':
    unittest.main()
