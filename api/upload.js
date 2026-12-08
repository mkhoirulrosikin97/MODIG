import { sql, handler, hariIni } from '../lib/db.js';
import { mulaiUnggahan, idFolder, ekstensi, namaFileAman } from '../lib/drive.js';
import { namaBerkas, namaLampiran } from '../lib/nama.js';

// POST /api/upload?id=<id surat>  body JSON { nama: "<nama file asli>", lampiran?: true }
// lampiran: true = file lampiran; disimpan di folder bulan/jenis yang SAMA dengan surat, namanya "<nama surat>_Lampiran-<urutan>_<nama asli>" (lib/nama.js).
// Membuat folder bulan/jenis di Drive bila belum ada, lalu memberi alamat sesi unggah. Browser mengirim isi file langsung ke alamat itu
// (tanpa batas ukuran dari Vercel), lalu menyimpan link hasilnya ke surat lewat PATCH /api/surat.
export default handler(async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung' });
  const induk = idFolder(process.env.DRIVE_FOLDER_ID);
  if (!induk) return res.status(500).json({ error: 'DRIVE_FOLDER_ID belum diatur di server' });
  const asli = String(req.body?.nama || '').trim() || 'surat'; // nama bebas, tanpa pengecekan

  const [s] = await sql.query('select id, nomor, perihal, jenis, to_char(tgl_surat,\'YYYY-MM-DD\') tgl_surat, to_char(tgl_masuk,\'YYYY-MM-DD\') tgl_masuk, jsonb_array_length(lampiran) n_lampiran from surat where id = $1', [+req.query.id]);
  if (!s) return res.status(404).json({ error: 'Surat tidak ditemukan' });

  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  const origin = req.headers.origin || `${proto}://${req.headers.host}`;
  // Nama di Drive mengikuti aturan penamaan surat (lib/nama.js) tanpa imbuhan apa pun; ekstensi tetap dari file yang diunggah.
  const e = ekstensi(asli);
  const nama = req.body?.lampiran ? namaFileAman(namaLampiran(s, s.n_lampiran + 1, asli)) : s.nomor ? namaBerkas(s, e ? '.' + e : '') : namaFileAman(asli);
  try {
    res.json({ ...(await mulaiUnggahan({ nama, jenis: s.jenis, tglSurat: s.tgl_surat || s.tgl_masuk || hariIni(), induk, origin })), nama });
  } catch (e) { res.status(502).json({ error: e.message }); }
}, ['arsip']);
