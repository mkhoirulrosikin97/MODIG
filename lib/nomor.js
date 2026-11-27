const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

// Nota Dinas + Surat Dinas berbagi satu urutan per kode; Surat Perintah dan Surat Keputusan masing-masing sendiri.
const GRUP = { 'Nota Dinas': 'nd_sd', 'Surat Dinas': 'nd_sd', 'Surat Perintah': 'sp', 'Surat Keputusan': 'sk' };
export const JENIS = Object.keys(GRUP);
export const grupOf = (jenis) => GRUP[jenis];

// tgl = 'YYYY-MM-DD'. Format sama dengan rumus di Excel lama.
export function buatNomor(jenis, kode, urut, tgl) {
  const [y, m] = tgl.split('-');
  const nn = String(urut).padStart(2, '0');
  if (jenis === 'Surat Keputusan') return `SEK.3-${nn}.${kode} TAHUN ${y}`;
  const base = `SEK.3-${kode}-${nn}`;
  return jenis === 'Nota Dinas' ? `${base}/${ROMAN[+m - 1]}/${y}` : base;
}

// Kebalikan buatNomor, dipakai saat seed untuk mengisi counter dari nomor yang sudah ada.
export function urutDariNomor(nomor) {
  const m = /^SEK\.3-(\d+)\.\S+ TAHUN \d{4}$/.exec(nomor) || /^SEK\.3-[A-Z]{2}\.\d{2}\.\d{2}-(\d+)(?:\/[IVX]+\/\d{4})?$/.exec(nomor);
  return m ? +m[1] : null;
}
