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

ANAK = dict(id=2, unit='BM', tgl_masuk='2026-11-21', tgl_surat='2026-11-20', jenis='Nota Dinas', kode='BM.01.02', nomor=None, perihal='Penyampaian Laporan Coaching Clinic', asal='Biro Keuangan dan BMN',
            penandatangan='Sekretaris Jenderal', tujuan='Menteri', pengirim='', tgl_kirim=None, penerima='', tgl_terima=None, link=None, ket=None, arsip=None, status='Menunggu TTD',
            nomor_luar=True, lampiran=[], induk_id=1, pengawas=False, administrator=False, pimti_pratama=False, pimti_madya=None)
BARIS = dict(id=1, unit='BM', tgl_masuk='2026-11-20', tgl_surat='2026-11-20', jenis='Nota Dinas', kode='BM.01.02', nomor='SEK.3-BM.01.02-09/XI/2026', perihal='Uji',
             asal='BMN', penandatangan='KABIRO', tujuan='Sekretaris Jenderal', pengirim='Herma', tgl_kirim='2026-11-20', penerima='Srikandi', tgl_terima='2026-11-20',
             link=None, ket=None, arsip=None, status='Menunggu TTD', pengawas=False, administrator=False, pimti_pratama=False, pimti_madya=None, nomor_luar=False)
PANTAU = dict(total=1, rows=[dict(id=1, nomor=BARIS['nomor'], perihal='Uji', status='Menunggu TTD', tgl='2026-11-20', umur=8)])
INFO = dict(tahun=2026, klasifikasi=[dict(kode='BM', uraian='X'), dict(kode='BM.01.02', uraian='Penetapan')],
            ringkas=dict(total=1, selesai=0, rata_hari=None, belum_cek=1, menunggu=1), bulan=[dict(bulan=11, jenis='Nota Dinas', n=1, selesai=0)],
            belum_link=PANTAU, belum_arsip=PANTAU, belum_ttd=PANTAU, tujuan=['Sekretaris Jenderal', 'Para Kabiro', 'Kabiro A', 'Kabiro B'],
            grup_tujuan={'Para Kabiro': ['Para Kabiro', 'Kabiro A', 'Kabiro B']})


MENU = [('dashboard', 'Dashboard'), ('arsip', 'Arsip'), ('suratmasuk', 'Surat Masuk'), ('rapikan', 'Rapikan Word'), ('srikandi', 'Isi Srikandi'), ('referensi', 'Referensi & Template')]

AKSES_PENUH = dict(peran='admin', menu=[m[0] for m in MENU])


@unittest.skipUnless(sync_playwright, 'playwright tidak terpasang')
class Aplikasi(unittest.TestCase):
    def buka(self, p):
        self.log, self.masuk = [], True
        self.akses = dict(peran='admin', menu=[m[0] for m in MENU])
        self.pengguna = [dict(username='sari', nama='Sari Dewi', peran='pengguna', status='menunggu', menu=[], alasan='Staf TU', dibuat='2026-12-05', disetujui_oleh=None, disetujui_pada=None),
                         dict(username='andi', nama='Andi', peran='pengguna', status='aktif', menu=['arsip', 'rapikan'], alasan='', dibuat='2026-12-01', disetujui_oleh='bendahara', disetujui_pada='2026-12-02')]
        br = p.chromium.launch(); ctx = br.new_context(); pg = ctx.new_page()
        pg.on('dialog', lambda d: self.fail(f'dialog bawaan browser tidak boleh muncul: {d.type} {d.message}'))   # semua popup memakai tampilan sendiri

        def api(route):
            r = route.request; u = urlparse(r.url); q = parse_qs(u.query)
            self.log.append((r.method, u.path, q, r.post_data))
            if u.path == '/api/auth' and r.method == 'POST' and 'daftar' in (r.post_data or ''):
                self.mk_daftar = json.loads(r.post_data)
                if self.mk_daftar['username'] == 'dobel': return route.fulfill(status=409, body=json.dumps(dict(error='Username sudah dipakai')), content_type='application/json')
                body = dict(ok=True, pesan='Permintaan akses terkirim. Anda bisa masuk setelah admin menyetujui.')
            elif u.path == '/api/auth': body = dict(masuk=self.masuk, nama='budi', username='budi', **self.akses)
            elif u.path == '/api/pengguna' and r.method == 'POST': self.mk_akses = json.loads(r.post_data); body = dict(ok=True)
            elif u.path == '/api/pengguna': body = dict(saya='bendahara', menu=MENU, utama=dict(username='bendahara', nama='Bendahara'), rows=self.pengguna)
            elif u.path == '/api/info': body = INFO
            elif u.path == '/api/suratmasuk':
                if r.method == 'POST':
                    b = json.loads(r.post_data); tgl = b['tgl_diterima']; self.mk_post = b
                    romawi = 'I II III IV V VI VII VIII IX X XI XII'.split()[int(tgl[5:7]) - 1]
                    body = dict(b, id=2, tahun=int(tgl[:4]), no_indeks=int(b['no_indeks']), indeks=f"{b['no_indeks']}/SEK.3/{romawi}/{tgl[:4]}")
                elif r.method == 'PUT': self.mk_put = json.loads(r.post_data); body = dict(tujuan=self.mk_put['tujuan'])
                else: body = dict(tahun=2026, rows=[], saran=1467, ada_nomor=True, tahun_ada=[2026], judul=['LEMBAR DISPOSISI', 'KEPALA BIRO KEUANGAN DAN BMN'],
                                  pilihan=['Siapkan Bahan / Telaah / Jawaban', 'Jadwalkan'], tujuan=['Kabag Keuangan', 'Estorina Lambok D'], tujuan_bawaan=['Kabag Keuangan', 'Taufiq Hidayat'])
            elif u.path == '/api/rapikan':
                b = json.loads(r.post_data)
                if b.get('aksi') == 'baca': body = R.baca(base64.b64decode(b['file']))
                elif b.get('aksi') == 'baca_masuk': body = R.ekstrak_masuk(R.teks_surat(base64.b64decode(b['file'])))
                else:
                    hasil, lap = R.rapikan(base64.b64decode(b['file']), b['jenis'], b.get('nomor'), b.get('tgl_surat'), b.get('lengkap') is not False)
                    body = dict(file=base64.b64encode(hasil).decode(), laporan=lap)
            elif u.path == '/api/surat' and r.method == 'GET' and 'preview' not in q and getattr(self, 'dengan_turunan', False):
                induk = dict(BARIS, perihal='Permohonan Penandatanganan Penyampaian Laporan Coaching Clinic', turunan=[ANAK]); body = dict(rows=[induk], total=1)
            elif u.path == '/api/surat' and r.method == 'GET': body = dict(nomor='SEK.3-BM.01.02-10/XI/2026') if 'preview' in q else dict(rows=[BARIS], total=1)
            elif u.path == '/api/surat' and r.method == 'POST' and 'induk_id' in (r.post_data or ''):
                self.mk_turunan = json.loads(r.post_data); body = dict(ANAK, id=3, perihal=self.mk_turunan['perihal'])
            elif u.path == '/api/upload':
                b = json.loads(r.post_data); self.mk_upload = getattr(self, 'mk_upload', []) + [b]; n = len(self.mk_upload)
                nama = b['nama'] if b.get('lampiran') else 'SEK.3-BM.01.02-09XI2026_Uji.pdf'
                body = dict(url=f'https://upload.google.test/sesi{n}', folder='11 November / Nota Dinas & Surat Dinas', nama=nama)
            elif u.path == '/api/surat' and r.method == 'PATCH': self.mk_patch = getattr(self, 'mk_patch', []) + [json.loads(r.post_data)]; body = dict(BARIS, **json.loads(r.post_data))
            elif u.path == '/api/surat' and r.method == 'POST': body = dict(BARIS, nomor=json.loads(r.post_data).get('nomor_manual') or 'SEK.3-BM.01.02-10/XI/2026')
            else: body = {}
            route.fulfill(body=json.dumps(body), content_type='application/json')

        pg.route('https://modig.test/api/**', api)
        pg.route('https://modig.test/', lambda r: r.fulfill(body=(ROOT / 'public/index.html').read_text(), content_type='text/html'))
        pg.route('https://modig.test/templates.json', lambda r: r.fulfill(body=(ROOT / 'public/templates.json').read_text(), content_type='application/json'))
        pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(body='window.Chart=class{constructor(){}destroy(){}};Chart.defaults={font:{}}', content_type='text/javascript'))
        pg.route('https://cdn.jsdelivr.net/npm/docx-preview@**', lambda r: r.fulfill(body="window.docx={renderAsync:async(b,el)=>{window.__pv=b.size;el.innerHTML='<section class=\"docx\">PRATINJAU</section>'}}", content_type='text/javascript'))
        pg.route('https://cdn.jsdelivr.net/npm/jszip@**', lambda r: r.fulfill(body='window.JSZip=function(){}', content_type='text/javascript'))
        pg.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        cors = {'access-control-allow-origin': '*', 'access-control-allow-methods': 'PUT', 'access-control-allow-headers': '*'}
        def drive(rt):                                   # Google Drive tiruan: menerima isi file langsung dari browser
            if rt.request.method == 'OPTIONS': return rt.fulfill(status=204, headers=cors)
            n = rt.request.url.rsplit('sesi', 1)[1]; self.mk_dikirim = getattr(self, 'mk_dikirim', []) + [(n, len(rt.request.post_data_buffer or b''))]
            rt.fulfill(body=json.dumps(dict(id=f'id{n}', webViewLink=f'https://drive.google.com/file/d/id{n}/view')), content_type='application/json', headers=cors)
        pg.route('https://upload.google.test/**', drive)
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
            self.assertEqual(pg.locator('[data-v]').all_inner_texts(), ['▦ Dashboard', '🗄 Arsip', '📥 Surat Masuk', '📝 Rapikan Word', '📤 Isi Srikandi', '📚 Referensi & Template', '🔐 Hak Akses\n1'])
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
            pg.click('#bk'); pg.click('#k_batal'); pg.wait_for_timeout(300)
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
            self.assertEqual(pg.eval_on_selector_all('.tj-list input', 'e => e.map(c => c.value)'), ['Sekretaris Jenderal', 'Para Kabiro', 'Kabiro A', 'Kabiro B'])
            pg.click('[data-grup="Para Kabiro"]')                                        # klik grup -> semua anggotanya tercentang
            self.assertEqual(pg.eval_on_selector_all('.tj-list input:checked', 'e => e.map(c => c.value)'), ['Para Kabiro', 'Kabiro A', 'Kabiro B'])
            pg.click('[data-grup="Para Kabiro"]'); self.assertEqual(pg.locator('.tj-list input:checked').count(), 0)   # klik lagi = batal
            pg.check('.tj-list input[value="Kabiro A"]'); pg.fill('[name=tujuan_lain]', 'Pihak Luar')
            self.assertFalse(pg.is_visible('[name=asal_t]'))
            pg.select_option('[name=asal_s]', '__lain'); self.assertTrue(pg.is_visible('[name=asal_t]'))   # Lainnya -> ketik manual
            pg.fill('[name=asal_t]', 'Biro SDM')
            pg.select_option('[name=ttd_s]', label='Kepala Biro')
            pg.select_option('[name=pengirim_s]', label='Herma Yunita')
            pg.fill('[name=kode]', 'BM.01.02'); pg.wait_for_function("document.querySelector('#nm').value.includes('SEK.3-BM.01.02-10')")
            pg.fill('[name=perihal]', 'Uji coba'); pg.click('[data-add=Srikandi]'); pg.click('[data-add=WhatsApp]'); pg.click('[data-add=Srikandi]')
            self.assertEqual(pg.input_value('[name=penerima]'), 'Srikandi, WhatsApp')
            pg.click('#simpan'); pg.wait_for_selector('.nomor')
            self.assertIn('Berhasil tersimpan', pg.inner_text('.notif'))                # terlihat walau dialog modal masih terbuka
            self.assertTrue(pg.locator('.notif').is_visible())
            b = self.posts('POST')[0]
            self.assertEqual((b['asal'], b['penandatangan'], b['pengirim'], b['tujuan'], b['penerima'], b['nomor_manual']), ('Biro SDM', 'KABIRO', 'Herma Yunita', 'Kabiro A\nPihak Luar', 'Srikandi, WhatsApp', ''))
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
            self.assertEqual(pg.eval_on_selector('[name=status]', 'e => [...e.options].map(o => o.text)'), ['Menunggu TTD', 'Terkirim', 'Ditolak', 'Batal'])
            pg.fill('[name=link]', 'https://drive.google.com/file/d/abc/view')                       # status tidak lagi berubah otomatis
            self.assertEqual(pg.input_value('[name=status]'), 'Menunggu TTD')
            pg.click('#hps'); self.assertIn('Hapus surat ini?', pg.inner_text('#konfirm'))            # popup persetujuan (bukan confirm bawaan)
            pg.click('#k_batal'); pg.wait_for_timeout(300)
            self.assertFalse(any(x[0] == 'DELETE' for x in self.log))                                # batal = tidak dihapus
            pg.click('#hps'); pg.click('#k_ya'); pg.wait_for_selector('.notif')
            self.assertTrue(any(x[0] == 'DELETE' and x[2].get('id') == ['1'] for x in self.log))
            self.assertIn('Berhasil dihapus', pg.inner_text('.notif'))
            br.close()

    def test_ubah_menampilkan_berhasil_terupdate(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table'); pg.click('#tbl button.lnk'); pg.wait_for_selector('#f')
            pg.click('#simpan'); pg.wait_for_selector('.notif')
            self.assertIn('Berhasil terupdate', pg.inner_text('.notif'))
            self.assertTrue(any(x[0] == 'PATCH' for x in self.log))
            br.close()

    def test_nomor_baru_pengirim_terisi_dari_akun_login_dan_tata_letak(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#nb')
            pg.click('#nb'); pg.wait_for_selector('#f')
            self.assertEqual(pg.eval_on_selector('[name=pengirim_s]', 'e => e.value'), '__lain')    # akun "budi" tidak ada di daftar -> Lainnya, nama login terisi
            self.assertEqual(pg.input_value('[name=pengirim_t]'), 'budi')
            self.assertGreater(pg.eval_on_selector('[name=pengirim_s]', 'e => e.options.length'), 3)   # dropdown tetap ada
            pg.click('[data-tutup]')
            pg.evaluate("namaLogin = 'herma'"); pg.click('#nb'); pg.wait_for_selector('#f')
            self.assertEqual(pg.eval_on_selector('[name=pengirim_s]', 'e => e.value'), 'Herma Yunita')   # cocok dengan pilihan
            # pasangan yang harus sejajar (satu baris = y sama)
            y = lambda sel: round(pg.eval_on_selector(sel, 'e => e.closest("#f .fg > div").getBoundingClientRect().top'))
            for a, b in (('[name=tgl_masuk]', '[name=tgl_surat]'), ('[name=jenis]', '[name=asal_s]'), ('[name=kode]', '#nm'),
                         ('[name=ttd_s]', '[name=pengirim_s]'), ('[name=tgl_kirim]', '[name=tgl_terima]')):
                self.assertEqual(y(a), y(b), (a, b))
            self.assertLess(y('[name=tgl_surat]'), y('[name=perihal]')); self.assertLess(y('[name=perihal]'), y('[name=ttd_s]'))
            self.assertLess(y('[name=ttd_s]'), y('[name=tujuan_lain]')); self.assertLess(y('[name=tujuan_lain]'), y('[name=penerima]'))   # tujuan satu baris penuh di bawah ttd
            br.close()

    def test_login_halaman_bukan_popup_dan_logout(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.wait_for_selector('.pantau'); self.assertFalse(pg.is_visible('#login'))     # sudah masuk: langsung dashboard
            pg.click('#pbtn'); self.assertTrue(pg.is_visible('#keluar')); pg.click('#keluar'); pg.wait_for_selector('#login', state='visible')   # Keluar ada di menu profil navbar
            self.assertFalse(pg.is_visible('.app')); self.assertEqual(pg.inner_html('#v'), '')   # data tidak tersisa di layar
            self.assertTrue(any(x[0] == 'POST' and x[1] == '/api/auth' and json.loads(x[3]).get('aksi') == 'keluar' for x in self.log))
            br.close()

    def test_login_belum_masuk_dan_password_salah(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p); br.close()
            self.masuk = False; self.log = []
            br = p.chromium.launch(); pg = br.new_page()
            pg.on('dialog', lambda d: self.fail('tidak boleh ada prompt bawaan'))
            def api(route):
                r = route.request
                if r.method == 'POST':
                    self.kirim = getattr(self, 'kirim', []) + [r.post_data]
                    ok = json.loads(r.post_data).get('password') == 'benar'; self.masuk = self.masuk or ok
                    return route.fulfill(status=200 if ok else 401, body=json.dumps(dict(ok=True, nama='admin', **AKSES_PENUH) if ok else {'error': 'Username atau password salah'}), content_type='application/json')
                route.fulfill(body=json.dumps(dict(masuk=self.masuk, nama='admin', **AKSES_PENUH) if r.url.endswith('/api/auth') else INFO), content_type='application/json')
            pg.route('https://modig.test/api/**', api)
            pg.route('https://modig.test/', lambda r: r.fulfill(body=(ROOT / 'public/index.html').read_text(), content_type='text/html'))
            pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(body='window.Chart=class{constructor(){}destroy(){}};Chart.defaults={font:{}}', content_type='text/javascript'))
            pg.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
            pg.goto('https://modig.test/'); pg.wait_for_selector('#l_pw', state='visible')
            self.assertFalse(pg.is_visible('.app'))
            self.assertEqual(pg.get_attribute('#l_user', 'autocomplete'), 'username'); self.assertEqual(pg.get_attribute('#l_pw', 'autocomplete'), 'current-password')   # supaya bisa autofill
            pg.fill('#l_user', 'admin'); pg.fill('#l_pw', 'salah'); pg.click('#l_go'); pg.wait_for_function("document.querySelector('#l_msg').textContent.includes('salah')")
            self.assertFalse(pg.is_visible('.app'))
            pg.fill('#l_pw', 'benar'); pg.click('#l_go'); pg.wait_for_selector('.pantau')
            self.assertFalse(pg.is_visible('#login'))
            self.assertEqual(pg.inner_text('#pn'), 'admin'); self.assertEqual(pg.inner_text('#av'), 'A')   # profil di navbar
            self.assertEqual(json.loads(self.kirim[-1])['username'], 'admin')
            br.close()

    def test_dashboard_tidak_bisa_digeser_ke_kanan(self):
        # Grafik tiruan dibuat sangat lebar (seperti Chart.js yang mengukur ulang); halaman tetap harus pas di layar, di HP maupun desktop.
        lebar = "window.Chart=class{constructor(c){c.width=2400;c.style.width='2400px'}destroy(){}};Chart.defaults={font:{}}"
        for w, h in ((390, 800), (360, 700), (820, 900), (1280, 800)):
            with sync_playwright() as p:
                br, ctx, pg = self.buka(p)
                pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(body=lebar, content_type='text/javascript'))
                pg.set_viewport_size({'width': w, 'height': h}); pg.reload()
                pg.add_script_tag(path=str(ROOT / 'ekstensi-srikandi/app.js')); pg.wait_for_selector('.pantau')
                self.assertEqual(pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), True, f'lebar {w}px bisa digeser kanan')
                pg.set_viewport_size({'width': w + 150, 'height': h}); pg.set_viewport_size({'width': w, 'height': h})   # dibesarkan lalu dikecilkan
                self.assertEqual(pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), True)
                br.close()

    def test_arsip_di_hp_tidak_bisa_digeser_kanan(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.set_viewport_size({'width': 390, 'height': 800})
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table')
            self.assertTrue(pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            br.close()

    def test_referensi_satu_menu_dengan_tombol_unduh(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=referensi]'); pg.wait_for_selector('.rf-grid')
            self.assertEqual(pg.locator('.rf-card a.unduh').count(), 2 + 17)      # 2 referensi + 17 template, masing-masing satu kartu dengan tombol
            self.assertIn('Nota Dinas', pg.inner_text('#v'))
            ys = pg.eval_on_selector_all('.rf-grid:not(.besar) .rf-card', 'e => [...new Set(e.map(c => Math.round(c.getBoundingClientRect().top)))].length')
            self.assertLess(ys, 9)                                    # kartu tersusun berdampingan (banyak kolom), bukan memanjang ke bawah
            br.close()

    def test_popup_nomor_baru_dan_ubah_lebar(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table'); pg.click('#nb'); pg.wait_for_selector('#f')
            self.assertGreater(pg.eval_on_selector('#dlg', 'e => e.getBoundingClientRect().width'), 900)    # sebelumnya maksimal 640
            br.close()

    def test_surat_masuk_baca_buat_dan_pratinjau_disposisi(self):
        import tempfile
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=suratmasuk]'); pg.wait_for_selector('#smf')
            hari = pg.evaluate("new Date().toLocaleDateString('en-CA')")
            self.assertEqual(pg.input_value('[name=tgl_diterima]'), hari)                # tanggal diterima otomatis hari ini
            self.assertEqual(pg.input_value('[name=no_indeks]'), '1467')                 # nomor indeks otomatis berikutnya
            pg.fill('[name=tgl_diterima]', '2026-11-20')
            self.assertEqual(pg.inner_text('#sm_idx'), '1467/SEK.3/XI/2026')             # bulan romawi, tahun sesuai tanggal diterima
            f = pathlib.Path(tempfile.mkdtemp()) / 'surat.docx'; f.write_bytes(TR.surat_masuk_docx())
            pg.set_input_files('#sm_f', str(f)); pg.click('#sm_baca'); pg.wait_for_function("document.querySelector('[name=perihal]').value !== ''")
            self.assertEqual(pg.eval_on_selector_all('[name=sifat]:checked', 'e => e.map(c => c.value)'), ['Segera'])
            self.assertEqual(pg.input_value('[name=nomor_surat]'), 'SEK.5-KU.01.02-33/XII/2026')
            self.assertEqual(pg.input_value('[name=tgl_surat]'), '2026-12-02')
            self.assertEqual(pg.input_value('[name=asal]'), 'Plt. Sekretaris Inspektorat Jenderal')
            self.assertEqual(pg.input_value('[name=perihal]'), 'Rapat Sosialisasi Anti Korupsi di Lingkungan Kementerian')
            pg.click('#sm_go'); pg.wait_for_selector('#dispo[open] #dp_fr')              # tidak ada unduhan, langsung pratinjau
            self.assertEqual(self.mk_post['sifat'], ['Segera'])
            fr = pg.frame_locator('#dp_fr')
            fr.locator('.hal').wait_for()
            teks = fr.locator('body').inner_text()
            for x in ('1467/SEK.3/XI/2026', '20 November 2026', '02 Desember 2026', 'SEK.5-KU.01.02-33/XII/2026', 'Plt. Sekretaris Inspektorat Jenderal',
                      'Rapat Sosialisasi Anti Korupsi di Lingkungan Kementerian', 'Kabag Keuangan', 'Estorina Lambok D', 'Jadwalkan', 'KEPALA BIRO KEUANGAN DAN BMN'):
                self.assertIn(x, teks)
            self.assertEqual(fr.locator('.kt:has-text("\u2713")').count(), 1)              # hanya "Segera" yang tercentang
            self.assertEqual(fr.locator('[contenteditable]').count(), 3)                  # dua nama + baris bertitik bisa diketik ulang
            br.close()

    def test_dialog_disposisi_surat_masuk_centang_dan_link(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=suratmasuk]'); pg.wait_for_selector('#smf')
            pg.evaluate("""() => dispoMasuk({id: 5, indeks: '1/SEK.3/XII/2026', nomor_surat: 'B-1', asal: 'Sekjen', disposisi: ['Kabag Keuangan', 'Tamu Lain'], link: 'https://d.example/1', link_dispo: null, tgl_dispo: null},
                {tujuan: ['Kabag Keuangan', 'Estorina Lambok D']}, () => {})""")
            pg.wait_for_selector('#dlg[open] #dm_nama')
            self.assertEqual(pg.eval_on_selector_all('#dm_nama :checked', 'e => e.map(c => c.value)'), ['Kabag Keuangan', 'Tamu Lain'])   # yang sudah didisposisi tercentang, nama di luar daftar tetap tampil
            self.assertEqual(pg.eval_on_selector_all('#dm_nama input', 'e => e.length'), 3)
            self.assertIn('Surat', pg.inner_text('#dm_link')); self.assertIn('lembar disposisi belum diunggah', pg.inner_text('#dm_link'))
            self.assertEqual(pg.locator('#dm_up_surat').count(), 0)                    # surat sudah ada, tombol "unggah sebagai surat" tidak perlu
            self.assertEqual(pg.input_value('[name=tgl_dispo]'), pg.evaluate("new Date().toLocaleDateString('en-CA')"))
            br.close()

    def test_lembar_disposisi_3_per_4_a4_di_kiri_atas_satu_halaman(self):
        import tempfile
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=suratmasuk]'); pg.wait_for_selector('#smf')
            html = pg.evaluate("""() => lembarDisposisi({indeks: '1/SEK.3/XII/2026', tgl_diterima: '2026-12-01', sifat: ['Biasa'], nomor_surat: 'X', tgl_surat: '2026-12-02', asal: 'Y', perihal: 'Z'},
              {judul: ['LEMBAR DISPOSISI', 'KEPALA BIRO'], pilihan: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'], tujuan: Array.from({length: 12}, (_, i) => 'Nama ' + i)})""")
            h = ctx.new_page(); h.set_content(html)
            kotak = h.evaluate('''() => { const r = document.querySelector('.lb').getBoundingClientRect(), k = document.querySelector('.hal').getBoundingClientRect(); return [r.left - k.left, r.top - k.top, r.width, r.height]; }''')
            mm = 96 / 25.4
            self.assertAlmostEqual(kotak[0] / mm, 6.35, delta=.1)      # margin kiri 0,25"
            self.assertAlmostEqual(kotak[1] / mm, 10.4, delta=.1)       # margin atas 0,41"
            self.assertAlmostEqual(kotak[2] / mm, 157.5, delta=.2)     # 3/4 lebar A4
            self.assertLess(kotak[3] / mm + 10.4, 297)                 # tinggi muat di kertas, bahkan dengan 12 nama
            pdf = pathlib.Path(tempfile.mkdtemp()) / 'd.pdf'; h.pdf(path=str(pdf), prefer_css_page_size=True)
            from pypdf import PdfReader
            r = PdfReader(str(pdf)); self.assertEqual(len(r.pages), 1)                       # selalu satu lembar
            self.assertAlmostEqual(float(r.pages[0].mediabox.width) / 72 * 25.4, 210, delta=1)
            br.close()

    def test_atur_daftar_tujuan_disposisi(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=suratmasuk]'); pg.wait_for_selector('#smf')
            pg.click('#sm_tj'); pg.wait_for_selector('#tj_rows input')
            self.assertEqual(pg.eval_on_selector_all('#tj_rows input', 'e => e.map(i => i.value)'), ['Kabag Keuangan', 'Estorina Lambok D'])
            pg.fill('#tj_rows .tj-row:nth-child(2) input', '  Nama   Baru ')                # ganti nama (pergantian pegawai)
            pg.click('#tj_add'); pg.fill('#tj_rows .tj-row:nth-child(3) input', 'Tambahan')
            pg.click('#tj_rows .tj-row:nth-child(3) [data-g="-1"]')                         # naikkan ke atas Nama Baru
            pg.click('#tj_rows .tj-row:nth-child(1) [data-g="0"]')                          # hapus Kabag Keuangan
            pg.click('#tj_ok'); pg.wait_for_function("!document.querySelector('#dlg').open")
            self.assertEqual(self.mk_put['tujuan'], ['Tambahan', 'Nama Baru'])
            br.close()

    def test_rapikan_nama_file_nomor_surat_hal(self):
        tmp = pathlib.Path('/tmp/uji-draf.docx'); tmp.write_bytes(TR.nota_dinas())
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=rapikan]'); pg.check('[name=rv][value=srikandi]'); pg.wait_for_selector('#rs option', state='attached')
            pg.set_input_files('#rf', str(tmp))
            pg.click('#rgo'); pg.wait_for_selector('#prev[open] #pv_isi section.docx')               # pratinjau dulu, belum ada unduhan
            self.assertGreater(pg.evaluate('window.__pv'), 1000)
            with pg.expect_download() as dl:
                pg.click('#pv_unduh')
            self.assertEqual(dl.value.suggested_filename, 'SEK.3-BM.01.02-09XI2026_Uji.docx')   # Nota Dinas: garis miring pada nomor dihilangkan
            pg.wait_for_selector('.lap li')
            self.assertIn('Nomor diisi', pg.inner_text('.lap'))
            br.close()

    def test_rapikan_versi_pimpinan_tanpa_nomor_tanggal_kode(self):
        tmp = pathlib.Path('/tmp/uji-pimpinan.docx'); tmp.write_bytes(TR.nota_dinas())
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=rapikan]')
            self.assertTrue(pg.is_checked('[name=rv][value=pimpinan]'))                 # satu menu, dua pilihan; bawaan: untuk pimpinan
            self.assertFalse(pg.is_visible('#rs'))                                      # tidak perlu memilih nomor surat
            pg.set_input_files('#rf', str(tmp))
            pg.click('#rgo'); pg.wait_for_selector('#prev[open] #pv_isi section.docx')
            self.assertIn('Berhasil dirapikan', pg.inner_text('.notif'))
            with pg.expect_download() as dl:
                pg.click('#pv_unduh')
            self.assertEqual(dl.value.suggested_filename, 'uji-pimpinan_untuk-pimpinan.docx')
            pg.click('#pv_tutup')
            body = [json.loads(x[3]) for x in self.log if x[1] == '/api/rapikan'][-1]
            self.assertEqual((body['lengkap'], 'nomor' in body, 'tgl_surat' in body), (False, False, False))
            pg.wait_for_selector('.lap li'); self.assertIn('tidak diisi', pg.inner_text('.lap'))
            pg.click('[data-v=srikandi]'); self.assertEqual(pg.locator('#pakai').count(), 0)   # versi pimpinan tidak dipakai Isi Srikandi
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


    def test_menu_dibatasi_menurut_hak_akses_pengguna(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)                                           # admin: semua menu + Hak Akses
            self.assertEqual(pg.locator('nav [data-v]:visible').count(), 7)
            br.close()
            self.akses = dict(peran='pengguna', menu=['rapikan', 'arsip'])
            br, ctx, pg = self.buka(p)
            self.akses = dict(peran='pengguna', menu=['rapikan', 'arsip'])
            pg.reload(); pg.wait_for_selector('.app:not([hidden])')
            self.assertEqual(pg.locator('nav [data-v]:visible').all_inner_texts(), ['🗄 Arsip', '📝 Rapikan Word'])   # hanya yang dicentang admin
            self.assertEqual(pg.inner_text('#judul'), '🗄 Arsip')                  # menu awal = menu pertama yang boleh, bukan Dashboard
            br.close()

    def test_pengguna_tanpa_menu_melihat_pesan_belum_ada_akses(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            self.akses = dict(peran='pengguna', menu=[])
            pg.reload(); pg.wait_for_selector('.app:not([hidden])')
            self.assertIn('belum ada menu yang bisa anda buka', pg.inner_text('#v').lower())
            self.assertEqual(pg.locator('nav [data-v]:visible').count(), 0)
            br.close()

    def test_ajukan_akses_dari_halaman_login(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('#pbtn'); pg.click('#keluar'); pg.wait_for_selector('#login', state='visible')
            pg.click('#l_daftar'); pg.wait_for_selector('#dg', state='visible'); self.assertFalse(pg.is_visible('#lf'))
            pg.fill('#dg_nama', 'Sari Dewi'); pg.fill('#dg_user', 'Sari.D'); pg.fill('#dg_pw', 'password-1'); pg.fill('#dg_pw2', 'password-2')
            pg.click('#dg_go'); self.assertIn('tidak sama', pg.inner_text('#dg_msg'))             # ulangan password dicek di browser
            self.assertFalse(hasattr(self, 'mk_daftar'))
            pg.fill('#dg_pw2', 'password-1'); pg.fill('#dg_user', 'dobel'); pg.click('#dg_go')
            pg.wait_for_function("document.querySelector('#dg_msg').textContent.includes('sudah dipakai')")
            pg.fill('#dg_user', 'Sari.D'); pg.fill('#dg_alasan', 'Staf TU'); pg.click('#dg_go')
            pg.wait_for_selector('#lf', state='visible')                                          # kembali ke form masuk dengan kabar
            self.assertIn('setelah admin menyetujui', pg.inner_text('#l_msg'))
            self.assertEqual(pg.input_value('#l_user'), 'sari.d')
            self.assertEqual((self.mk_daftar['nama'], self.mk_daftar['alasan']), ('Sari Dewi', 'Staf TU'))
            br.close()

    def test_admin_menyetujui_dan_mengubah_akses(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            self.assertEqual(pg.inner_text('#nb_akses'), '1')                                           # lencana jumlah permintaan baru
            pg.click('[data-v=pengguna]'); pg.wait_for_selector('.minta')
            self.assertEqual(pg.inner_text('#judul'), '🔐 Hak Akses')
            self.assertIn('Sari Dewi', pg.inner_text('.minta')); self.assertIn('Staf TU', pg.inner_text('.minta'))
            pg.click('.minta [data-a=setujui]'); pg.wait_for_selector('#ak_menu input')
            self.assertEqual(pg.locator('#ak_menu input:checked').count(), 6)                     # bawaan: semua menu tercentang, admin tinggal mencabut
            pg.uncheck('#ak_menu input[value=srikandi]'); pg.uncheck('#ak_menu input[value=suratmasuk]')
            pg.click('#f .p')
            for _ in range(50):
                if getattr(self, 'mk_akses', None): break
                pg.wait_for_timeout(100)
            self.assertEqual(self.mk_akses, dict(aksi='setujui', username='sari', peran='pengguna', menu=['dashboard', 'arsip', 'rapikan', 'referensi']))
            self.mk_akses = None
            pg.wait_for_selector('tr[data-u=andi] [data-a=ubah]'); pg.click('tr[data-u=andi] [data-a=ubah]'); pg.wait_for_selector('#ak_menu input')
            self.assertEqual(pg.eval_on_selector_all('#ak_menu input:checked', 'e => e.map(i => i.value)'), ['arsip', 'rapikan'])
            pg.check('#ak_admin'); self.assertTrue(pg.is_disabled('#ak_menu input'))              # admin otomatis semua menu
            pg.click('#f .p')
            for _ in range(50):
                if self.mk_akses: break
                pg.wait_for_timeout(100)
            self.assertEqual((self.mk_akses['aksi'], self.mk_akses['username'], self.mk_akses['peran']), ('ubah', 'andi', 'admin'))
            pg.click('tr[data-u=andi] [data-a=nonaktifkan]'); pg.click('#k_ya')                   # nonaktifkan memakai konfirmasi sendiri, bukan popup browser
            for _ in range(50):
                if self.mk_akses['aksi'] == 'nonaktifkan': break
                pg.wait_for_timeout(100)
            self.assertEqual(self.mk_akses['username'], 'andi')
            br.close()


    def test_upload_beberapa_lampiran_ke_folder_surat(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table'); pg.click('button.ic[data-id="1"]'); pg.wait_for_selector('#lm_btn')
            pg.click('#lm_btn'); self.assertFalse(hasattr(self, 'mk_upload'))                    # tanpa file: ditolak, tidak ada permintaan
            pg.set_input_files('#lm_file', [dict(name='Daftar Hadir.pdf', mimeType='application/pdf', buffer=b'a' * 10),
                                            dict(name='Foto.png', mimeType='image/png', buffer=b'b' * 20), dict(name='Notulen.docx', mimeType='application/octet-stream', buffer=b'c' * 30)])
            pg.click('#lm_btn'); pg.wait_for_function("document.querySelectorAll('#lm_list .lm').length === 3")
            self.assertEqual([u['nama'] for u in self.mk_upload], ['Daftar Hadir.pdf', 'Foto.png', 'Notulen.docx'])
            self.assertTrue(all(u['lampiran'] is True for u in self.mk_upload))                   # tiga file = tiga sesi, semua bertanda lampiran
            self.assertEqual(self.mk_dikirim, [('1', 10), ('2', 20), ('3', 30)])                  # isi file dikirim langsung ke Drive
            self.assertEqual([l['nama'] for l in self.mk_patch[-1]['lampiran']],
                             ['Daftar Hadir.pdf', 'Foto.png', 'Notulen.docx'])             # nama lampiran tetap seperti aslinya
            self.assertEqual(len(self.mk_patch), 3)                                               # disimpan tiap file, jadi yang berhasil tidak hilang bila berikutnya gagal
            self.assertEqual(self.mk_patch[-1]['lampiran'][2]['link'], 'https://drive.google.com/file/d/id3/view')
            self.assertIn('3 lampiran tersimpan', pg.inner_text('#lm_info'))
            pg.click('#lm_list .lm:nth-child(2) button')                                          # lepas lampiran ke-2 dari daftar
            pg.wait_for_function("document.querySelectorAll('#lm_list .lm').length === 2")
            self.assertEqual([l['nama'] for l in self.mk_patch[-1]['lampiran']], ['Daftar Hadir.pdf', 'Notulen.docx'])
            br.close()


    def test_surat_turunan_menempel_di_bawah_induk(self):
        with sync_playwright() as p:
            br, ctx, pg = self.buka(p)
            self.dengan_turunan = True
            pg.click('[data-v=arsip]'); pg.wait_for_selector('#tbl table')
            baris = pg.locator('#tbl tbody tr')
            self.assertEqual(baris.count(), 2)                                                    # induk lalu turunannya, tepat di bawahnya
            self.assertNotIn('anak', baris.nth(0).get_attribute('class') or '')
            self.assertIn('anak', baris.nth(1).get_attribute('class'))
            self.assertIn('(belum bernomor)', baris.nth(1).inner_text()); self.assertIn('TURUNAN', baris.nth(1).inner_text())
            self.assertIn('Menunggu TTD'.upper(), baris.nth(1).inner_text().upper())
            self.assertEqual(baris.nth(1).locator('[data-turunan]').count(), 0)                    # turunan tidak bisa punya turunan lagi
            # tambah surat turunan dari induk: perihal terisi tanpa awalan "Permohonan Penandatanganan"
            baris.nth(0).locator('[data-turunan]').click(); pg.wait_for_selector('#f textarea[name=perihal]')
            self.assertEqual(pg.input_value('#f textarea[name=perihal]'), 'Penyampaian Laporan Coaching Clinic')
            pg.click('#simpan')
            pg.wait_for_selector('input[name=nomor]')                                             # langsung terbuka di form Ubah untuk upload file dan isi nomor
            self.assertEqual((self.mk_turunan['induk_id'], self.mk_turunan['perihal']), (1, 'Penyampaian Laporan Coaching Clinic'))
            self.assertIn('TURUNAN', pg.inner_text('#f h3'))
            self.assertEqual(pg.locator('#tr_baru').count(), 0)
            # nomor dari Sekjen diisi belakangan
            pg.fill('input[name=nomor]', 'B-123/SJ/2026'); pg.click('#simpan')
            for _ in range(50):
                if getattr(self, 'mk_patch', None): break
                pg.wait_for_timeout(100)
            self.assertEqual(self.mk_patch[-1]['nomor'], 'B-123/SJ/2026')
            br.close()


if __name__ == '__main__':
    unittest.main()
