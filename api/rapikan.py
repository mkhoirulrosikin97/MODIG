"""POST /api/rapikan : merapikan .docx (Nota Dinas, Surat Dinas, Surat Keputusan, Surat Perintah) tanpa mengubah isi.
Dua versi: lengkap (siap Srikandi: nomor, tanggal, kode ${ttd_pengirim} diisi) dan untuk pimpinan (tanpa ketiganya; ruang tanda tangan tetap sama).
Selain itu ditambahkan jabatan baku dan Tembusan Sekjen untuk Hilda Mulyadin bila belum ada.
Hal lain yang mencurigakan (typo, spasi ganda, kop tidak sesuai) hanya diberi warna merah. Python karena python-docx.
Dengan {"aksi": "baca"} fungsi yang sama membaca isi surat (nomor, hal, tujuan, dst.) untuk diisikan ke Srikandi."""
import base64, copy, difflib, hashlib, hmac, io, json, os, re, time, zipfile
from http.server import BaseHTTPRequestHandler

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.text.run import Run

KOP_BAKU = ['KEMENTERIAN HAK ASASI MANUSIA', 'REPUBLIK INDONESIA', 'SEKRETARIAT JENDERAL',
            'Jalan H.R. Rasuna Said Kav. 4-5 Kuningan, Jakarta Selatan 12940',
            'Call Center: 150145, Pos-el: birokeuanganbmn@kemenham.go.id', 'Laman: www.kemenham.go.id']
A4, FOLIO = (Cm(21), Cm(29.7)), (Inches(8.5), Inches(13))
DASAR = dict(atas=1.8, bawah=1.8, kiri=2, kanan=2, font='Arial', ukuran=11, spasi=1.2,
             ttd_indent=Cm(1.27 * 8),   # "tab 8 kali" = 8 x 1,27 cm
             ttd_spasi=7,               # 7 spasi di depan kode ttd, supaya sedikit lebih kanan dari nama
             ttd_kode='${ttd_pengirim}', ttd_sesudah=2)  # baris kosong antara kode dan nama
# Aturan per jenis naskah. Surat Keputusan dan Surat Perintah baru ukuran kertas (8,5 x 13 inci); aturan lain menunggu dari pengguna.
ATURAN = {
    'Nota Dinas': dict(DASAR, kertas=A4, ttd_jabatan=False, ttd_sebelum=3, kop=KOP_BAKU[:3]),
    'Surat Dinas': dict(DASAR, kertas=A4, ttd_jabatan=True, ttd_sebelum=2, kop=KOP_BAKU, tanggal_di_nomor=True, lewati_kop=True,
                        jabatan_baku='Kepala Biro Keuangan dan BMN,'),
    'Surat Keputusan': dict(kertas=FOLIO, hanya_kertas=True),
    'Surat Perintah': dict(kertas=FOLIO, hanya_kertas=True),  # sama dengan Surat Keputusan
}
TEMBUSAN_SEKJEN = 'Sekretaris Jenderal (sebagai laporan).'
BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
KODE = re.compile(r'^\$\{[^}]*\}$')
MERAH = RGBColor(255, 0, 0)
# Penandatangan yang dikenali; dicari di seluruh dokumen sebelum Tembusan, jadi gelar di belakang nama (S.E., M.Si.) tidak mengganggu.
KENAL = {'Hilda Mulyadin': r'hilda\s+mulyadin', 'Novita Ilmaris': r'novita\s+ilmaris'}
JABATAN = re.compile(r'^(Kepala|Sekretaris|Plt|Plh|a\.n|u\.b|Direktur|Menteri|Pelaksana|Wakil|Inspektur)', re.I)


class Galat(Exception):
    pass


def sesi_valid(cookie, sekarang=None):
    """Cookie sesi dari /api/auth (lib/auth.js): '<exp>.<hmac-sha256 hex dari \'modig|<exp>\'>', rahasia = SESSION_SECRET atau APP_PASSWORD."""
    rahasia = os.environ.get('SESSION_SECRET') or os.environ.get('APP_PASSWORD') or ''
    m = re.search(r'(?:^|;\s*)modig_sesi=([^;]+)', cookie or '')
    if not rahasia or not m or '.' not in m.group(1):
        return False
    exp, mac = m.group(1).split('.', 1)
    if not exp.isdigit():
        return False
    benar = hmac.new(rahasia.encode(), f'modig|{exp}'.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(mac, benar) and int(exp) > (sekarang if sekarang is not None else time.time())


def teks(p):
    return p.text.strip()


def norm(s):
    return re.sub(r'\s+', ' ', s.replace('\u00a0', ' ')).strip()


# ---------- bantu dokumen ----------
def buka(data):
    try:
        return Document(io.BytesIO(data))
    except (zipfile.BadZipFile, KeyError, ValueError):
        raise Galat('File bukan .docx yang valid (format .doc lama belum didukung).')


def semua_paragraf(doc):
    return [Paragraph(e, doc._body) for e in doc.element.body.iter(qn('w:p'))]


def tanggal_indo(iso):
    return f'{int(iso[8:])} {BULAN[int(iso[5:7]) - 1]} {iso[:4]}'


def boleh_hapus(p):
    """Paragraf kosong yang aman dibuang (bukan pemisah halaman/seksi/gambar)."""
    return not p.text.strip() and not p._p.xpath('.//w:drawing | .//w:pict | .//w:sectPr | .//w:br[@w:type="page"]')


def paragraf_baru_setelah(p_el, parent):
    e = OxmlElement('w:p')
    p_el.addnext(e)
    return Paragraph(e, parent)


def runs_datar(p):
    hasil = []
    for it in p.iter_inner_content():
        hasil.extend([it] if isinstance(it, Run) else it.runs)  # tautan (hyperlink) membawa run sendiri
    return hasil


def ganti_sisa(p, pola, nilai):
    """Ganti teks setelah label (pola grup 1 = awalan yang dipertahankan) dengan nilai; format run awalan tetap."""
    m = re.match(pola, p.text, re.S)
    if not m:
        return False
    n, terpakai, selesai = len(m.group(1)), 0, False
    for r in runs_datar(p):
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


def isi_nomor_tanggal_sd(doc, nomor, tgl):
    """Surat Dinas: 'Nomor : <nomor> <tab> <tanggal>' dalam satu baris; pemisah (tab rata kanan) dipertahankan."""
    for p in semua_paragraf(doc):
        m = re.match(r'^\s*Nomor\s*[:：]\s*(SEK\S*)?(\s*)(.*)$', p.text, re.S)
        if m:
            sep = m.group(2) if (m.group(1) and m.group(3).strip()) else '\t'
            return ganti_sisa(p, r'^(\s*Nomor\s*[:：]\s*)', nomor + sep + tgl)
    return False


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


# ---------- penandaan merah (tanpa mengubah teks) ----------
def warnai(p, mulai, akhir):
    """Warnai teks [mulai, akhir) merah; run dipecah seperlunya, isi teks tidak berubah."""
    pos = 0
    for r in runs_datar(p):
        t = r.text
        a0, a1 = max(mulai, pos), min(akhir, pos + len(t))
        if a0 < a1 and not r._r.xpath('.//w:drawing | .//w:pict | .//w:fldChar'):
            bagian = [(t[:a0 - pos], False), (t[a0 - pos:a1 - pos], True), (t[a1 - pos:], False)]
            jangkar, el, hasil = r._r, r._r, []
            for k, (isi, merah) in enumerate([b for b in bagian if b[0]]):
                if k == 0:
                    run = Run(el, p)
                else:
                    e2 = copy.deepcopy(el)  # disalin sebelum ada yang diwarnai, supaya bagian lain tidak ikut merah
                    jangkar.addnext(e2)
                    jangkar, run = e2, Run(e2, p)
                run.text = isi
                hasil.append((run, merah))
            for run, merah in hasil:
                if merah:
                    run.font.color.rgb = MERAH
        pos += len(t)


def warnai_paragraf(p):
    warnai(p, 0, len(p.text))


POLA = [
    ('spasi ganda', re.compile(r'(?<=\S) {2,}(?=\S)')),
    ('spasi sebelum tanda baca', re.compile(r'(?<=[A-Za-z0-9]) +[,;.](?=\s|$)')),
    ('koma tanpa spasi', re.compile(r'(?<=[A-Za-z]),(?=[A-Za-z])')),
    ('titik tanpa spasi', re.compile(r'(?<=[a-z]{3})\.(?=[A-Z][a-z])')),
    ('kata ganda', re.compile(r'\b([A-Za-z]{3,})\s+\1\b', re.I)),
]
SALAH = {'terimakasih': 'terima kasih', 'trimakasih': 'terima kasih', 'silahkan': 'silakan', 'merubah': 'mengubah', 'resiko': 'risiko',
         'aktifitas': 'aktivitas', 'diatas': 'di atas', 'dibawah': 'di bawah', 'ditempat': 'di tempat', 'disini': 'di sini',
         'nopember': 'November', 'sekedar': 'sekadar'}
POLA_SALAH = re.compile(r'\b(' + '|'.join(SALAH) + r')\b', re.I)


def tandai_typo(doc, lewati, laporan, batas=40):
    """Tandai merah pola salah ketik umum. Bukan pemeriksa ejaan lengkap."""
    temuan = []
    for p in semua_paragraf(doc):
        t = p.text
        if p._p in lewati or not t.strip() or KODE.match(t.strip()):
            continue
        ada = []
        for alasan, pola in POLA:
            ada += [(m.start(), m.end(), alasan) for m in pola.finditer(t)]
        ada += [(m.start(), m.end(), f'"{m.group(0)}" sebaiknya "{SALAH[m.group(0).lower()]}"') for m in POLA_SALAH.finditer(t)]
        for a, z, alasan in sorted(ada):
            warnai(p, a, z)
            kiri, kanan = ' '.join(t[:a].split()[-2:]), ' '.join(t[z:].split()[:2])
            temuan.append(f'Ditandai merah ({alasan}): ...{kiri} [{t[a:z].replace(" ", "␣")}] {kanan}...')
    laporan += temuan[:batas]
    if len(temuan) > batas:
        laporan.append(f'... dan {len(temuan) - batas} tanda merah lainnya')
    if not temuan:
        laporan.append('Tidak ada typo/spasi janggal yang terdeteksi (pemeriksaan hanya pola umum, bukan ejaan lengkap)')


def cek_kop(doc, a, laporan):
    """Kop harus persis KOP_BAKU. Yang berbeda ditandai merah, tidak diubah. Mengembalikan paragraf kop."""
    kop = []
    for p in semua_paragraf(doc):
        if re.match(r'^\s*Nomor\s*[:：]', p.text) or re.fullmatch(r'\s*NOTA DINAS\s*', p.text, re.I):
            break
        kop.append(p)
    isi = [p for p in kop if p.text.strip()]
    ada = {norm(p.text) for p in isi}
    for sec in doc.sections:
        ada |= {norm(p.text) for p in sec.header.paragraphs}  # kop boleh berada di header halaman
    terpakai = set()
    for baku in a['kop']:
        if baku in ada:
            continue
        calon = [(difflib.SequenceMatcher(None, norm(p.text), baku).ratio(), i) for i, p in enumerate(isi) if i not in terpakai]
        skor, i = max(calon, default=(0, None))
        if skor >= 0.6:
            terpakai.add(i)
            warnai_paragraf(isi[i])
            laporan.append(f'Kop ditandai merah: "{norm(isi[i].text)}" seharusnya "{baku}"')
        else:
            laporan.append(f'PERIKSA kop: baris "{baku}" tidak ditemukan')
    if all(b in ada for b in a['kop']):
        laporan.append('Kop surat sesuai')
    return kop


# ---------- tanda tangan & tembusan ----------
def indeks_tembusan(ps, setelah=-1):
    return next((i for i, p in enumerate(ps) if i > setelah and re.match(r'^\s*tembusan\s*:?', p.text, re.I)), None)


def lokasi_ttd(ps, batas, dengan_jabatan):
    """(indeks_nama, awal_jabatan, akhir_jabatan, indeks_sebelumnya). Nama = paragraf berisi terakhir sebelum Tembusan."""
    isi = [i for i in range(batas) if teks(ps[i]) and not KODE.match(teks(ps[i]))]
    if not isi:
        return None
    n = isi[-1]
    t = teks(ps[n])
    if len(t) > 60 or t.endswith((':', ';')) or (t.endswith('.') and len(t.split()) >= 7):
        return None  # terlihat seperti kalimat isi surat, bukan nama (nama bergelar boleh berakhir titik)
    prev = isi[-2] if len(isi) > 1 else -1
    if not dengan_jabatan:
        return n, None, None, prev
    if prev >= 0 and JABATAN.match(teks(ps[prev])) and len(teks(ps[prev])) < 90:
        awal = prev
        while awal > 0 and teks(ps[awal - 1]) and re.match(r'^(a\.n|u\.b|plt|plh)', teks(ps[awal - 1]), re.I):
            awal -= 1  # 'a.n.' / 'u.b.' di atas jabatan ikut satu blok
        return n, awal, prev, awal - 1
    return n, None, None, prev


def susun_ttd(doc, a, laporan, lengkap=True):
    """Susun ulang blok tanda tangan. Mengembalikan (paragraf_nama, set_terlindung) atau (None, set())."""
    ps = doc.paragraphs
    i_tem = indeks_tembusan(ps)
    lok = lokasi_ttd(ps, i_tem if i_tem is not None else len(ps), a['ttd_jabatan'])
    if not lok:
        laporan.append('PERIKSA: nama penandatangan tidak ditemukan (baris terakhir sebelum Tembusan terlihat seperti kalimat), blok tanda tangan tidak diubah')
        return None, set()
    n, awal, akhir, prev = lok
    nama, jab = ps[n], (ps[awal:akhir + 1] if awal is not None else [])
    hilda = bool(re.search(r'hilda\s+mulyadin', nama.text, re.I))
    batas_hapus = akhir if jab else prev
    for p in ps[batas_hapus + 1:n]:  # buang baris kosong / kode lama di antara isi dan nama
        if boleh_hapus(p) or KODE.match(teks(p)):
            p._p.getparent().remove(p._p)
    baru = []
    if a['ttd_jabatan'] and not jab:
        if hilda:
            jab = [nama.insert_paragraph_before(a['jabatan_baku'])]
            laporan.append(f'Jabatan "{a["jabatan_baku"]}" ditambahkan (belum ada di dokumen)')
        else:
            laporan.append('PERIKSA: jabatan penandatangan tidak ditemukan di atas nama')
    for _ in range(a['ttd_sebelum']):
        baru.append(nama.insert_paragraph_before(''))
    # Versi pimpinan: baris kode diganti baris kosong, jadi ruang tanda tangan dan pemotongan halaman sama dengan versi lengkap.
    baru.append(nama.insert_paragraph_before(' ' * a['ttd_spasi'] + a['ttd_kode'] if lengkap else ''))
    for _ in range(a['ttd_sesudah']):
        baru.append(nama.insert_paragraph_before(''))
    terlindung = set()
    for p in jab + baru + [nama]:
        p.alignment = AL.LEFT
        p.paragraph_format.left_indent = a['ttd_indent']
        p.paragraph_format.first_line_indent = Cm(0)
        terlindung.add(p._p)
    for p in jab + baru:
        p.paragraph_format.keep_with_next = True  # blok tanda tangan tidak terpotong antar halaman
    if lengkap:
        laporan.append(f'Blok tanda tangan: {"jabatan, " if jab else ""}kode {a["ttd_kode"]}, nama "{teks(nama)}"; indent 8 tab, kode digeser {a["ttd_spasi"]} spasi')
    else:
        laporan.append(f'Blok tanda tangan: {"jabatan, " if jab else ""}ruang tanda tangan kosong (tanpa kode {a["ttd_kode"]}), nama "{teks(nama)}"; indent 8 tab')
    atur_tembusan(doc, nama, hilda, terlindung, laporan)
    return nama, terlindung


def atur_tembusan(doc, nama, hilda, terlindung, laporan):
    """Tembusan langsung di bawah nama, rata kiri. Tembusan yang sudah ada tidak diubah/dihapus."""
    ps = doc.paragraphs
    i_nama = next(i for i, p in enumerate(ps) if p._p is nama._p)
    i_tem = indeks_tembusan(ps, i_nama)
    if i_tem is None:
        if hilda:
            p1 = paragraf_baru_setelah(nama._p, nama._parent)
            p2 = paragraf_baru_setelah(p1._p, nama._parent)
            p1.add_run('Tembusan:')
            p2.add_run(TEMBUSAN_SEKJEN)
            for p in (p1, p2):
                p.alignment, p.paragraph_format.left_indent = AL.LEFT, Cm(0)
                terlindung.add(p._p)
            laporan.append('Tembusan ditambahkan (Sekretaris Jenderal sebagai laporan) karena penandatangan Hilda Mulyadin dan belum ada Tembusan')
        return
    for p in ps[i_nama + 1:i_tem]:
        if boleh_hapus(p):
            p._p.getparent().remove(p._p)  # tidak ada baris kosong antara nama dan Tembusan
    ps = doc.paragraphs
    i_tem = indeks_tembusan(ps, i_nama)
    for p in ps[i_tem:]:
        terlindung.add(p._p)
        p.alignment = AL.LEFT
    laporan.append('Tembusan yang sudah ada dipertahankan (tidak diubah isinya)')
    if hilda and not any(re.sub(r'\W+', '', TEMBUSAN_SEKJEN).lower() in re.sub(r'\W+', '', p.text).lower() for p in ps[i_tem:]):
        warnai_paragraf(ps[i_tem])
        laporan.append('PERIKSA: penandatangan Hilda Mulyadin tetapi Tembusan tidak memuat "Sekretaris Jenderal (sebagai laporan)"; Tembusan ditandai merah')


# ---------- inti ----------
def rapikan(data, jenis, nomor=None, tgl_surat=None, lengkap=True):
    if jenis not in ATURAN:
        raise Galat(f'Aturan format untuk {jenis or "naskah ini"} belum ada. Saat ini: {", ".join(ATURAN)}.')
    a, laporan = ATURAN[jenis], []
    doc = buka(data)

    w, h = a['kertas']
    for s in doc.sections:
        s.orientation = WD_ORIENT.PORTRAIT
        s.page_width, s.page_height = w, h
    laporan.append(f'Ukuran kertas {round(w.cm, 1)} x {round(h.cm, 1)} cm'.replace('.', ','))
    if a.get('hanya_kertas'):
        tandai_typo(doc, set(), laporan)
        laporan.append(f'Aturan lain untuk {jenis} (margin, font, tanda tangan) belum diberikan, jadi tidak diubah')
        return simpan(doc), laporan

    if not lengkap:
        laporan.append('Versi untuk pimpinan: nomor surat, tanggal surat, dan kode ${ttd_pengirim} tidak diisi')
    else:
        if not (nomor and tgl_surat):
            raise Galat('Versi siap Srikandi butuh nomor surat dan tanggal surat.')
        tgl = tanggal_indo(tgl_surat)
        if a.get('tanggal_di_nomor'):
            laporan.append(f'Nomor dan tanggal diisi: {nomor}, {tgl}' if isi_nomor_tanggal_sd(doc, nomor, tgl) else 'PERIKSA: baris "Nomor :" tidak ditemukan, nomor dan tanggal belum diisi')
        else:
            for label, nilai in (('Nomor', nomor), ('Tanggal', tgl)):
                laporan.append(f'{label} diisi: {nilai}' if isi_header(doc, label, nilai) else f'PERIKSA: baris "{label} :" tidak ditemukan, {label.lower()} belum diisi')

    kop = cek_kop(doc, a, laporan)
    _, terlindung = susun_ttd(doc, a, laporan, lengkap)

    kop_el = {p._p for p in kop} if a.get('lewati_kop') else set()
    for s in doc.sections:
        s.top_margin, s.bottom_margin = Cm(a['atas']), Cm(a['bawah'])
        s.left_margin, s.right_margin = Cm(a['kiri']), Cm(a['kanan'])
    if not kop_el:
        st = doc.styles['Normal']
        st.font.name, st.font.size = a['font'], Pt(a['ukuran'])
        for at in ('asciiTheme', 'hAnsiTheme', 'eastAsiaTheme', 'cstheme'):
            st.element.rPr.rFonts.attrib.pop(qn('w:' + at), None)
        st.paragraph_format.space_before = st.paragraph_format.space_after = Pt(0)
        st.paragraph_format.line_spacing = a['spasi']

    for p in semua_paragraf(doc):
        if p._p in kop_el:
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
    if kop_el:
        laporan.append(f'Kop surat ({len(kop_el)} paragraf di atas baris Nomor) tidak diubah formatnya')
    laporan.append(f'Margin atas/bawah {a["atas"]} cm, kiri/kanan {a["kiri"]} cm; font {a["font"]} {a["ukuran"]}; rata kiri-kanan; spasi {a["spasi"]} tanpa spasi sebelum/sesudah'.replace('.', ','))

    tandai_typo(doc, {p._p for p in kop} | {p._p for p in doc.paragraphs if KODE.match(p.text.strip())}, laporan)
    return simpan(doc), laporan


def simpan(doc):
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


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


def penandatangan_dikenal(doc):
    """Nama penandatangan yang dikenal, dari kemunculan terakhir sebelum Tembusan; '' bila tidak ada."""
    pars = semua_paragraf(doc)
    batas = next((i for i, p in enumerate(pars) if re.match(r'^\s*tembusan\s*:?', p.text, re.I)), len(pars))
    for p in reversed(pars[:batas]):
        for nama, pola in KENAL.items():
            if re.search(pola, p.text, re.I):
                return nama
    return ''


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
    jenis = 'Nota Dinas' if any(b.upper() == 'NOTA DINAS' for b in baris[:20]) else 'Surat Dinas'
    ps = doc.paragraphs
    i_tem = indeks_tembusan(ps)
    lok = lokasi_ttd(ps, i_tem if i_tem is not None else len(ps), jenis == 'Surat Dinas')
    nama = penandatangan_dikenal(doc) or (teks(ps[lok[0]]) if lok else '')
    jabatan = ' '.join(teks(p) for p in ps[lok[1]:lok[2] + 1]) if lok and lok[1] is not None else ''
    hasil = dict(
        jenis=jenis, nomor=nomor, kode=kode, tanggal=iso, hal=hal, ringkas=hal,
        sifat=nilai_label(baris, 'Sifat') or 'Biasa', lampiran='' if lampiran in ('-', '–') else lampiran,
        tujuan=cari_tujuan(baris), penandatangan=nama, jabatan=jabatan)
    hasil['peringatan'] = [f'{k} tidak ditemukan di dokumen' for k, v in
                           (('Nomor', nomor), ('Hal', hal), ('Tujuan (Yth.)', hasil['tujuan']), ('Penandatangan', nama)) if not v]
    return hasil


# ---------- Surat masuk: baca isi surat untuk Lembar Disposisi ----------
SIFAT = ['Biasa', 'Penting', 'Rahasia', 'Segera']
_BLN_RE = 'Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember'
TGL_RE = re.compile(rf'(\d{{1,2}})\s+({_BLN_RE})\s+(\d{{4}})', re.I)
JABATAN_RE = re.compile(r'\b(a\.?n\.?|u\.?b\.?|plt|plh|pj|kepala|direktur|sekretaris|inspektur|menteri|wakil|ketua|koordinator|jenderal|kepala biro|kantor|biro|pusat|bagian|subbagian|pelaksana)\b', re.I)
LABEL_SAJA = re.compile(r'^(Nomor|Sifat|Lampiran|Hal|Perihal)\s*[:：]?$', re.I)
BERHENTI_HAL = re.compile(r'^(Yth|Kepada|Lampiran|Sifat|Nomor|Dengan|Sehubungan|di\s|Jakarta)', re.I)


def teks_surat(data):
    """Teks dari PDF (lapisan teks) atau Word. PDF hasil scan tidak punya teks, jadi hasilnya kosong."""
    if data[:4] == b'%PDF':
        try:
            from pypdf import PdfReader
            baris = [(p.extract_text() or '') for p in PdfReader(io.BytesIO(data)).pages[:6]]
        except Exception as e:
            raise Galat('PDF tidak bisa dibaca (rusak atau terkunci sandi). Isi data manual.') from e
        return '\n'.join(baris)
    if zipfile.is_zipfile(io.BytesIO(data)):
        doc = buka(data)
        baris = [p.text for p in doc.paragraphs]
        for t in doc.tables:
            for r in t.rows:
                baris.extend(c.text for c in r.cells)
        return '\n'.join(baris)
    raise Galat('Format file belum bisa dibaca otomatis (pakai PDF atau Word). Isi data manual.')


def _baris_bersih(teks):
    ls = [re.sub(r'\s+', ' ', l.replace('\xa0', ' ')).strip() for l in teks.splitlines()]
    ls = [l for l in ls if l]
    hasil, i = [], 0
    while i < len(ls):   # PDF kadang memecah "Nomor : X" jadi beberapa baris
        l = ls[i]
        if LABEL_SAJA.match(l) and i + 1 < len(ls) and (ls[i + 1].startswith((':', '：')) or l.endswith((':', '：'))) and not LABEL_SAJA.match(ls[i + 1]):
            l = l.rstrip(':：').strip() + ' : ' + ls[i + 1].lstrip(':：').strip(); i += 1
        hasil.append(l); i += 1
    return hasil


def _iso(m):
    return f'{int(m.group(3)):04d}-{[b.lower() for b in _BLN_RE.split("|")].index(m.group(2).lower()) + 1:02d}-{int(m.group(1)):02d}'


def ekstrak_masuk(teks):
    """Tebak isian Lembar Disposisi dari teks surat: sifat, nomor, tanggal surat, asal (jabatan penandatangan), perihal. Selalu diperiksa pengguna."""
    ls, catatan = _baris_bersih(teks), []
    if not ls:
        return dict(sifat=[], nomor_surat='', tgl_surat='', asal='', perihal='',
                    catatan=['Tidak ada teks yang bisa dibaca (kemungkinan hasil scan). Isi data manual.'])

    def nilai(label):
        for i, l in enumerate(ls):
            m = re.match(rf'^(?:{label})\s*[:：]\s*(.*)$', l, re.I)
            if m:
                return i, m.group(1).strip()
        return None, ''

    _, sf = nilai('Sifat')
    sifat = [x for x in SIFAT if re.search(rf'\b{x}\b', sf, re.I)]
    if not sifat:
        catatan.append('Sifat surat tidak terbaca' + (f' ("{sf}")' if sf else '') + ', diisi Biasa. Periksa.')
        sifat = ['Biasa']

    _, nomor = nilai('Nomor|No\\.?')
    nomor = re.split(r'\s+(?=[A-Z][a-z]+,\s*\d)', nomor)[0].strip()
    if not nomor:
        catatan.append('Nomor surat tidak terbaca.')

    i, hal = nilai('Hal|Perihal')
    if i is not None:
        for l in ls[i + 1:i + 4]:
            if BERHENTI_HAL.match(l) or LABEL_SAJA.match(l):
                break
            hal += ' ' + l
    hal = hal.strip()
    if not hal:
        catatan.append('Perihal tidak terbaca.')

    tgl, asal = '', ''
    for i, l in enumerate(ls):
        m = re.match(r'^[A-Za-z .]+,\s*' + TGL_RE.pattern + r'$', l, re.I)
        if not m:
            continue
        mt = TGL_RE.search(l)
        tgl = tgl or _iso(mt)
        jab = []
        for nxt in ls[i + 1:i + 5]:
            if JABATAN_RE.search(nxt) and not nxt.lower().startswith(('tembusan', 'dokumen')):
                jab.append(nxt.rstrip(',').strip())
            else:
                break
        if jab:
            asal = ' '.join(jab)
            break
    if not tgl:
        m = TGL_RE.search(teks)
        tgl = _iso(m) if m else ''
    if not tgl:
        catatan.append('Tanggal surat tidak terbaca.')
    if not asal:
        for l in reversed(ls):
            if l.endswith(',') and JABATAN_RE.search(l):
                asal = l.rstrip(',').strip(); break
    if not asal:
        catatan.append('Asal (jabatan penandatangan) tidak terbaca.')
    return dict(sifat=sifat, nomor_surat=nomor, tgl_surat=tgl, asal=asal, perihal=hal, catatan=catatan)


# Isi tetap Lembar Disposisi. Ubah daftar ini bila ada pergantian pegawai atau pilihan disposisi.
DISPO_JUDUL = ('LEMBAR DISPOSISI', 'KEPALA BIRO KEUANGAN DAN BMN')
DISPO_PILIHAN = ['Siapkan Bahan / Telaah / Jawaban', 'Untuk perhatian / Diketahui', 'Pelajari dan Koordinasikan', 'Diproses / Ditindaklanjuti',
                 'Difasilitasi', 'Wakili', 'Dampingi Saya', 'Jadwalkan', 'Arsipkan / File']
DISPO_TUJUAN = ['Kabag Keuangan', 'Kabag Barang Milik Negara', 'Kepala Subbagian Tata Usaha', 'Estorina Lambok D', 'Lianfi Ratna Pury',
                'Taufiq Hidayat', 'Efran Siswanto', 'Suganda Parmanto Tanjung', '...................................']


def tgl_indo_iso(iso):
    return f'{iso[8:10]} {BULAN[int(iso[5:7]) - 1]} {iso[:4]}' if re.fullmatch(r'\d{4}-\d{2}-\d{2}', iso or '') else ''


def buat_disposisi(d):
    """Lembar Disposisi (.xlsx) dari d = {indeks, tgl_diterima, sifat[], nomor_surat, tgl_surat, asal, perihal}."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import range_boundaries
    wb = Workbook(); ws = wb.active; ws.title = 'Disposisi'
    for kol, w in zip('ABCDEF', (18, 17, 16, 17, 17, 14)):
        ws.column_dimensions[kol].width = w
    tipis = Side(style='thin', color='000000')
    sifat = set(d.get('sifat') or [])

    def blok(rng, teks='', bold=False, italic=False, size=10, h='left', v='center', indent=0, putih=False, hitam=False, gabung=True):
        k1, b1, k2, b2 = range_boundaries(rng if ':' in rng else f'{rng}:{rng}')
        if gabung and (k1, b1) != (k2, b2):
            ws.merge_cells(start_row=b1, start_column=k1, end_row=b2, end_column=k2)
        c = ws.cell(b1, k1); c.value = teks
        c.font = Font(name='Arial', size=size, bold=bold, italic=italic, color='FFFFFF' if putih else '000000')
        c.alignment = Alignment(horizontal=h, vertical=v, wrap_text=True, indent=indent)
        for r in range(b1, b2 + 1):
            for k in range(k1, k2 + 1):
                t = ws.cell(r, k)
                if hitam:
                    t.fill = PatternFill('solid', fgColor='000000')
                t.border = Border(top=tipis if r == b1 else None, bottom=tipis if r == b2 else None, left=tipis if k == k1 else None, right=tipis if k == k2 else None)

    def tinggi(baris, h):
        for r in baris if isinstance(baris, range) else (baris,):
            ws.row_dimensions[r].height = h

    blok('A1:F1', 'KEMENTERIAN HAK ASASI MANUSIA REPUBLIK INDONESIA', bold=True, size=12, h='center'); tinggi(1, 28)
    blok('A2:D3', f'{DISPO_JUDUL[0]}\n{DISPO_JUDUL[1]}', bold=True, size=11, h='center')
    blok('E2:F2', 'Indeks Kode/Agenda', bold=True, putih=True, hitam=True, h='center')
    blok('E3:F3', d.get('indeks') or '', bold=True, putih=True, hitam=True, h='center'); tinggi(range(2, 4), 22)

    cek = lambda n: f"{'☑' if n in sifat else '☐'} {n}"
    blok('A4', 'Tgl. Diterima :', h='center'); blok('A5', tgl_indo_iso(d.get('tgl_diterima')), h='center')
    blok('B4', cek('Biasa'), indent=1); blok('C4', cek('Penting'), indent=1)
    blok('B5', cek('Rahasia'), indent=1); blok('C5', cek('Segera'), indent=1)
    blok('D4:F4', 'Tgl. Penyelesaian :', h='center'); blok('D5:F5'); tinggi(range(4, 6), 20)

    blok('A6', 'No. Surat', indent=1); blok('B6:F6', d.get('nomor_surat') or '', indent=1)
    blok('A7', 'Tgl. Surat', indent=1); blok('B7:F7', tgl_indo_iso(d.get('tgl_surat')), indent=1)
    blok('A8', 'Asal', indent=1); blok('B8:F8', d.get('asal') or '', indent=1)
    tinggi(range(6, 8), 22); tinggi(8, 32)
    blok('A9:F9', 'Isi Ringkas :', bold=True, indent=1); tinggi(9, 20)
    blok('A10:F12', d.get('perihal') or '', size=11, h='center'); tinggi(range(10, 13), 26)

    blok('A13:C13', 'DISPOSISI :', bold=True, indent=1); blok('D13:F13', 'DITERUSKAN KEPADA :', bold=True, indent=1); tinggi(13, 20)
    mulai, akhir = 14, 14 + len(DISPO_TUJUAN) * 2 - 1   # daftar tujuan dua baris per butir
    blok(f'A{mulai}:C{akhir}', gabung=False); blok(f'D{mulai}:F{akhir}', gabung=False); tinggi(range(mulai, akhir + 1), 17)
    for i, t in enumerate(DISPO_PILIHAN):
        r = mulai + i + 1
        ws.merge_cells(f'A{r}:C{r}'); c = ws[f'A{r}']; c.value = f'☐ {t}'; c.font = Font(name='Arial', size=10); c.alignment = Alignment(vertical='center', indent=2)
    for i, t in enumerate(DISPO_TUJUAN):
        r = mulai + i * 2 + 1
        ws.merge_cells(f'D{r}:F{r}'); c = ws[f'D{r}']; c.value = f'☐ {t}'; c.font = Font(name='Arial', size=10); c.alignment = Alignment(vertical='center', indent=2)

    n1 = akhir + 1
    blok(f'A{n1}:F{n1}', 'INSTRUKSI / INFORMASI :', bold=True, indent=1); tinggi(n1, 20)
    blok(f'A{n1 + 1}:F{n1 + 4}'); tinggi(range(n1 + 1, n1 + 5), 20)
    n2 = n1 + 5
    blok(f'A{n2}:D{n2}', 'Sesudah digunakan harap segera dikembalikan', h='center')
    blok(f'E{n2}:F{n2 + 2}', 'Paraf', bold=True, italic=True, h='center', v='top')
    blok(f'A{n2 + 1}', 'Kepada', indent=1); blok(f'B{n2 + 1}:D{n2 + 1}')
    blok(f'A{n2 + 2}', 'Tanggal', indent=1); blok(f'B{n2 + 2}:D{n2 + 2}'); tinggi(range(n2, n2 + 3), 20)

    ws.sheet_view.showGridLines = False
    ws.print_area = f'A1:F{n2 + 2}'
    ws.page_setup.paperSize = 9; ws.page_setup.orientation = 'portrait'
    ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 1; ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_options.horizontalCentered = True
    ws.page_margins.left = ws.page_margins.right = 0.5; ws.page_margins.top = ws.page_margins.bottom = 0.6
    buf = io.BytesIO(); wb.save(buf)
    return buf.getvalue()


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
        if not sesi_valid(self.headers.get('cookie')):
            return self._kirim(401, {'error': 'Sesi habis, silakan masuk lagi'})
        try:
            b = json.loads(self.rfile.read(int(self.headers.get('content-length') or 0)))
            if b.get('aksi') == 'disposisi':
                return self._kirim(200, {'file': base64.b64encode(buat_disposisi(b)).decode()})
            if b.get('aksi') == 'baca_masuk':
                return self._kirim(200, ekstrak_masuk(teks_surat(base64.b64decode(b['file']))))
            if b.get('aksi') == 'baca':
                return self._kirim(200, baca(base64.b64decode(b['file'])))
            hasil, laporan = rapikan(base64.b64decode(b['file']), b.get('jenis'), b.get('nomor'), b.get('tgl_surat'), b.get('lengkap') is not False)
            self._kirim(200, {'file': base64.b64encode(hasil).decode(), 'laporan': laporan})
        except Galat as e:
            self._kirim(400, {'error': str(e)})
        except Exception as e:
            print('rapikan gagal:', repr(e))
            self._kirim(500, {'error': 'Gagal memproses file'})
