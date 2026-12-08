// Agenda pimpinan: validasi dan pembersihan isian (dipakai api/agenda.js; fungsi murni supaya mudah diuji).
// Isian: kegiatan, tanggal, jam, catatan.
export const MAKS = { judul: 150, catatan: 500 };
const TGL = /^\d{4}-\d{2}-\d{2}$/;
const JAM = /^([01]\d|2[0-3]):[0-5]\d$/;
const BLN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const tglSah = (s) => { if (!TGL.test(s)) return false; const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
export const bulanSah = (s) => BLN.test(String(s || ''));

// Hasil: { data } bila sah, atau { galat } berisi pesan untuk pengguna.
export const bersihAgenda = (b = {}) => {
  const judul = String(b.judul ?? '').replace(/\s+/g, ' ').trim().slice(0, MAKS.judul);
  if (!judul) return { galat: 'Isi nama kegiatan' };
  if (typeof b.tanggal !== 'string' || !tglSah(b.tanggal)) return { galat: 'Tanggal tidak valid' };
  if (!JAM.test(b.jam || '')) return { galat: 'Jam tidak valid (format 24 jam, mis. 09:30)' };
  return { data: { tanggal: b.tanggal, jam: b.jam, judul, catatan: String(b.catatan ?? '').trim().slice(0, MAKS.catatan) || null } };
};
