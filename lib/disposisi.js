// Nomor indeks/agenda surat masuk: <urut>/SEK.3/<bulan romawi>/<tahun>; bulan dan tahun dari tanggal diterima. Contoh: 1466/SEK.3/XI/2026
// (Lembar Disposisi-nya sendiri dibuat di api/rapikan.py, aksi "disposisi".)
export const SIFAT = ['Biasa', 'Penting', 'Rahasia', 'Segera'];
const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export const kodeIndeks = (urut, tglDiterima) => `${urut}/SEK.3/${ROMAWI[+tglDiterima.slice(5, 7) - 1]}/${tglDiterima.slice(0, 4)}`;
