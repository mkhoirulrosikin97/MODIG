"""Baca Excel penomoran -> db/seed.json. Pakai: python scripts/xlsx_to_seed.py file.xlsx"""
import sys, json, re, datetime as dt, collections
import openpyxl

src = sys.argv[1]
wb = openpyxl.load_workbook(src, data_only=True)  # data_only: ambil hasil rumus nomor surat

def s(v):
    if v is None: return None
    v = str(v).strip()
    return v or None

def d(v):
    return v.strftime('%Y-%m-%d') if isinstance(v, (dt.datetime, dt.date)) else None

surat, bad_dates = [], []
for ws in wb:
    if ws.title == 'Klasifikasi': continue
    # sel yang di-merge hanya terisi di sel kiri-atas; salin ke seluruh range
    merged = {}
    for rg in ws.merged_cells.ranges:
        v = ws.cell(rg.min_row, rg.min_col).value
        for r in range(rg.min_row, rg.max_row + 1):
            for c in range(rg.min_col, rg.max_col + 1): merged[(r, c)] = v
    for r in range(2, ws.max_row + 1):
        row = [merged.get((r, c), ws.cell(r, c).value) for c in range(1, 23)]
        if not s(row[6]) and not s(row[5]): continue  # tanpa perihal & nomor = baris kosong
        for i in (1, 2, 15, 17):
            if row[i] is not None and d(row[i]) is None: bad_dates.append((ws.title, r, row[i]))
        surat.append(dict(
            unit=ws.title, tgl_masuk=d(row[1]), tgl_surat=d(row[2]), jenis=s(row[3]), kode=s(row[4]),
            nomor=s(row[5]), perihal=s(row[6]), asal=s(row[7]), penandatangan=s(row[8]), tujuan=s(row[9]),
            pengawas=row[10] is True, administrator=row[11] is True, pimti_pratama=row[12] is True,
            pimti_madya=s(row[13]), pengirim=s(row[14]), tgl_kirim=d(row[15]), penerima=s(row[16]),
            tgl_terima=d(row[17]), link=s(row[18]), ket=s(row[19]), arsip=s(row[20]), status=s(row[21])))

# Klasifikasi: kolom A = kode induk (PR / PR.01), kolom B = sisa kode (01.01), C = uraian
kl, prefix = {}, None
for a, b, c, *_ in wb['Klasifikasi'].iter_rows(values_only=True):
    a, b, c = s(a), s(b), s(c)
    if a:
        code = re.sub(r'\s+', '.', a)
        prefix = re.match(r'[A-Z]+', code).group(0)
        if c: kl[code] = c
    elif b and c:
        kl[f'{prefix}.{b}'] = c

json.dump(dict(surat=surat, klasifikasi=[dict(kode=k, uraian=v) for k, v in kl.items()]),
          open('db/seed.json', 'w'), ensure_ascii=False)
print('surat', len(surat), '| klasifikasi', len(kl), '| tanggal tidak valid', bad_dates[:10], len(bad_dates))
print('tanpa nomor:', sum(1 for x in surat if not x['nomor']))
print('jenis:', collections.Counter(x['jenis'] for x in surat))
print('status:', collections.Counter(x['status'] for x in surat))
leaf = {k for k in kl if k.count('.') == 2}
miss = collections.Counter(x['kode'] for x in surat if x['kode'] and x['kode'] not in leaf)
print('kode di data tapi tidak di Klasifikasi:', dict(miss))
print('tahun tgl_surat:', collections.Counter((x['tgl_surat'] or '')[:4] for x in surat if x['nomor']))
