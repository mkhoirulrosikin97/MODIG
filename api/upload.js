import { sql, handler, hariIni } from '../lib/db.js';
import { mulaiUnggahan, sampahkanFile, idFolder, ekstensi, namaFileAman, FOLDER_MASUK_BAWAAN } from '../lib/drive.js';
import { namaBerkas } from '../lib/nama.js';
import { kodeIndeks } from '../lib/disposisi.js';

// POST /api/upload?id=<id surat>  body JSON { nama: "<nama file asli>", lampiran?: true }
// POST /api/upload?masuk=<id surat masuk>  body JSON { nama, dispo?: true }   (dispo = scan lembar disposisi)
// lampiran: true = file lampiran; disimpan di folder bulan/jenis yang SAMA dengan surat, namanya TETAP sama dengan file aslinya.
// Membuat folder bulan/jenis di Drive bila belum ada, lalu memberi alamat sesi unggah. Browser mengirim isi file langsung ke alamat itu
// (tanpa batas ukuran dari Vercel), lalu menyimpan link hasilnya ke surat lewat PATCH /api/surat.
export default handler(async (req, res) => {
  // DELETE /api/upload?id=<id surat>&link=<link file>: file ke Sampah Drive. Hanya file yang tercatat di surat itu (link surat atau lampiran), bukan file Drive sembarang.
  if (req.method === 'DELETE') {
    const [s] = await sql.query('select link, lampiran from surat where id = $1', [+req.query.id]);
    const link = String(req.query.link || '');
    const fid = (/\/d\/([\w-]+)/.exec(link) || /[?&]id=([\w-]+)/.exec(link) || [])[1];
    if (!s || !fid || (s.link !== link && !(s.lampiran || []).some((l) => l.link === link))) return res.status(404).json({ error: 'File itu tidak tercatat di surat ini' });
    try { await sampahkanFile(fid); } catch (e) { return res.status(502).json({ error: e.message }); }
    return res.json({ ok: true });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung' });
  const asli = String(req.body?.nama || '').trim() || 'surat'; // nama bebas, tanpa pengecekan

  // Surat masuk: ?masuk=<id> (file surat) atau ?masuk=<id> + { dispo: true } (scan lembar disposisi). Folder: <folder Surat Masuk> / <bulan tanggal diterima> (DRIVE_FOLDER_MASUK_ID, bawaan di lib/drive.js), tanpa folder jenis.
  if (req.query.masuk) {
    const indukMasuk = idFolder(process.env.DRIVE_FOLDER_MASUK_ID) || FOLDER_MASUK_BAWAAN;
    const [m] = await sql.query("select no_indeks, tahun, perihal, nomor_surat, to_char(tgl_diterima,'YYYY-MM-DD') tgl_diterima from surat_masuk where id = $1", [+req.query.masuk]);
    if (!m) return res.status(404).json({ error: 'Surat masuk tidak ditemukan' });
    const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
    const origin = req.headers.origin || `${proto}://${req.headers.host}`;
    const e = ekstensi(asli), hal = (m.perihal || m.nomor_surat || asli.replace(/\.[^.]+$/, '')).replace(/\s+/g, ' ').trim();
    const nama = namaFileAman(`${req.body?.dispo ? 'Disposisi ' : ''}${kodeIndeks(m.no_indeks, m.tgl_diterima)}_${hal}${e ? '.' + e : ''}`);
    try { return res.json({ ...(await mulaiUnggahan({ nama, jenis: 'Surat Masuk', tglSurat: m.tgl_diterima, induk: indukMasuk, origin, tanpaJenis: true })), nama }); }
    catch (e) { return res.status(502).json({ error: e.message }); }
  }

  const induk = idFolder(process.env.DRIVE_FOLDER_ID);
  if (!induk) return res.status(500).json({ error: 'DRIVE_FOLDER_ID belum diatur di server' });
  const [s] = await sql.query('select id, nomor, perihal, jenis, to_char(tgl_surat,\'YYYY-MM-DD\') tgl_surat, to_char(tgl_masuk,\'YYYY-MM-DD\') tgl_masuk from surat where id = $1', [+req.query.id]);
  if (!s) return res.status(404).json({ error: 'Surat tidak ditemukan' });

  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  const origin = req.headers.origin || `${proto}://${req.headers.host}`;
  // Nama di Drive mengikuti aturan penamaan surat (lib/nama.js) tanpa imbuhan apa pun; ekstensi tetap dari file yang diunggah.
  const e = ekstensi(asli);
  const nama = req.body?.lampiran ? namaFileAman(asli) : s.nomor ? namaBerkas(s, e ? '.' + e : '') : namaFileAman(asli);
  try {
    res.json({ ...(await mulaiUnggahan({ nama, jenis: s.jenis, tglSurat: s.tgl_surat || s.tgl_masuk || hariIni(), induk, origin })), nama });
  } catch (e) { res.status(502).json({ error: e.message }); }
}, { baca: ['arsip', 'suratmasuk'], tulis: ['arsip', 'suratmasuk'] });
