import { sql, pengguna, tabelPengguna } from '../lib/db.js';
import { passwordBenar, usernameBenar, cookieMasuk, cookieKeluar, cookieNama, cookieNamaKeluar, cookieId, cookieIdKeluar, bersihNama } from '../lib/auth.js';
import { menuBoleh, hashPassword, cekPassword, bersihUsername, usernameSah, passwordSah, bersihNamaLengkap } from '../lib/akses.js';

// GET  /api/auth                                          -> { masuk, nama, username, peran, menu }   (layar login atau aplikasi, dan menu yang boleh dibuka)
// POST /api/auth {username, password}                    -> masuk: akun server (APP_USERNAME/APP_PASSWORD = admin utama) atau akun terdaftar yang sudah disetujui admin
// POST /api/auth {aksi:'daftar', username, nama, password, alasan} -> ajukan akses; baru bisa masuk setelah admin menyetujui
// POST /api/auth {aksi:'keluar'}                         -> hapus cookie sesi (logout)
const MAKS_MENUNGGU = 50;                          // batas permintaan yang belum diproses, supaya halaman daftar tidak bisa dibanjiri
const tunda = () => new Promise((ok) => setTimeout(ok, 700));   // jeda kecil memperlambat tebak-tebakan
const info = (p) => ({ nama: p.nama, username: p.username, peran: p.peran, menu: p.menu });
const SALAH = 'Username atau password salah';
const KABAR = {
  menunggu: 'Permintaan akses Anda belum disetujui admin. Silakan tunggu.',
  ditolak: 'Permintaan akses Anda ditolak. Hubungi admin bila ada kekeliruan.',
  nonaktif: 'Akun Anda dinonaktifkan. Hubungi admin.',
};

export default async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const p = await pengguna(req).catch(() => null);
    return res.json(p ? { masuk: true, ...info(p) } : { masuk: false, nama: '' });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung' });

  const b = req.body || {};
  if (b.aksi === 'keluar') {
    res.setHeader('Set-Cookie', [cookieKeluar(req), cookieNamaKeluar(req), cookieIdKeluar(req)]);
    return res.json({ ok: true });
  }
  if (!process.env.APP_PASSWORD) return res.status(500).json({ error: 'APP_PASSWORD belum diatur di server' });
  try {
    if (b.aksi === 'daftar') return await daftar(b, res);

    const username = bersihUsername(b.username);
    // 1) Akun server: selalu admin utama (tidak ada di tabel pengguna, jadi tidak bisa dikunci dari luar).
    if (usernameBenar(b.username) && passwordBenar(b.password)) {
      const nama = bersihNama(process.env.APP_USERNAME || b.username) || 'admin';
      res.setHeader('Set-Cookie', [cookieMasuk(req), cookieId(req, { jenis: 'e', username: nama }), cookieNama(req, nama)]);
      return res.json({ ok: true, ...info({ nama, username: nama, peran: 'admin', menu: menuBoleh('admin') }) });
    }
    // 2) Akun terdaftar. Pesan galat sama untuk username/password salah; status akun baru disebut setelah password benar.
    await tabelPengguna();
    const [u] = usernameSah(username) ? await sql.query('select username, nama, pw_hash, peran, status, menu, versi from pengguna where username = $1', [username]) : [];
    const benar = cekPassword(String(b.password ?? ''), u ? u.pw_hash : 'aa:bb');
    if (!u || !benar) { await tunda(); return res.status(401).json({ error: SALAH }); }
    if (u.status !== 'aktif') return res.status(403).json({ error: KABAR[u.status] || KABAR.menunggu });
    res.setHeader('Set-Cookie', [cookieMasuk(req), cookieId(req, { jenis: 'd', username: u.username, versi: u.versi }), cookieNama(req, u.nama)]);
    return res.json({ ok: true, ...info({ ...u, menu: menuBoleh(u.peran, u.menu) }) });
  } catch (e) { console.error(e); return res.status(500).json({ error: 'Terjadi kesalahan server' }); }
};

async function daftar(b, res) {
  const username = bersihUsername(b.username), nama = bersihNamaLengkap(b.nama), alasan = String(b.alasan ?? '').trim().slice(0, 200);
  if (!nama) return res.status(400).json({ error: 'Nama lengkap wajib diisi' });
  if (!usernameSah(username)) return res.status(400).json({ error: 'Username 3-30 karakter: huruf kecil, angka, titik, strip, atau garis bawah' });
  if (!passwordSah(b.password)) return res.status(400).json({ error: 'Password minimal 8 karakter' });
  if (process.env.APP_USERNAME && username === bersihUsername(process.env.APP_USERNAME)) return res.status(409).json({ error: 'Username sudah dipakai' });
  await tabelPengguna();
  const [{ n }] = await sql.query("select count(*)::int n from pengguna where status = 'menunggu'");
  if (n >= MAKS_MENUNGGU) return res.status(429).json({ error: 'Terlalu banyak permintaan yang belum diproses. Hubungi admin.' });
  const baru = await sql.query("insert into pengguna (username, nama, pw_hash, alasan) values ($1, $2, $3, $4) on conflict (username) do nothing returning username", [username, nama, hashPassword(b.password), alasan]);
  if (!baru.length) return res.status(409).json({ error: 'Username sudah dipakai' });
  res.json({ ok: true, pesan: 'Permintaan akses terkirim. Anda bisa masuk setelah admin menyetujui.' });
}
