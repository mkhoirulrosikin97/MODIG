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
