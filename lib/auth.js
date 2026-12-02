import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

// Login satu akun bersama: username (APP_USERNAME, opsional) + password (APP_PASSWORD). Setelah password benar, server memberi cookie sesi bertanda tangan
// (HttpOnly, jadi tidak terbaca skrip halaman) yang berlaku 7 hari. Password sendiri tidak pernah disimpan di browser.
// Mengganti APP_PASSWORD (atau SESSION_SECRET bila dipakai) otomatis mengeluarkan semua perangkat.
export const NAMA_COOKIE = 'modig_sesi';
export const COOKIE_PENGGUNA = 'modig_user'; // hanya untuk menampilkan nama di navbar, bukan untuk keamanan
export const UMUR_SESI = 7 * 24 * 3600; // detik

const rahasia = () => process.env.SESSION_SECRET || process.env.APP_PASSWORD || '';
const tandai = (exp) => createHmac('sha256', rahasia()).update(`modig|${exp}`).digest('hex');
const sama = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const buatToken = (sekarang = Date.now()) => {
  const exp = Math.floor(sekarang / 1000) + UMUR_SESI;
  return `${exp}.${tandai(exp)}`;
};

export const tokenValid = (token, sekarang = Date.now()) => {
  if (!rahasia() || typeof token !== 'string') return false;
  const [exp, mac] = token.split('.');
  if (!/^\d+$/.test(exp || '') || !mac) return false;
  return +exp > Math.floor(sekarang / 1000) && sama(mac, tandai(exp));
};

export const ambilCookie = (req, nama = NAMA_COOKIE) => {
  const m = new RegExp(`(?:^|;\\s*)${nama}=([^;]+)`).exec(req.headers.cookie || '');
  return m ? m[1] : '';
};
export const sesiValid = (req) => tokenValid(ambilCookie(req));

// Bandingkan lewat hash supaya panjang password tidak bocor dan waktu pembandingan tetap.
export const passwordBenar = (kiriman) => {
  const asli = process.env.APP_PASSWORD;
  if (!asli || typeof kiriman !== 'string') return false;
  const h = (s) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(kiriman), h(asli));
};

// Bila APP_USERNAME diisi, username harus sama persis (huruf besar/kecil diabaikan). Bila kosong, username apa pun diterima
// dan hanya dipakai sebagai nama tampilan, jadi server lama yang belum punya APP_USERNAME tetap bisa dipakai.
export const usernameBenar = (kiriman) => {
  if (typeof kiriman !== 'string' || !kiriman.trim()) return false;
  const asli = process.env.APP_USERNAME;
  if (!asli) return true;
  const h = (x) => createHash('sha256').update(x.trim().toLowerCase()).digest();
  return timingSafeEqual(h(kiriman), h(asli));
};
export const bersihNama = (n) => String(n || '').replace(/[^\p{L}\p{N} ._@-]/gu, '').trim().slice(0, 40);

const aman = (req) => (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
const dasar = (req) => `Path=/; HttpOnly; SameSite=Strict${aman(req)}`;
export const cookieMasuk = (req) => `${NAMA_COOKIE}=${buatToken()}; ${dasar(req)}; Max-Age=${UMUR_SESI}`;
export const cookieKeluar = (req) => `${NAMA_COOKIE}=; ${dasar(req)}; Max-Age=0`;
export const cookieNama = (req, nama) => `${COOKIE_PENGGUNA}=${encodeURIComponent(bersihNama(nama))}; ${dasar(req)}; Max-Age=${UMUR_SESI}`;
export const namaPengguna = (req) => { try { return bersihNama(decodeURIComponent(ambilCookie(req, COOKIE_PENGGUNA))); } catch { return ''; } };
export const cookieNamaKeluar = (req) => `${COOKIE_PENGGUNA}=; ${dasar(req)}; Max-Age=0`;
