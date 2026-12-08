import { neon } from '@neondatabase/serverless';
import { sesiValid, bacaId, ambilCookie, COOKIE_ID } from './auth.js';
import { izinkan, menuBoleh } from './akses.js';

export const sql = neon(process.env.DATABASE_URL);
export const hariIni = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); // YYYY-MM-DD

// Tanggal dikirim sebagai teks YYYY-MM-DD supaya tidak bergeser zona waktu.
export const COLS = `id, unit, to_char(tgl_masuk,'YYYY-MM-DD') tgl_masuk, to_char(tgl_surat,'YYYY-MM-DD') tgl_surat,
  jenis, kode, nomor, perihal, asal, penandatangan, tujuan, pengawas, administrator, pimti_pratama, pimti_madya,
  pengirim, to_char(tgl_kirim,'YYYY-MM-DD') tgl_kirim, penerima, to_char(tgl_terima,'YYYY-MM-DD') tgl_terima,
  link, ket, arsip, status, nomor_luar, lampiran, induk_id`;

// Akses dijaga dua cookie bertanda tangan dari /api/auth: sesi (masih berlaku) dan identitas (siapa). Peran dan menu dibaca dari tabel pengguna di setiap permintaan,
// jadi admin yang mencabut akses atau menonaktifkan akun langsung berlaku. Akun server (APP_USERNAME/APP_PASSWORD) selalu admin dan tidak ada di tabel.
// Kolom tambahan dibuat otomatis sekali per cold start, jadi database yang sudah terisi tidak perlu dimigrasi manual.
let siap, siapPengguna;
const migrasi = () => (siap ||= Promise.all([sql.query('alter table surat add column if not exists nomor_luar boolean not null default false'),
  sql.query("alter table surat add column if not exists lampiran jsonb not null default '[]'::jsonb"),
  sql.query('alter table surat add column if not exists induk_id int references surat(id) on delete set null')]));
export const tabelPengguna = () => (siapPengguna ||= sql.query(`create table if not exists pengguna (
  username text primary key, nama text not null, pw_hash text not null,
  peran text not null default 'pengguna', status text not null default 'menunggu',   -- status: menunggu | aktif | ditolak | nonaktif
  menu jsonb not null default '[]'::jsonb, alasan text, versi int not null default 0,
  disetujui_oleh text, disetujui_pada timestamptz, created_at timestamptz not null default now())`).catch((e) => { siapPengguna = null; throw e; }));

// Pengguna yang sedang masuk: { username, nama, peran, menu } atau null bila belum masuk / sesi habis / akun tidak aktif.
export const pengguna = async (req) => {
  if (!sesiValid(req)) return null;
  const id = bacaId(ambilCookie(req, COOKIE_ID));
  if (!id) return null;
  if (id.jenis === 'e') return { username: id.username, nama: id.username, peran: 'admin', menu: menuBoleh('admin'), utama: true };
  await tabelPengguna();
  const [u] = await sql.query("select username, nama, peran, menu, versi from pengguna where username = $1 and status = 'aktif'", [id.username]);
  if (!u || u.versi !== id.versi) return null;
  return { username: u.username, nama: u.nama, peran: u.peran, menu: menuBoleh(u.peran, u.menu) };
};

// aturan: lihat izinkan() di lib/akses.js
export const handler = (fn, aturan) => async (req, res) => {
  try {
    const p = await pengguna(req);
    if (!p) return res.status(401).json({ error: 'Sesi habis, silakan masuk lagi' });
    if (!izinkan(p, aturan, req.method)) return res.status(403).json({ error: 'Anda tidak punya akses ke fitur ini' });
    req.pengguna = p;
    await migrasi(); await fn(req, res);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Terjadi kesalahan server' }); }
};
