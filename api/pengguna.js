import { sql, handler, tabelPengguna } from '../lib/db.js';
import { MENU, bersihMenu, hashPassword, passwordSah, usernameSah, bersihUsername } from '../lib/akses.js';

// Kelola hak akses (khusus admin).
// GET  /api/pengguna                          -> daftar pengguna (yang menunggu persetujuan di urutan teratas) + daftar menu
// POST /api/pengguna {aksi, username, ...}    -> aksi: setujui {menu, peran} | tolak | ubah {menu, peran} | nonaktifkan | aktifkan | reset_password {password} | hapus
const KOLOM = `username, nama, peran, status, menu, alasan, to_char(created_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD') dibuat,
  disetujui_oleh, to_char(disetujui_pada at time zone 'Asia/Jakarta', 'YYYY-MM-DD') disetujui_pada`;
const URUT = { menunggu: 0, aktif: 1, nonaktif: 2, ditolak: 3 };

export default handler(async (req, res) => {
  await tabelPengguna();
  const saya = req.pengguna.username;
  if (req.method === 'GET') {
    const rows = (await sql.query(`select ${KOLOM} from pengguna order by created_at desc`)).sort((a, b) => URUT[a.status] - URUT[b.status]);
    return res.json({ rows, menu: MENU, saya, utama: { username: process.env.APP_USERNAME || '', nama: process.env.APP_USERNAME || 'Admin utama' } });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak didukung' });

  const b = req.body || {}, u = bersihUsername(b.username);
  const gagal = (kode, pesan) => res.status(kode).json({ error: pesan });
  if (!usernameSah(u)) return gagal(400, 'Username tidak valid');
  const [ada] = await sql.query('select username, status from pengguna where username = $1', [u]);
  if (!ada) return gagal(404, 'Pengguna tidak ditemukan');
  const peran = b.peran === 'admin' ? 'admin' : 'pengguna', menu = bersihMenu(b.menu);
  const perluMenu = () => peran !== 'admin' && !menu.length && 'Pilih minimal satu menu, atau jadikan admin';

  switch (b.aksi) {
    case 'setujui': {
      if (!['menunggu', 'ditolak'].includes(ada.status)) return gagal(409, 'Pengguna ini sudah diproses');
      const e = perluMenu(); if (e) return gagal(400, e);
      await sql.query("update pengguna set status = 'aktif', peran = $2, menu = $3::jsonb, disetujui_oleh = $4, disetujui_pada = now(), versi = versi + 1 where username = $1", [u, peran, JSON.stringify(menu), saya]);
      break;
    }
    case 'tolak':
      if (ada.status !== 'menunggu') return gagal(409, 'Pengguna ini sudah diproses');
      await sql.query("update pengguna set status = 'ditolak', disetujui_oleh = $2, disetujui_pada = now() where username = $1", [u, saya]);
      break;
    case 'ubah': {
      if (ada.status !== 'aktif') return gagal(409, 'Hanya pengguna aktif yang bisa diubah aksesnya');
      if (u === saya && peran !== 'admin') return gagal(400, 'Anda tidak bisa menurunkan peran akun sendiri');
      const e = perluMenu(); if (e) return gagal(400, e);
      await sql.query('update pengguna set peran = $2, menu = $3::jsonb where username = $1', [u, peran, JSON.stringify(menu)]);
      break;
    }
    case 'nonaktifkan':
      if (u === saya) return gagal(400, 'Anda tidak bisa menonaktifkan akun sendiri');
      if (ada.status !== 'aktif') return gagal(409, 'Pengguna ini tidak sedang aktif');
      await sql.query("update pengguna set status = 'nonaktif', versi = versi + 1 where username = $1", [u]);   // versi naik = sesi yang berjalan langsung tidak berlaku
      break;
    case 'aktifkan':
      if (ada.status !== 'nonaktif') return gagal(409, 'Pengguna ini tidak sedang nonaktif');
      await sql.query("update pengguna set status = 'aktif', versi = versi + 1 where username = $1", [u]);
      break;
    case 'reset_password':
      if (!passwordSah(b.password)) return gagal(400, 'Password baru minimal 8 karakter');
      await sql.query('update pengguna set pw_hash = $2, versi = versi + 1 where username = $1', [u, hashPassword(b.password)]);
      break;
    case 'hapus':
      if (u === saya) return gagal(400, 'Anda tidak bisa menghapus akun sendiri');
      await sql.query('delete from pengguna where username = $1', [u]);
      break;
    default: return gagal(400, 'Aksi tidak dikenal');
  }
  res.json({ ok: true });
}, 'admin');
