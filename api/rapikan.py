"""POST /api/rapikan : merapikan .docx sesuai aturan naskah, mengisi nomor + tanggal, dan menyusun blok tanda tangan.
Dengan {"aksi": "baca"} fungsi yang sama membaca isi surat (nomor, hal, tujuan, dst.) untuk diisikan ke Srikandi.
Python karena python-docx (Vercel menjalankan api/*.py di samping api/*.js). Aturan per jenis naskah ada di ATURAN."""
import base64, io, json, os, re, zipfile
from http.server import BaseHTTPRequestHandler

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.text.run import Run

# Baru Nota Dinas; jenis lain ditambah di sini kalau aturannya sudah ada.
ATURAN = {
    'Nota Dinas': dict(atas=1.8, bawah=1.8, kiri=2, kanan=2, font='Arial', ukuran=11, spasi=1.2,
                       ttd_indent=Cm(1.27 * 8),   # "tab 8 kali" = 8 x 1,27 cm; pakai indent supaya baris jabatan yang terlipat tetap lurus
                       ttd_baris=7,               # baris spasi antara jabatan dan nama; kode ttd di baris tengah
                       ttd_kode='${ttd_pengirim}'),
}
# Surat Dinas: aturan halaman/font/tanda tangan sama; tanggal ada di baris Nomor (rata kanan), dan kop surat (di atas baris Nomor) tidak disentuh.
ATURAN['Surat Dinas'] = dict(ATURAN['Nota Dinas'], tanggal_di_nomor=True, lewati_kop=True)
TEMBUSAN_SEKJEN = 'Sekretaris Jenderal (sebagai laporan).'
BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
KODE = re.compile(r'^\$\{[^}]*\}$')


class Galat(Exception):
    pass


def teks(p):
    return p.text.strip()


# ---------- bantu ----------
def semua_paragraf(doc):
    return [Paragraph(e, doc._body) for e in doc.element.body.iter(qn('w:p'))]


def ganti_sisa(p, pola, nilai):
    """Ganti teks setelah label (pola grup 1 = awalan yang dipertahankan) dengan nilai, format run awalan tetap."""
    m = re.match(pola, p.text, re.S)
    if not m:
        return False
    n, terpakai, selesai = len(m.group(1)), 0, False
    for r in p.runs:
        t = r.text
        if terpakai + len(t) <= n:
            terpakai += len(t)
            continue
        r.text = (t[:max(0, n - terpakai)] + nilai) if not selesai else ''
        selesai, terpakai = True, terpakai + len(t)
    if not selesai:
        p.add_run(nilai)
    return True


def isi_header(doc, label, nilai):
    """Isi baris 'Label : nilai' (satu paragraf) atau baris tabel [Label | : | nilai]."""
    pola = r'^(\s*' + label + r'\s*[:：]\s*)'
    for p in semua_paragraf(doc):
        if ganti_sisa(p, pola, nilai):
            return True
    for tbl in doc.tables:
        for row in tbl.rows:
            sel = row.cells
            if len(sel) >= 2 and re.fullmatch(label, sel[0].text.strip(), re.I):
                p = sel[-1].paragraphs[0]
                if not ganti_sisa(p, r'^(\s*[:：]?\s*)', nilai):
                    p.add_run(nilai)
                return True
    return False


def buka(data):
    try:
        return Document(io.BytesIO(data))
    except (zipfile.BadZipFile, KeyError, ValueError):
        raise Galat('File bukan .docx yang valid (format .doc lama belum didukung).')


def tanggal_indo(iso):
    return f'{int(iso[8:])} {BULAN[int(iso[5:7]) - 1]} {iso[:4]}'


def isi_nomor_tanggal_sd(doc, nomor, tgl):
    """Surat Dinas: 'Nomor : <nomor> <tab> <tanggal>' dalam satu baris; pemisah (tab rata kanan) dipertahankan."""
    for p in semua_paragraf(doc):
        m = re.match(r'^\s*Nomor\s*[:：]\s*(SEK\S*)?(\s*)(.*)$', p.text, re.S)
        if m:
            sep = m.group(2) if (m.group(1) and m.group(3).strip()) else '\t'
            return ganti_sisa(p, r'^(\s*Nomor\s*[:：]\s*)', nomor + sep + tgl)
    return False


def tanda_paragraf(p_el, nama, ukuran):
    """Font tanda paragraf (menentukan tinggi baris kosong) ikut Arial 11."""
    pPr = p_el.get_or_add_pPr()
    for lama in pPr.findall(qn('w:rPr')):
        pPr.remove(lama)
    rPr = OxmlElement('w:rPr')
    rf = OxmlElement('w:rFonts')
    for a in ('ascii', 'hAnsi', 'eastAsia', 'cs'):
        rf.set(qn('w:' + a), nama)
    sz = OxmlElement('w:sz')
    sz.set(qn('w:val'), str(int(ukuran * 2)))
    rPr.append(rf)
    rPr.append(sz)
    pPr.insert_element_before(rPr, 'w:sectPr', 'w:pPrChange')


def efektif_align(p):
    if p.alignment is not None:
        return p.alignment
    s = p.style
    while s is not None:
        if s.paragraph_format.alignment is not None:
            return s.paragraph_format.alignment
        s = s.base_style
    return None


def font_run(r_el, nama, ukuran):
    run = Run(r_el, None)
    run.font.name, run.font.size = nama, Pt(ukuran)
    rf = r_el.rPr.rFonts
    for a in ('asciiTheme', 'hAnsiTheme', 'eastAsiaTheme', 'cstheme'):  # atribut tema mengalahkan nama font
        rf.attrib.pop(qn('w:' + a), None)
    for a in ('eastAsia', 'cs'):
        rf.set(qn('w:' + a), nama)


def paragraf_baru_setelah(p_el, parent):
    e = OxmlElement('w:p')
    p_el.addnext(e)
    return Paragraph(e, parent)


# ---------- inti ----------
def rapikan(data, jenis, nomor, tgl_surat):
    if jenis not in ATURAN:
        raise Galat(f'Aturan format untuk {jenis or "naskah ini"} belum ditambahkan. Saat ini baru: {", ".join(ATURAN)}.')
    a, laporan = ATURAN[jenis], []
    doc = buka(data)

    # 1. Nomor dan tanggal dari data penomoran
    tgl = tanggal_indo(tgl_surat)
    if a.get('tanggal_di_nomor'):
        laporan.append(f'Nomor dan tanggal diisi: {nomor}, {tgl}' if isi_nomor_tanggal_sd(doc, nomor, tgl) else 'PERIKSA: baris "Nomor :" tidak ditemukan, nomor dan tanggal belum diisi')
    else:
        for label, nilai in (('Nomor', nomor), ('Tanggal', tgl)):
            laporan.append(f'{label} diisi: {nilai}' if isi_header(doc, label, nilai) else f'PERIKSA: baris "{label} :" tidak ditemukan, {label.lower()} belum diisi')

    # 2. Blok tanda tangan + tembusan
    terlindung = set()
    ps = doc.paragraphs
    i_tem = next((i for i, p in enumerate(ps) if re.match(r'^\s*tembusan\s*:?', p.text, re.I)), None)
    blok = cari_blok_ttd(ps, i_tem if i_tem is not None else len(ps))
    if not blok:
        laporan.append('PERIKSA: blok tanda tangan (jabatan + nama) tidak ditemukan, tidak diubah')
    else:
        p_nama = susun_ttd(doc, a, blok, terlindung, laporan)
        if re.search(r'hilda\s+mulyadin', p_nama.text, re.I):
            pastikan_tembusan(doc, p_nama, terlindung, laporan)

    # 3. Halaman, gaya, font, spasi, rata kiri-kanan
    for s in doc.sections:
        s.top_margin, s.bottom_margin = Cm(a['atas']), Cm(a['bawah'])
        s.left_margin, s.right_margin = Cm(a['kiri']), Cm(a['kanan'])
    kop = set()
    if a.get('lewati_kop'):  # semua paragraf sebelum baris "Nomor :" = kop surat, dibiarkan apa adanya
        for p in semua_paragraf(doc):
            if re.match(r'^\s*Nomor\s*[:：]', p.text):
                break
            kop.add(p._p)
    else:
        st = doc.styles['Normal']
        st.font.name, st.font.size = a['font'], Pt(a['ukuran'])
        for at in ('asciiTheme', 'hAnsiTheme', 'eastAsiaTheme', 'cstheme'):
            st.element.rPr.rFonts.attrib.pop(qn('w:' + at), None)
        st.paragraph_format.space_before = st.paragraph_format.space_after = Pt(0)
        st.paragraph_format.line_spacing = a['spasi']

    for p in semua_paragraf(doc):
        if p._p in kop:
            continue
        pf = p.paragraph_format
        pf.space_before = pf.space_after = Pt(0)
        pf.line_spacing = a['spasi']
        sp = p._p.pPr.find(qn('w:spacing')) if p._p.pPr is not None else None
        if sp is not None:
            for at in ('beforeAutospacing', 'afterAutospacing', 'beforeLines', 'afterLines'):
                sp.attrib.pop(qn('w:' + at), None)
        di_tabel = p._p.getparent().tag == qn('w:tc')
        ada_br = any(b.get(qn('w:type')) in (None, 'textWrapping') for b in p._p.iter(qn('w:br')))
        # baris yang diakhiri Shift+Enter ikut melebar kalau justify, jadi dilewati
        if p._p not in terlindung and not di_tabel and not ada_br and efektif_align(p) in (None, AL.LEFT, AL.JUSTIFY):
            p.alignment = AL.JUSTIFY
        tanda_paragraf(p._p, a['font'], a['ukuran'])
        for r in p._p.iter(qn('w:r')):
            font_run(r, a['font'], a['ukuran'])
    if kop:
        laporan.append(f'Kop surat ({len(kop)} paragraf di atas baris Nomor) tidak diubah')
    laporan.append(f'Margin atas/bawah {a["atas"]} cm, kiri/kanan {a["kiri"]} cm; font {a["font"]} {a["ukuran"]}; rata kiri-kanan; spasi {a["spasi"]} tanpa spasi sebelum/sesudah'.replace('.', ','))

    out = io.BytesIO()
    doc.save(out)
    return out.getvalue(), laporan


def cari_blok_ttd(ps, batas):
    """(awal_jabatan, akhir_jabatan, nama): nama = paragraf terakhir yang berisi teks sebelum Tembusan,
    jabatan = paragraf berisi teks di atasnya (kode ${...} dan baris kosong dilewati)."""
    isi = [i for i in range(batas) if teks(ps[i]) and not KODE.match(teks(ps[i]))]
    if len(isi) < 2:
        return None
    n, j = isi[-1], isi[-2]
    awal = j
    # jabatan yang terpecah ke beberapa paragraf pendek (mis. "a.n. Sekretaris Jenderal")
    while awal > 0 and teks(ps[awal - 1]) and len(teks(ps[awal - 1])) < 70 and not teks(ps[awal - 1]).endswith(('.', ':', ';')):
        awal -= 1
    return awal, j, n


def susun_ttd(doc, a, blok, terlindung, laporan):
    ps = doc.paragraphs
    awal, j, n = blok
    jabatan, nama = ps[awal:j + 1], ps[n]
    for p in ps[j + 1:n]:  # buang baris kosong / kode lama di antara jabatan dan nama
        p._p.getparent().remove(p._p)
    if awal > 0 and teks(ps[awal - 1]):
        ps[awal].insert_paragraph_before('')  # satu baris kosong antara isi surat dan jabatan
    tengah = a['ttd_baris'] // 2
    spasi = []
    for k in range(a['ttd_baris']):
        p = nama.insert_paragraph_before(a['ttd_kode'] if k == tengah else '')
        spasi.append(p)
    for p in jabatan + spasi + [nama]:
        p.alignment = AL.LEFT
        p.paragraph_format.left_indent = a['ttd_indent']
        p.paragraph_format.first_line_indent = Cm(0)
        terlindung.add(p._p)
    for p in jabatan + spasi:
        p.paragraph_format.keep_with_next = True  # blok tanda tangan tidak terpotong antar halaman
    laporan.append(f'Blok tanda tangan: jabatan "{" ".join(teks(p) for p in jabatan)}", nama "{teks(nama)}"; indent 8 tab, {a["ttd_baris"]} baris spasi, kode {a["ttd_kode"]} di tengah')
    return nama


def pastikan_tembusan(doc, nama_par, terlindung, laporan):
    ps = doc.paragraphs
    i_tem = next((i for i, p in enumerate(ps) if re.match(r'^\s*tembusan\s*:?', p.text, re.I)), None)
    norm = lambda s: re.sub(r'\s+', ' ', s).strip().lower()
    if i_tem is None:
        p1 = paragraf_baru_setelah(nama_par._p, nama_par._parent)
        p2 = paragraf_baru_setelah(p1._p, nama_par._parent)
        p3 = paragraf_baru_setelah(p2._p, nama_par._parent)
        p2.add_run('Tembusan:')
        p3.add_run(TEMBUSAN_SEKJEN)
        for p in (p1, p2, p3):
            p.alignment, p.paragraph_format.left_indent = AL.LEFT, Cm(0)
            terlindung.add(p._p)
        laporan.append('Penandatangan Hilda Mulyadin: Tembusan ditambahkan (Sekretaris Jenderal sebagai laporan)')
        return
    for p in ps[i_tem:]:
        terlindung.add(p._p)
        p.alignment = AL.LEFT
    if any(norm(TEMBUSAN_SEKJEN) in norm(p.text) or norm('Sekretaris Jenderal (sebagai laporan)') in norm(p.text) for p in ps[i_tem:]):
        laporan.append('Penandatangan Hilda Mulyadin: Tembusan Sekretaris Jenderal sudah ada')
    else:
        laporan.append('PERIKSA: penandatangan Hilda Mulyadin, Tembusan sudah ada tetapi tanpa "Sekretaris Jenderal (sebagai laporan)"; tambahkan manual')


# ---------- membaca isi surat (untuk Srikandi) ----------
LABEL = re.compile(r'^(Nomor|Sifat|Lampiran|Hal|Yth|Kepada|Dari|Tanggal|Tembusan)\b', re.I)


def baris_dokumen(doc):
    """Teks per baris sesuai urutan dokumen; baris tabel digabung ('Hal | : | isi' -> 'Hal : isi')."""
    out = []
    for el in doc.element.body.iterchildren():
        if el.tag == qn('w:p'):
            out.append(Paragraph(el, doc._body).text.strip())
        elif el.tag == qn('w:tbl'):
            for row in Table(el, doc._body).rows:
                lihat, sel = set(), []
                for c in row.cells:
                    if c._tc not in lihat:
                        lihat.add(c._tc)
                        sel.append(c.text.replace('\n', ' ').strip())
                out.append(' '.join(t for t in sel if t))
    return out


def nilai_label(baris, label, lanjut=0):
    for i, t in enumerate(baris[:60]):
        m = re.match(rf'^{label}\s*[:：]\s*(.*)$', t, re.I | re.S)
        if m:
            v, j = m.group(1).strip(), i + 1
            while lanjut and j < len(baris) and baris[j] and not LABEL.match(baris[j]) and j - i <= lanjut:
                v, j = v + ' ' + baris[j], j + 1  # 'Hal' yang terlipat ke baris berikutnya
            return re.sub(r'\s+', ' ', v)
    return ''


def cari_tujuan(baris):
    for i, t in enumerate(baris[:80]):
        m = re.match(r'^(?:Kepada\s+)?Yth\.?\s*[:：]?\s*(.*)$', t, re.I)
        if not m:
            continue
        if m.group(1).strip():
            return [m.group(1).strip()]
        hasil = []
        for u in baris[i + 1:i + 14]:
            if re.match(r'^di\s*tempat|^di$', u, re.I):
                break
            if u:
                hasil.append(re.sub(r'^\s*(\d+[.)]|[a-z][.)]|[-•])\s*', '', u).strip())
        return hasil
    return []


def baca(data):
    doc = buka(data)
    baris = baris_dokumen(doc)
    atas = ' | '.join(baris[:40])
    nomor = (re.search(r'Nomor\s*[:：]\s*(SEK\.\S+)', atas) or [None, ''])[1]
    kode = (re.match(r'SEK\.3-([A-Z]{2}\.\d{2}\.\d{2})-\d+', nomor) or [None, ''])[1]
    tgl = nilai_label(baris, 'Tanggal') or atas
    mt = re.search(r'(\d{1,2})\s+(' + '|'.join(BULAN) + r')\s+(\d{4})', tgl)
    iso = f'{mt[3]}-{BULAN.index(mt[2]) + 1:02d}-{int(mt[1]):02d}' if mt else ''
    lampiran = nilai_label(baris, 'Lampiran')
    hal = nilai_label(baris, 'Hal', lanjut=3)
    ps = doc.paragraphs
    i_tem = next((i for i, p in enumerate(ps) if re.match(r'^\s*tembusan\s*:?', p.text, re.I)), None)
    blok = cari_blok_ttd(ps, i_tem if i_tem is not None else len(ps))
    nama = teks(ps[blok[2]]) if blok else ''
    hasil = dict(
        jenis='Nota Dinas' if any(b.upper() == 'NOTA DINAS' for b in baris[:20]) else 'Surat Dinas',
        nomor=nomor, kode=kode, tanggal=iso, hal=hal, ringkas=hal,
        sifat=nilai_label(baris, 'Sifat') or 'Biasa', lampiran='' if lampiran in ('-', '–') else lampiran,
        tujuan=cari_tujuan(baris), penandatangan=nama,
        jabatan=' '.join(teks(p) for p in ps[blok[0]:blok[1] + 1]) if blok else '')
    hasil['peringatan'] = [f'{k} tidak ditemukan di dokumen' for k, v in
                           (('Nomor', nomor), ('Hal', hal), ('Tujuan (Yth.)', hasil['tujuan']), ('Penandatangan', nama)) if not v]
    return hasil


# ---------- endpoint Vercel ----------
class handler(BaseHTTPRequestHandler):
    def _kirim(self, kode, data):
        body = json.dumps(data).encode()
        self.send_response(kode)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        pw = os.environ.get('APP_PASSWORD')
        if not pw or self.headers.get('x-pass') != pw:
            return self._kirim(401, {'error': 'Password salah'})
        try:
            b = json.loads(self.rfile.read(int(self.headers.get('content-length') or 0)))
            if b.get('aksi') == 'baca':
                return self._kirim(200, baca(base64.b64decode(b['file'])))
            hasil, laporan = rapikan(base64.b64decode(b['file']), b.get('jenis'), b['nomor'], b['tgl_surat'])
            self._kirim(200, {'file': base64.b64encode(hasil).decode(), 'laporan': laporan})
        except Galat as e:
            self._kirim(400, {'error': str(e)})
        except Exception as e:
            print('rapikan gagal:', repr(e))
            self._kirim(500, {'error': 'Gagal memproses file'})
