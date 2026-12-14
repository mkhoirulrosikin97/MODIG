// Nomor indeks/agenda surat masuk: <urut>/SEK.3/<bulan romawi>/<tahun>; bulan dan tahun dari tanggal diterima. Contoh: 1466/SEK.3/XI/2026
// (Lembar Disposisi-nya dicetak dari pratinjau di public/index.html, bukan lagi file .xlsx.)
export const SIFAT = ['Biasa', 'Penting', 'Rahasia', 'Segera'];
const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export const kodeIndeks = (urut, tglDiterima) => `${urut}/SEK.3/${ROMAWI[+tglDiterima.slice(5, 7) - 1]}/${tglDiterima.slice(0, 4)}`;

// Isi tetap Lembar Disposisi (dipakai pratinjau cetak di public/index.html). Daftar "Diteruskan Kepada" bisa diubah dari aplikasi dan disimpan di database; ini nilai bawaannya.
export const DISPO_JUDUL = ['LEMBAR DISPOSISI', 'KEPALA BIRO KEUANGAN DAN BMN'];
export const DISPO_PILIHAN = ['Siapkan Bahan / Telaah / Jawaban', 'Untuk perhatian / Diketahui', 'Pelajari dan Koordinasikan', 'Diproses / Ditindaklanjuti',
  'Difasilitasi', 'Wakili', 'Dampingi Saya', 'Jadwalkan', 'Arsipkan / File'];
export const DISPO_TUJUAN = ['Kabag Keuangan', 'Kabag Barang Milik Negara', 'Kepala Subbagian Tata Usaha', 'Estorina Lambok D', 'Lianfi Ratna Pury',
  'Taufiq Hidayat', 'Efran Siswanto', 'Suganda Parmanto Tanjung'];
export const MAKS_TUJUAN = 12;   // lebih dari ini tidak muat di satu lembar

// Rapikan daftar nama dari pengguna: spasi dirapikan, kosong dan ganda dibuang. Mengembalikan null bila bukan daftar teks atau terlalu panjang.
export const bersihTujuan = (v) => {
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) return null;
  const hasil = [...new Set(v.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  return hasil.length <= MAKS_TUJUAN && hasil.every((x) => x.length <= 60) ? hasil : null;
};

// Nama-nama yang dicentang pada disposisi (dari daftar tujuan atau diketik sendiri): dirapikan, ganda dibuang, maksimal 20 nama @ 60 huruf. null bila bukan daftar teks.
export const MAKS_DISPO = 20;
export const bersihDispo = (v) => {
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) return null;
  const hasil = [...new Set(v.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  return hasil.length <= MAKS_DISPO && hasil.every((x) => x.length <= 60) ? hasil : null;
};
