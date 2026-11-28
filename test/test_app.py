# Uji alur menu Isi Srikandi: halaman aplikasi (API ditiru) + parser Python asli + jembatan ekstensi. Butuh playwright + chromium.
import base64, importlib.util, json, pathlib, unittest
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

AKAR = pathlib.Path(__file__).parent
ROOT = AKAR.parent
spec = importlib.util.spec_from_file_location('tr', AKAR / 'test_rapikan.py'); TR = importlib.util.module_from_spec(spec); spec.loader.exec_module(TR)
R = TR.R


@unittest.skipUnless(sync_playwright, 'playwright tidak terpasang')
class Aplikasi(unittest.TestCase):
    def test_alur_isi_srikandi(self):
        docx = TR.surat_dinas()
        tmp = pathlib.Path('/tmp/uji-surat.docx'); tmp.write_bytes(docx)

        def api(route):
            u = route.request.url
            if '/api/info' in u:
                body = dict(tahun=2026, klasifikasi=[dict(kode='BM', uraian='X'), dict(kode='BM.01.02', uraian='Y')], ringkas=dict(total=0, selesai=0, rata_hari=None, proses=0, belum_cek=0, tanpa_link=0, menunggu=0), bulan=[], tertunda=[])
            elif '/api/rapikan' in u:
                b = json.loads(route.request.post_data)
                body = R.baca(base64.b64decode(b['file']))
            else:
                body = {}
            route.fulfill(body=json.dumps(body), content_type='application/json')

        with sync_playwright() as p:
            br = p.chromium.launch(); ctx = br.new_context(); pg = ctx.new_page()
            pg.on('dialog', lambda d: d.accept('x'))  # prompt password / alert
            pg.route('https://modig.test/api/**', api)
            pg.route('https://modig.test/', lambda r: r.fulfill(body=(ROOT / 'public/index.html').read_text(), content_type='text/html'))
            pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(body='window.Chart=class{constructor(){}destroy(){}};Chart.defaults={font:{}}', content_type='text/javascript'))
            pg.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
            ctx.route('https://srikandi.arsip.go.id/**', lambda r: r.fulfill(body='<p>srikandi</p>', content_type='text/html'))
            pg.add_init_script("window.__paket=null;window.chrome={storage:{local:{set:(o,cb)=>{window.__paket=o.paket;cb&&cb()}}}}")
            pg.goto('https://modig.test/')
            pg.add_script_tag(path=str(ROOT / 'ekstensi-srikandi/app.js'))  # jembatan ekstensi
            pg.click('[data-v=srikandi]')
            pg.set_input_files('#sf', str(tmp))
            pg.wait_for_selector('#skirim')
            self.assertEqual(pg.input_value('#s_nomor'), 'SEK.3-BM.01.02-64')
            self.assertEqual(pg.input_value('#s_kode'), 'BM.01.02')
            self.assertEqual(pg.input_value('#s_sifat'), 'Segera')
            self.assertEqual(pg.input_value('#s_jenis'), 'Surat Dinas')
            self.assertEqual(len(pg.input_value('#s_tujuan').split('\n')), 2)
            self.assertEqual(pg.input_value('#s_ttd'), TR.NAMA)
            pg.fill('#s_ringkas', 'Ringkasan yang saya ubah')
            with ctx.expect_page() as baru:
                pg.click('#skirim')
            tab = baru.value
            tab.wait_for_url('https://srikandi.arsip.go.id/**', timeout=5000)
            paket = pg.evaluate('window.__paket')
            self.assertEqual((paket['nomor'], paket['ringkas']), ('SEK.3-BM.01.02-64', 'Ringkasan yang saya ubah'))
            self.assertRegex(paket['file']['nama'], r'^[\w\- ]+\.docx$')   # tanpa titik/simbol selain ekstensi
            self.assertEqual(base64.b64decode(paket['file']['b64'])[:2], b'PK')
            br.close()


if __name__ == '__main__':
    unittest.main()
