# Uji ekstensi terhadap halaman tiruan form Srikandi (bukan situs aslinya). Butuh: pip install playwright && playwright install chromium
import base64, json, pathlib, unittest
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

AKAR = pathlib.Path(__file__).parent
URL = 'https://srikandi.arsip.go.id/pembuatan-naskah-keluar/registrasi-naskah-keluar'
PAKET = dict(unit_kerja='Subbagian Tata Usaha Biro Keuangan dan BMN', verifikator=['Dian Oktafiani', 'Rendro Kusrianto'], tembusan=['Novita Ilmaris'],
             nomor='SEK.3-BM.01.02-64', jenis='Surat Dinas', sifat='Segera', kode='BM.01.02', hal='Undangan Kegiatan Penelitian BMN TA 2027',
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
            pg.wait_for_function("document.querySelectorAll('#modig-log li').length >= 14", timeout=90000)
            log = pg.inner_text('#modig-log')
            urut = [x.replace('✓ ', '').strip() for x in pg.locator('#modig-log li').all_inner_texts()]
            # urutan sama dengan urutan kolom di Srikandi
            self.assertEqual(urut, ['Dikirimkan melalui', 'Jenis Naskah', 'Sifat Naskah', 'Klasifikasi', 'Nomor Naskah', 'Hal', 'Isi Ringkas', 'File naskah',
                                    'Tujuan utama: ' + PAKET['tujuan'][0], 'Tujuan utama: ' + PAKET['tujuan'][1], 'Verifikator: Dian Oktafiani', 'Verifikator: Rendro Kusrianto',
                                    'Penandatangan', 'Tembusan: Novita Ilmaris'])
            vals = pg.evaluate("Object.fromEntries([...document.querySelectorAll('.sel')].map(e => [e.dataset.n, e.querySelector('.val').textContent]))")
            self.assertEqual(vals['unit'], 'staf Tata Usaha Biro Keuangan dan BMN - Subbagian Tata Usaha Biro Keuangan dan BMN')   # Dikirimkan melalui menurut penandatangan
            self.assertEqual(vals['jenis'], 'Surat Dinas')                              # Jenis (bukan 'Nota Dinas...')
            self.assertEqual(pg.eval_on_selector('select', 'e => e.options[e.selectedIndex].text'), 'Segera')
            self.assertEqual(vals['kode'], 'BM.01.02 - Penetapan Status BMN')            # Klasifikasi cocok dengan kode
            self.assertEqual(pg.input_value('#nomor'), 'SEK.3-BM.01.02-64')
            self.assertEqual(pg.evaluate('window.__halState'), PAKET['hal'])             # event input sampai ke "state"
            self.assertEqual(pg.input_value('#ringkas'), PAKET['ringkas'])
            # nama di surat memakai singkatan "HAM"; Srikandi memakai "Hak Asasi Manusia": harus tetap cocok, bukan pengecoh yang mirip
            self.assertEqual(vals['tujuan'], 'Sekretaris Direktorat Jenderal Pelayanan dan Kepatuhan Hak Asasi Manusia; Kepala Pusat Pengembangan Sumber Daya Manusia Hak Asasi Manusia')
            self.assertEqual(vals['ttd'], 'Hilda Mulyadin - Kepala Biro Keuangan dan BMN')
            self.assertEqual(vals['ver'], 'Dian Oktafiani - Kepala Subbagian Tata Usaha; Rendro Kusrianto - Kepala Bagian Pengelolaan BMN')
            self.assertEqual(vals['tembusan'], 'Novita Ilmaris - Sekretaris Jenderal')
            self.assertEqual(pg.inner_text('#cnt'), '1 file selected')
            self.assertEqual((pg.evaluate('window.__simpan'), pg.evaluate('window.__nomorDiambil')), (False, False))  # tidak menekan Simpan / Ambil Nomor
            self.assertNotIn('⚠', log)
            pg.click('#modig-diag')
            self.assertIn('Jenis Naskah', pg.input_value('#modig-log textarea'))
            b.close()


    def test_tujuan_yang_tidak_ada_dilaporkan_bukan_asal_pilih(self):
        paket = dict(PAKET, tujuan=['Kementerian Pertahanan Republik Indonesia'], verifikator=[], tembusan=[], file=None)
        with sync_playwright() as p:
            b = p.chromium.launch(); pg = b.new_page()
            pg.route('https://srikandi.arsip.go.id/**', lambda r: r.fulfill(body=(AKAR / 'fixture/srikandi_mock.html').read_text(), content_type='text/html'))
            pg.add_init_script("window.chrome={storage:{local:{get:(k,cb)=>cb({paket:%s}),set:()=>{},remove:(k,cb)=>cb&&cb()}}}" % json.dumps(paket))
            pg.goto(URL)
            pg.add_script_tag(path=str(AKAR.parent / 'ekstensi-srikandi/srikandi.js'))
            pg.wait_for_selector('#modig-isi'); pg.click('#modig-isi')
            pg.wait_for_function("document.querySelector('#modig-log').innerText.includes('Tujuan utama: Kementerian')", timeout=60000)
            self.assertIn('pilih manual', pg.inner_text('#modig-log'))
            self.assertEqual(pg.evaluate("document.querySelector('.sel[data-n=tujuan] .val').textContent"), 'Pilih Utama / Tujuan...')   # tidak ada yang dipilih sembarangan
            b.close()

    def test_label_tujuan_dua_ejaan(self):
        sepi = dict(PAKET, unit_kerja='', jenis='', sifat='', kode='', nomor='', hal='', ringkas='', penandatangan='', verifikator=[], tembusan=[], file=None, tujuan=[PAKET['tujuan'][0]])
        for ejaan in ('Tujuan Utama (Internal / Eksternal Srikandi) *', 'Utama (Internal / Eksternal Srikandi) *'):
            with sync_playwright() as p:
                b = p.chromium.launch(); pg = b.new_page()
                pg.route('https://srikandi.arsip.go.id/**', lambda r: r.fulfill(body=(AKAR / 'fixture/srikandi_mock.html').read_text(), content_type='text/html'))
                pg.add_init_script("window.chrome={storage:{local:{get:(k,cb)=>cb({paket:%s}),set:()=>{},remove:(k,cb)=>cb&&cb()}}}" % json.dumps(sepi))
                pg.goto(URL)
                pg.evaluate("t => document.getElementById('lbl-tujuan').textContent = t", ejaan)
                pg.add_script_tag(path=str(AKAR.parent / 'ekstensi-srikandi/srikandi.js'))
                pg.wait_for_selector('#modig-isi'); pg.click('#modig-isi')
                pg.wait_for_function("document.querySelector('#modig-log').innerText.includes('Tujuan utama:')", timeout=60000)
                self.assertEqual(pg.evaluate("document.querySelector('.sel[data-n=tujuan] .val').textContent"), 'Sekretaris Direktorat Jenderal Pelayanan dan Kepatuhan Hak Asasi Manusia', ejaan)
                b.close()

    def test_panel_menandai_isian_yang_kosong(self):
        kosong = dict(PAKET, penandatangan='', unit_kerja='', verifikator=[], tembusan=[])   # mis. penandatangan tidak terdeteksi
        with sync_playwright() as p:
            b = p.chromium.launch(); pg = b.new_page()
            pg.route('https://srikandi.arsip.go.id/**', lambda r: r.fulfill(body=(AKAR / 'fixture/srikandi_mock.html').read_text(), content_type='text/html'))
            pg.add_init_script("window.chrome={storage:{local:{get:(k,cb)=>cb({paket:%s}),set:()=>{},remove:(k,cb)=>cb&&cb()}}}" % json.dumps(kosong))
            pg.goto(URL)
            pg.add_script_tag(path=str(AKAR.parent / 'ekstensi-srikandi/srikandi.js'))
            pg.wait_for_selector('#modig-isi')
            teks = pg.inner_text('#modig-panel')
            for k in ('Dikirimkan melalui', 'Verifikator', 'Penandatangan', 'Tembusan'):
                self.assertRegex(teks, rf'{k}:\s*⚠ kosong')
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
            pg.wait_for_function("document.querySelectorAll('#modig-log li').length >= 14", timeout=60000)
            self.assertEqual(pg.input_value('#nomor'), 'SEK.3-BM.01.02-64')
            self.assertEqual(pg.evaluate('window.__simpan'), False)
            b.close()


if __name__ == '__main__':
    unittest.main()
