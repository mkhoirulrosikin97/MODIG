// Penamaan file surat (download hasil Rapikan dan upload ke Drive memakai aturan yang sama, tanpa imbuhan lain):
//   Surat Dinas     SEK.3-KU.04.01-61_<perihal>
//   Nota Dinas      SEK.3-RT.01.01-134XI2026_<perihal>            (garis miring pada nomor dihilangkan)
//   Surat Keputusan SEK.3-108.KU.01.01 TAHUN 2026_SK_<perihal>
//   Surat Perintah  SEK.3-KU.03.02-04_SP_<perihal>
// Bila logika ini diubah, ubah juga salinannya (fungsi namaBerkas) di public/index.html.
const MAKS = 200; // di bawah batas 255 karakter nama file di Windows/Drive, sisakan ruang untuk ekstensi
const AWALAN = { 'Surat Keputusan': 'SK_', 'Surat Perintah': 'SP_' };
const bersih = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim();

// r = { jenis, nomor, perihal }, ext = '.docx' / '.pdf' / '' (diambil dari file aslinya)
export function namaBerkas(r, ext = '') {
  const nomor = r.jenis === 'Nota Dinas' ? String(r.nomor || '').replaceAll('/', '') : r.nomor;
  const perihal = bersih(r.perihal);
  let nama = bersih(nomor) + (perihal ? '_' + (AWALAN[r.jenis] || '') + perihal : '');
  if (nama.length > MAKS) nama = nama.slice(0, MAKS).replace(/\s+\S*$/, '').trimEnd();
  return nama + ext;
}

// Lampiran disimpan di folder yang sama dengan surat, jadi namanya mengikuti nama surat supaya urut dan mudah dikenali:
//   <nama surat>_Lampiran-<n>_<nama file asli tanpa ekstensi><ekstensi asli>
// Contoh: SEK.3-KU.04.01-61_Tindak Lanjut PTA_Lampiran-2_Daftar Hadir.pdf
const potong = (s, m) => (s.length > m ? s.slice(0, m).trimEnd() : s);
export function namaLampiran(r, n, asli) {
  const a = bersih(asli), t = a.lastIndexOf('.');
  const ada = t > 0 && /^\.[A-Za-z0-9]{1,8}$/.test(a.slice(t)), ext = ada ? a.slice(t).toLowerCase() : '', isi = ada ? a.slice(0, t) : a;
  const dasar = r.nomor ? namaBerkas(r) : `Surat ${r.id}`;
  return `${potong(dasar, 100)}_Lampiran-${n}${isi ? '_' + potong(isi, 40) : ''}${ext}`;
}

export const MAKS_LAMPIRAN = 30;
// Daftar lampiran = [{ nama, link }] (file-nya sendiri ada di Google Drive). Dirapikan: hanya nama dan link http(s), yang rusak dibuang. null bila bukan daftar atau terlalu banyak.
export const bersihLampiran = (v) => {
  if (!Array.isArray(v) || v.length > MAKS_LAMPIRAN) return null;
  return v.filter((x) => x && typeof x.nama === 'string' && typeof x.link === 'string' && /^https?:\/\//i.test(x.link.trim()) && x.link.length <= 500)
    .map((x) => ({ nama: x.nama.trim().slice(0, 200) || 'Lampiran', link: x.link.trim() }));
};

