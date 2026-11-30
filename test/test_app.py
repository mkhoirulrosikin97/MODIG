# Uji alur aplikasi di browser: halaman asli + API tiruan + parser Python asli + jembatan ekstensi. Butuh playwright + chromium.
import base64, importlib.util, json, pathlib, unittest
from urllib.parse import urlparse, parse_qs
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

AKAR = pathlib.Path(__file__).parent
ROOT = AKAR.parent
spec = importlib.util.spec_from_file_location('tr', AKAR / 'test_rapikan.py'); TR = importlib.util.module_from_spec(spec); spec.loader.exec_module(TR)
R = TR.R

BARIS = dict(id=1, unit='BM', tgl_masuk='2026-11-20', tgl_surat='2026-11-20', jenis='Nota Dinas', kode='BM.01.02', nomor='SEK.3-BM.01.02-09/XI/2026', perihal='Uji',
             asal='BMN', penandatangan='KABIRO', tujuan='Sekretaris Jenderal', pengirim='Herma', tgl_kirim='2026-11-20', penerima='Srikandi', tgl_terima='2026-11-20',
             link=None, ket=None, arsip=None, status='Menunggu TTD', pengawas=False, administrator=False, pimti_pratama=False, pimti_madya=None, nomor_luar=False)
PANTAU = dict(total=1, rows=[dict(id=1, nomor=BARIS['nomor'], perihal='Uji', status='Menunggu TTD', tgl='2026-11-20', umur=8)])
INFO = dict(tahun=2026, klasifikasi=[dict(kode='BM', uraian='X'), dict(kode='BM.01.02', uraian='Penetapan')],
            ringkas=dict(total=1, selesai=0, rata_hari=None, belum_cek=1, menunggu=1), bulan=[dict(bulan=11, jenis='Nota Dinas', n=1, selesai=0)],
            belum_link=PANTAU, belum_arsip=PANTAU, tujuan=['Sekretaris Jenderal', 'Para Kabiro'])


@unittest.skipUnless(sync_playwright, 'playwright tidak terpasang')
class Aplikasi(unittest.TestCase):
    def buka(self, p):
        self.log, self.sikap = [], {'confirm': True}
        br = p.chromium.launch(); ctx = br.new_context(); pg = ctx.new_page()
        def dialog(d):
            d.accept('x') if d.type == 'prompt' else (d.accept() if d.type == 'alert' or self.sikap['confirm'] else d.dismiss())
        pg.on('dialog', dialog)

        def api(route):
            r = route.request; u = urlparse(r.url); q = parse_qs(u.query)
            self.log.append((r.method, u.path, q, r.post_data))
            if u.path == '/api/info': body = INFO
            elif u.path == '/api/rapikan':
                b = json.loads(r.post_data)
                if b.get('aksi') == 'baca': body = R.baca(base64.b64decode(b['file']))
                else:
                    hasil, lap = R.rapikan(base64.b64decode(b['file']), b['jenis'], b['nomor'], b['tgl_surat'])
                    body = dict(file=base64.b64encode(hasil).decode(), laporan=lap)
            elif u.path == '/api/surat' and r.method == 'GET': body = dict(nomor='SEK.3-BM.01.02-10/XI/2026') if 'preview' in q else dict(rows=[BARIS], total=1)
            elif u.path == '/api/surat' and r.method == 'POST': body = dict(BARIS, nomor=json.loads(r.post_data).get('nomor_manual') or 'SEK.3-BM.01.02-10/XI/2026')
            else: body = {}
            route.fulfill(body=json.dumps(body), content_type='application/json')

        pg.route('https://modig.test/api/**', api)
        pg.route('https://modig.test/', lambda r: r.fulfill(body=(ROOT / 'public/index.html').read_text(), content_type='text/html'))
        pg.route('https://modig.test/templates.json', lambda r: r.fulfill(body=(ROOT / 'public/templates.json').read_text(), content_type='application/json'))
        pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(body='window.Chart=class{constructor(){}destroy(){}};Chart.defaults={font:{}}', content_type='text/javascript'))
        pg.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        ctx.route('https://srikandi.arsip.go.id/**', lambda r: r.fulfill(body='<p>srikandi</p>', content_type='text/html'))
        pg.add_init_script("window.__paket=null;window.chrome={storage:{local:{set:(o,cb)=>{window.__paket=o.paket;cb&&cb()}}}}")
        pg.goto('https://modig.test/')
        pg.add_script_tag(path=str(ROOT / 'ekstensi-srikandi/app.js'))  # jembatan ekstensi
        return br, ctx, pg

    def posts(self, metode): return [json.loads(x[3]) for x in self.log if x[0] == metode and x[1] == '/api/surat' and x[3]]

    def test_dashboard_menu_dan_pantauan(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.wait_for_selector('.pantau')
            self.assertEqual(pg.locator('[data-v]').all_inner_texts(), ['▦ Dashboard', '🗄 Arsip', '📝 Rapikan Word', '📤 Isi Srikandi', '📚 Referensi & Template'])
            self.assertIn('Belum diunggah suratnya', pg.inner_text('#v'))
            pg.click('[data-lihat], .pantau .lnk')          # klik nomor di daftar pantauan -> Arsip tersaring
            pg.wait_for_selector('#tbl table')
            self.assertEqual(pg.input_value('#q'), BARIS['nomor'])
            br.close()

    def test_arsip_tanpa_kolom_no_dan_header(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table')
            heads = pg.locator('thead th').all_inner_texts()
            self.assertNotIn('NO', [h.upper() for h in heads])
            self.assertEqual(heads[0].upper(), 'IDENTITAS SURAT')
            self.assertEqual(pg.locator('#nb').inner_text(), '＋ Nomor Baru')
            self.assertEqual(pg.locator('#bk').count(), 1)
            self.assertEqual(pg.locator('[data-v=rapikan]').count(), 1)
            br.close()

    def test_backup_butuh_konfirmasi(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table')
            self.sikap['confirm'] = False
            pg.click('#bk'); pg.wait_for_timeout(300)
            self.assertFalse(any(x[1] == '/api/backup' for x in self.log))      # dibatalkan = tidak mengunduh
            br.close()

    def test_nomor_baru_dropdown_lainnya_dan_tanggal_hari_ini(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table'); pg.click('#nb'); pg.wait_for_selector('#f')
            hari = pg.evaluate("new Date().toLocaleDateString('en-CA')")
            for n in ('tgl_masuk', 'tgl_surat', 'tgl_kirim', 'tgl_terima'):
                self.assertEqual(pg.input_value(f'[name={n}]'), hari)                # tanggal kirim & terima terisi hari ini
            self.assertEqual(pg.eval_on_selector('[name=asal_s]', 'e => [...e.options].map(o => o.text)'), ['- pilih -', 'Keuangan', 'Pengelolaan BMN', 'Tata Usaha', 'Lainnya (ketik sendiri)'])
            self.assertIn('Kepala Subbagian Tata Usaha', pg.eval_on_selector('[name=ttd_s]', 'e => [...e.options].map(o => o.text)'))
            self.assertEqual(pg.eval_on_selector('[name=pengirim_s]', 'e => [...e.options].map(o => o.text).slice(1, 6)'),
                             ['Dian Oktafiani', 'Tri Nanda Mandala Putra', 'Hendri Suseno', 'Herma Yunita', 'Muhammad Khoirul Rosikin'])
            self.assertIn('Para Kabiro', pg.eval_on_selector('[name=tujuan_s]', 'e => [...e.options].map(o => o.text)'))
            self.assertFalse(pg.is_visible('[name=asal_t]'))
            pg.select_option('[name=asal_s]', '__lain'); self.assertTrue(pg.is_visible('[name=asal_t]'))   # Lainnya -> ketik manual
            pg.fill('[name=asal_t]', 'Biro SDM')
            pg.select_option('[name=ttd_s]', label='Kepala Biro')
            pg.select_option('[name=pengirim_s]', label='Herma Yunita')
            pg.fill('[name=kode]', 'BM.01.02'); pg.wait_for_function("document.querySelector('#nm').value.includes('SEK.3-BM.01.02-10')")
            pg.fill('[name=perihal]', 'Uji coba'); pg.click('[data-add=Srikandi]'); pg.click('[data-add=WhatsApp]'); pg.click('[data-add=Srikandi]')
            self.assertEqual(pg.input_value('[name=penerima]'), 'Srikandi, WhatsApp')
            pg.click('#simpan'); pg.wait_for_selector('.nomor')
            b = self.posts('POST')[0]
            self.assertEqual((b['asal'], b['penandatangan'], b['pengirim'], b['tujuan'], b['penerima'], b['nomor_manual']), ('Biro SDM', 'KABIRO', 'Herma Yunita', '', 'Srikandi, WhatsApp', ''))
            br.close()

    def test_nomor_luar_tidak_lewat_counter(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table'); pg.click('#nb'); pg.wait_for_selector('#f')
            pg.check('[name=mode][value=luar]')
            self.assertFalse(pg.is_visible('#nm')); self.assertTrue(pg.is_visible('[name=nomor_manual]'))
            pg.fill('[name=nomor_manual]', 'B-123/SJ/2026'); pg.fill('[name=kode]', 'BM.01.02'); pg.fill('[name=perihal]', 'Surat Sekjen')
            pg.select_option('[name=ttd_s]', label='Sekretaris Jenderal')
            pg.click('#simpan'); pg.wait_for_selector('.nomor')
            b = self.posts('POST')[0]
            self.assertEqual((b['nomor_manual'], b['penandatangan']), ('B-123/SJ/2026', 'SEKJEN'))
            self.assertIn('B-123/SJ/2026', pg.inner_text('.nomor'))
            br.close()

    def test_edit_dan_hapus_dengan_konfirmasi(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table')
            pg.click('#tbl button.lnk'); pg.wait_for_selector('#f')
            self.assertEqual(pg.eval_on_selector('[name=asal_s]', 'e => e.value'), 'BMN')            # nilai lama tampil di dropdown
            self.assertEqual(pg.eval_on_selector('[name=ttd_s]', 'e => e.value'), 'KABIRO')
            self.assertEqual(pg.eval_on_selector('[name=pengirim_s]', 'e => e.value'), '__lain')    # 'Herma' (data lama) = Lainnya
            self.assertEqual(pg.input_value('[name=pengirim_t]'), 'Herma')
            pg.fill('[name=link]', 'https://drive.google.com/file/d/abc/view')                       # link diisi -> status otomatis Selesai
            self.assertEqual(pg.input_value('[name=status]'), 'Selesai')
            self.sikap['confirm'] = False; pg.click('#hps'); pg.wait_for_timeout(300)
            self.assertFalse(any(x[0] == 'DELETE' for x in self.log))                                # batal = tidak dihapus
            self.sikap['confirm'] = True; pg.click('#hps'); pg.wait_for_timeout(500)
            self.assertTrue(any(x[0] == 'DELETE' and x[2].get('id') == ['1'] for x in self.log))
            br.close()

    def test_referensi_satu_menu_dengan_tombol_unduh(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=referensi]'); pg.wait_for_selector('.rt')
            self.assertEqual(pg.locator('.rt a.unduh').count(), 2 + 17)      # 2 referensi + 17 template, masing-masing punya tombol
            self.assertIn('Template Nota Dinas', pg.inner_text('#v'))
            br.close()

    def test_rapikan_nama_file_nomor_surat_hal(self):
        tmp = pathlib.Path('/tmp/uji-draf.docx'); tmp.write_bytes(TR.nota_dinas())
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=rapikan]'); pg.wait_for_selector('#rs option', state='attached')
            pg.set_input_files('#rf', str(tmp))
            with pg.expect_download() as dl:
                pg.click('#rgo')
            self.assertEqual(dl.value.suggested_filename, 'SEK.3-BM.01.02-09-XI-2026_Uji.docx')   # nomor surat_hal, garis miring jadi "-"
            pg.wait_for_selector('.lap li')
            self.assertIn('Nomor diisi', pg.inner_text('.lap'))
            br.close()

    def test_penandatangan_belum_terdeteksi_diperingatkan(self):
        tmp = pathlib.Path('/tmp/uji-tanpa-nama.docx')
        tmp.write_bytes(TR.nota_dinas(nama='Hormat kami, mohon bantuan Bapak agar segera ditindaklanjuti sebagaimana mestinya.'))
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=srikandi]'); pg.set_input_files('#sf', str(tmp)); pg.wait_for_selector('#skirim')
            self.assertIn('belum terdeteksi', pg.inner_text('#s_catatan'))
            self.assertEqual(pg.input_value('#s_unit'), '')
            pg.select_option('[name=s_ttd_s]', label='Hilda Mulyadin')                          # setelah dipilih, tiga kolom turunan terisi
            self.assertEqual((pg.input_value('#s_unit'), pg.input_value('#s_tembusan')), ('Subbagian Tata Usaha Biro Keuangan dan BMN', 'Novita Ilmaris'))
            br.close()

    def test_alur_isi_srikandi(self):
        tmp = pathlib.Path('/tmp/uji-surat.docx'); tmp.write_bytes(TR.surat_dinas())
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=srikandi]')
            pg.set_input_files('#sf', str(tmp))
            pg.wait_for_selector('#skirim')
            self.assertEqual((pg.input_value('#s_nomor'), pg.input_value('#s_kode'), pg.input_value('#s_sifat'), pg.input_value('#s_jenis')), ('SEK.3-BM.01.02-64', 'BM.01.02', 'Segera', 'Surat Dinas'))
            self.assertEqual(len(pg.input_value('#s_tujuan').split('\n')), 2)
            self.assertEqual(pg.eval_on_selector('[name=s_ttd_s]', 'e => [...e.options].map(o => o.text)'), ['- pilih -', 'Hilda Mulyadin', 'Novita Ilmaris (Sekretaris Jenderal)', 'Lainnya (ketik sendiri)'])
            ver = lambda: pg.eval_on_selector_all('[name=ver]:checked', 'e => e.map(x => x.value)')
            # Hilda + BM: Dian & Rendro, dikirim lewat Subbagian TU Biro, tembusan ke Novita
            self.assertEqual(pg.eval_on_selector('[name=s_ttd_s]', 'e => e.value'), 'Hilda Mulyadin')
            self.assertEqual((pg.input_value('#s_unit'), ver(), pg.input_value('#s_tembusan')), ('Subbagian Tata Usaha Biro Keuangan dan BMN', ['Dian Oktafiani', 'Rendro Kusrianto'], 'Novita Ilmaris'))
            pg.fill('#s_kode', 'KU.01.01')                                                     # Hilda + KU: Dian & Sigit
            self.assertEqual(ver(), ['Dian Oktafiani', 'Sigit Hidayat'])
            pg.select_option('[name=s_ttd_s]', label='Novita Ilmaris (Sekretaris Jenderal)')   # Sekjen: sama + Hilda, Staf TU Setjen, tanpa tembusan otomatis
            self.assertEqual((pg.input_value('#s_unit'), ver(), pg.input_value('#s_tembusan')), ('Staf Tata Usaha Setjen', ['Dian Oktafiani', 'Sigit Hidayat', 'Hilda Mulyadin'], ''))
            pg.fill('#s_kode', 'BM.01.02')
            self.assertEqual(ver(), ['Dian Oktafiani', 'Rendro Kusrianto', 'Hilda Mulyadin'])
            pg.select_option('[name=s_ttd_s]', label='Hilda Mulyadin')
            pg.fill('#s_ringkas', 'Ringkasan yang saya ubah')
            with ctx.expect_page() as baru:
                pg.click('#skirim')
            baru.value.wait_for_url('https://srikandi.arsip.go.id/**', timeout=5000)
            paket = pg.evaluate('window.__paket')
            self.assertEqual((paket['nomor'], paket['ringkas']), ('SEK.3-BM.01.02-64', 'Ringkasan yang saya ubah'))
            self.assertEqual((paket['penandatangan'], paket['unit_kerja'], paket['verifikator'], paket['tembusan']),
                             ('Hilda Mulyadin', 'Subbagian Tata Usaha Biro Keuangan dan BMN', ['Dian Oktafiani', 'Rendro Kusrianto'], ['Novita Ilmaris']))
            self.assertRegex(paket['file']['nama'], r'^[\w\- ]+\.docx$')   # tanpa titik/simbol selain ekstensi
            self.assertEqual(base64.b64decode(paket['file']['b64'])[:2], b'PK')
            br.close()


if __name__ == '__main__':
    unittest.main()
