import { neon } from '@neondatabase/serverless';
import { sesiValid } from './auth.js';

export const sql = neon(process.env.DATABASE_URL);
export const hariIni = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); // YYYY-MM-DD

// Tanggal dikirim sebagai teks YYYY-MM-DD supaya tidak bergeser zona waktu.
export const COLS = `id, unit, to_char(tgl_masuk,'YYYY-MM-DD') tgl_masuk, to_char(tgl_surat,'YYYY-MM-DD') tgl_surat,
  jenis, kode, nomor, perihal, asal, penandatangan, tujuan, pengawas, administrator, pimti_pratama, pimti_madya,
  pengirim, to_char(tgl_kirim,'YYYY-MM-DD') tgl_kirim, penerima, to_char(tgl_terima,'YYYY-MM-DD') tgl_terima,
  link, ket, arsip, status, nomor_luar`;

// Akses dijaga cookie sesi dari /api/auth (login satu password bersama, env APP_PASSWORD); ganti ke akun per pengguna kalau pemakai bertambah.
// Kolom tambahan dibuat otomatis sekali per cold start, jadi database yang sudah terisi tidak perlu dimigrasi manual.
let siap;
const migrasi = () => (siap ||= sql.query('alter table surat add column if not exists nomor_luar boolean not null default false'));

export const handler = (fn) => async (req, res) => {
  if (!sesiValid(req)) return res.status(401).json({ error: 'Sesi habis, silakan masuk lagi' });
  try { await migrasi(); await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ error: 'Terjadi kesalahan server' }); }
};
