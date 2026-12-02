import { sql, COLS, handler, hariIni } from '../lib/db.js';
import { unggah, idFolder, namaFileAman, ekstensi, MAKS_BYTE } from '../lib/drive.js';

// POST /api/upload?id=<id surat>   body = isi file mentah (application/octet-stream), nama asli di header x-nama-file (di-encodeURIComponent).
// File disimpan ke Google Drive: bulan -> jenis naskah, lalu kolom link surat otomatis terisi.
export default handler(async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung' });
  const induk = idFolder(process.env.DRIVE_FOLDER_ID);
  if (!induk) return res.status(500).json({ error: 'DRIVE_FOLDER_ID belum diatur di server' });
  const isi = req.body;
  if (!Buffer.isBuffer(isi) || !isi.length) return res.status(400).json({ error: 'File kosong atau tidak terbaca' });
  if (isi.length > MAKS_BYTE) return res.status(413).json({ error: 'File terlalu besar, maksimal 4 MB' });
  let asli = '';
  try { asli = decodeURIComponent(req.headers['x-nama-file'] || ''); } catch { /* nama rusak: pakai nama bawaan */ }
  if (!ekstensi(asli)) return res.status(400).json({ error: 'Nama file tidak valid' });

  const [s] = await sql.query('select id, nomor, jenis, to_char(tgl_surat,\'YYYY-MM-DD\') tgl_surat, to_char(tgl_masuk,\'YYYY-MM-DD\') tgl_masuk from surat where id = $1', [+req.query.id]);
  if (!s) return res.status(404).json({ error: 'Surat tidak ditemukan' });

  const nama = namaFileAman(s.nomor ? `${s.nomor} - ${asli}` : asli);
  let hasil;
  try {
    hasil = await unggah({ isi, nama, jenis: s.jenis, tglSurat: s.tgl_surat || s.tgl_masuk || hariIni(), induk });
  } catch (e) { return res.status(502).json({ error: e.message }); }

  const [row] = await sql.query(`update surat set link = $1 where id = $2 returning ${COLS}`, [hasil.link, s.id]);
  res.json({ ...hasil, surat: row });
});
