import { sql, COLS, handler, hariIni } from '../lib/db.js';
import { JENIS, grupOf, buatNomor } from '../lib/nomor.js';

const STATUS = ['Menunggu TTD', 'Ditandatangani', 'Terkirim', 'Selesai', 'Ditolak', 'Batal'];
const BOOL = ['pengawas', 'administrator', 'pimti_pratama'];
const TEKS = ['perihal', 'asal', 'penandatangan', 'tujuan', 'pimti_madya', 'pengirim', 'penerima', 'link', 'ket', 'arsip', 'status'];
const TGL = ['tgl_masuk', 'tgl_kirim', 'tgl_terima'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const bersih = (v) => (typeof v === 'string' ? v.trim() || null : null);
const gagal = (res, msg) => res.status(400).json({ error: msg });

export default handler(async (req, res) => {
  const b = req.body || {};

  if (req.method === 'GET' && req.query.preview) {
    // Perkiraan nomor berikutnya tanpa menaikkan counter; nomor pasti baru terbit saat disimpan.
    const { jenis, tgl_surat } = req.query, kode = (req.query.kode || '').toUpperCase();
    if (!JENIS.includes(jenis) || !DATE.test(tgl_surat || '')) return res.json({ nomor: null });
    const [[ada], [c]] = await Promise.all([
      sql.query('select 1 from klasifikasi where kode = $1', [kode]),
      sql.query('select last from counter where grup = $1 and kode = $2 and tahun = $3', [grupOf(jenis), kode, +tgl_surat.slice(0, 4)]),
    ]);
    return res.json({ nomor: ada ? buatNomor(jenis, kode, (c?.last ?? 0) + 1, tgl_surat) : null });
  }

  if (req.method === 'GET') {
    const { q, unit, status, jenis } = req.query;
    const page = Math.max(1, +req.query.page || 1);
    const p = [], w = ['true'];
    const tambah = (cond, v) => { p.push(v); w.push(cond.replaceAll('?', '$' + p.length)); };
    if (q) tambah('(nomor ilike ? or perihal ilike ? or tujuan ilike ?)', `%${q}%`);
    if (unit) tambah('unit = ?', unit);
    // default: hanya surat bernomor; jenis '-' = baris tanpa nomor (surat turunan Sekjen dsb.)
    if (jenis === '-') w.push('nomor is null'); else { w.push('nomor is not null'); if (jenis) tambah('jenis = ?', jenis); }
    if (status === '-') w.push('status is null'); else if (status) tambah('status = ?', status);
    const where = w.join(' and ');
    const [rows, [{ total }]] = await Promise.all([
      sql.query(`select ${COLS} from surat where ${where} order by tgl_surat desc nulls last, id desc limit 50 offset ${(page - 1) * 50}`, p),
      sql.query(`select count(*)::int total from surat where ${where}`, p),
    ]);
    return res.json({ rows, total });
  }

  if (req.method === 'POST') {
    const kode = (bersih(b.kode) || '').toUpperCase();
    if (!JENIS.includes(b.jenis)) return gagal(res, 'Jenis naskah tidak valid');
    if (!DATE.test(b.tgl_surat || '')) return gagal(res, 'Tanggal surat tidak valid');
    // Nomor Surat Dinas/Perintah tidak memuat tahun; urutan di-reset per tahun, jadi tanggal harus di tahun berjalan.
    if (b.tgl_surat.slice(0, 4) !== hariIni().slice(0, 4)) return gagal(res, 'Tanggal surat harus di tahun berjalan');
    if (!bersih(b.perihal)) return gagal(res, 'Perihal wajib diisi');
    const tgl = {};
    for (const k of ['tgl_masuk', 'tgl_kirim', 'tgl_terima']) {
      const v = bersih(b[k]);
      if (v && !DATE.test(v)) return gagal(res, `${k} tidak valid`);
      tgl[k] = v;
    }
    const ada = await sql.query(`select 1 from klasifikasi where kode = $1 and kode ~ '^[A-Z]+\\.\\d+\\.\\d+$'`, [kode]);
    if (!ada.length) return gagal(res, 'Kode klasifikasi tidak ditemukan');

    const [{ last }] = await sql.query(
      `insert into counter(grup,kode,tahun,last) values ($1,$2,$3,1)
       on conflict (grup,kode,tahun) do update set last = counter.last + 1 returning last`,
      [grupOf(b.jenis), kode, +b.tgl_surat.slice(0, 4)]);
    const nomor = buatNomor(b.jenis, kode, last, b.tgl_surat);
    // Nomor diambil dulu, surat belum tentu sudah ditandatangani: status awal "Menunggu TTD", link/status diisi lewat edit.
    const [row] = await sql.query(
      `insert into surat(unit,tgl_masuk,tgl_surat,jenis,kode,nomor,perihal,asal,penandatangan,tujuan,pengirim,tgl_kirim,penerima,tgl_terima,status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'Menunggu TTD') returning ${COLS}`,
      [kode.split('.')[0], tgl.tgl_masuk || hariIni(), b.tgl_surat, b.jenis, kode, nomor, bersih(b.perihal), bersih(b.asal), bersih(b.penandatangan),
       bersih(b.tujuan), bersih(b.pengirim), tgl.tgl_kirim, bersih(b.penerima), tgl.tgl_terima]);
    return res.status(201).json(row);
  }

  if (req.method === 'PATCH') {
    const sets = [], p = [];
    const set = (k, v) => { p.push(v); sets.push(`${k} = $${p.length}`); };
    for (const k of TEKS) if (k in b) set(k, bersih(b[k]));
    for (const k of TGL) if (k in b) { const v = bersih(b[k]); if (v && !DATE.test(v)) return gagal(res, `${k} tidak valid`); set(k, v); }
    for (const k of BOOL) if (k in b) set(k, b[k] === true);
    if ('perihal' in b && !bersih(b.perihal)) return gagal(res, 'Perihal wajib diisi');
    if (b.status && !STATUS.includes(b.status)) return gagal(res, 'Status tidak valid');
    if (!sets.length) return gagal(res, 'Tidak ada yang diubah');
    p.push(+req.query.id);
    const [row] = await sql.query(`update surat set ${sets.join(', ')} where id = $${p.length} returning ${COLS}`, p);
    return row ? res.json(row) : res.status(404).json({ error: 'Surat tidak ditemukan' });
  }

  res.status(405).json({ error: 'Method tidak didukung' });
});
