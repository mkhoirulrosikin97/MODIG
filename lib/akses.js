import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';

// Hak akses per menu. Admin otomatis boleh semua menu ditambah menu "Hak Akses" (kelola pengguna); pengguna lain hanya menu yang dicentang admin.
export const MENU = [['dashboard', 'Dashboard'], ['arsip', 'Arsip'], ['suratmasuk', 'Surat Masuk'], ['rapikan', 'Rapikan Word'], ['srikandi', 'Isi Srikandi'], ['referensi', 'Referensi & Template']];
export const KUNCI_MENU = MENU.map(([k]) => k);
export const bersihMenu = (m) => (Array.isArray(m) ? KUNCI_MENU.filter((k) => m.includes(k)) : []);

export const bersihUsername = (u) => String(u ?? '').trim().toLowerCase();
export const usernameSah = (u) => /^[a-z0-9][a-z0-9._-]{2,29}$/.test(u);
export const passwordSah = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 100;
export const bersihNamaLengkap = (n) => String(n ?? '').replace(/[^\p{L}\p{N} .,'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);

// Password disimpan sebagai scrypt + garam acak ("garam:hash" heksadesimal); password asli tidak pernah disimpan.
export const hashPassword = (pw) => { const g = randomBytes(16).toString('hex'); return `${g}:${scryptSync(pw, g, 32).toString('hex')}`; };
export const cekPassword = (pw, simpan) => {
  if (typeof pw !== 'string' || typeof simpan !== 'string') return false;
  const [g, h] = simpan.split(':');
  if (!g || !h) return false;
  const a = scryptSync(pw, g, 32), b = Buffer.from(h, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
};

// aturan: undefined = semua pengguna aktif; 'admin' = hanya admin; ['arsip', ...] = salah satu menu itu; { baca: [...], tulis: [...] } = beda untuk GET dan lainnya.
export const izinkan = (p, aturan, method = 'GET') => {
  if (!p) return false;
  if (aturan === undefined) return true;
  if (p.peran === 'admin') return true;
  if (aturan === 'admin') return false;
  const daftar = Array.isArray(aturan) ? aturan : ['GET', 'HEAD'].includes(method) ? aturan.baca : aturan.tulis;
  return (daftar || []).some((k) => p.menu.includes(k));
};
// Menu yang tampil untuk pengguna ini (admin: semua).
export const menuBoleh = (peran, menu) => (peran === 'admin' ? KUNCI_MENU : bersihMenu(menu));
