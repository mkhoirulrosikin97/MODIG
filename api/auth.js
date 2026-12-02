import { sesiValid, passwordBenar, cookieMasuk, cookieKeluar } from '../lib/auth.js';

// GET  /api/auth                       -> { masuk: true/false }   (dipakai halaman untuk memilih layar login atau aplikasi)
// POST /api/auth {password}            -> pasang cookie sesi
// POST /api/auth {aksi: 'keluar'}      -> hapus cookie sesi (logout)
export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.json({ masuk: sesiValid(req) });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung' });

  const b = req.body || {};
  if (b.aksi === 'keluar') {
    res.setHeader('Set-Cookie', cookieKeluar(req));
    return res.json({ ok: true });
  }
  if (!process.env.APP_PASSWORD) return res.status(500).json({ error: 'APP_PASSWORD belum diatur di server' });
  if (!passwordBenar(b.password)) {
    await new Promise((ok) => setTimeout(ok, 700)); // jeda kecil memperlambat tebak-tebakan password
    return res.status(401).json({ error: 'Password salah' });
  }
  res.setHeader('Set-Cookie', cookieMasuk(req));
  res.json({ ok: true });
};
