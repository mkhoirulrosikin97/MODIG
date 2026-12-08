// Agenda pimpinan: validasi dan pembersihan isian (dipakai api/agenda.js; fungsi murni supaya mudah diuji).
export const MAKS = { judul: 150, pimpinan: 80, lokasi: 120, catatan: 500 };
const TGL = /^\d{4}-\d{2}-\d{2}$/;
const JAM = /^([01]\d|2[0-3]):[0-5]\d$/;
const BLN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const tglSah = (s) => TGL.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
export const bulanSah = (s) => BLN.test(String(s || ''));
const teks = (v, maks) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, maks);

// Hasil: { data } bila sah, atau { galat } berisi pesan untuk pengguna.
export const bersihAgenda = (b = {}) => {
  const judul = teks(b.judul, MAKS.judul);
  if (!judul) return { galat: 'Isi nama kegiatan' };
  if (!tglSah(b.tanggal)) return { galat: 'Tanggal tidak valid' };
  if (!JAM.test(b.jam || '')) return { galat: 'Jam mulai tidak valid (format 24 jam, mis. 09:30)' };
  const selesai = b.jam_selesai ? String(b.jam_selesai) : null;
  if (selesai && !JAM.test(selesai)) return { galat: 'Jam selesai tidak valid' };
  if (selesai && selesai <= b.jam) return { galat: 'Jam selesai harus setelah jam mulai' };
  return { data: { tanggal: b.tanggal, jam: b.jam, jam_selesai: selesai, judul, pimpinan: teks(b.pimpinan, MAKS.pimpinan) || null,
    lokasi: teks(b.lokasi, MAKS.lokasi) || null, catatan: String(b.catatan ?? '').trim().slice(0, MAKS.catatan) || null } };
};
