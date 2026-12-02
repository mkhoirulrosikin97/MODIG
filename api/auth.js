import { sesiValid, passwordBenar, usernameBenar, cookieMasuk, cookieKeluar, cookieNama, cookieNamaKeluar, namaPengguna, bersihNama } from '../lib/auth.js';

// GET  /api/auth                       -> { masuk, nama }          (dipakai halaman untuk memilih layar login atau aplikasi)
// POST /api/auth {username, password} -> pasang cookie sesi
// POST /api/auth {aksi: 'keluar'}      -> hapus cookie sesi (logout)
export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const masuk = sesiValid(req);
    return res.json({ masuk, nama: masuk ? namaPengguna(req) : '' });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung' });

  const b = req.body || {};
  if (b.aksi === 'keluar') {
    res.setHeader('Set-Cookie', [cookieKeluar(req), cookieNamaKeluar(req)]);
    return res.json({ ok: true });
  }
  if (!process.env.APP_PASSWORD) return res.status(500).json({ error: 'APP_PASSWORD belum diatur di server' });
  // Pesan sama untuk username atau password yang salah, supaya orang luar tidak bisa menebak username lewat pesan galat.
  const userOk = usernameBenar(b.username), passOk = passwordBenar(b.password);
  if (!userOk || !passOk) {
    await new Promise((ok) => setTimeout(ok, 700)); // jeda kecil memperlambat tebak-tebakan
    return res.status(401).json({ error: 'Username atau password salah' });
  }
  const nama = bersihNama(b.username);
  res.setHeader('Set-Cookie', [cookieMasuk(req), cookieNama(req, process.env.APP_USERNAME || nama)]);
  res.json({ ok: true, nama: bersihNama(process.env.APP_USERNAME || nama) });
};
