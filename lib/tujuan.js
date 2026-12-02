// Pilihan "Tujuan surat" (dropdown di form Nomor Baru dan Ubah). Ubah daftar ini bila ada pejabat baru; urutan tampil sesuai urutan di sini.
// Tujuan lain tetap bisa diketik lewat pilihan "Lainnya". Surat lama yang tujuannya tidak ada di daftar ini tetap tersimpan apa adanya.
export const TUJUAN = [
  'Natalius Pigai, S.IP - Menteri Hak Asasi Manusia - Kementerian Hak Asasi Manusia',
  'ILYAS PUTRA FATCHRURHOZI - Kepala Subbagian Tata Usaha Wakil Menteri - Kementerian Hak Asasi Manusia',
  'SOFIA ALATAS - Direktur Jenderal Instrumen dan Penguatan HAM - Kementerian Hak Asasi Manusia',
  'Munafrizal Manan - Direktur Jenderal Pelayanan dan Kepatuhan HAM - Kementerian Hak Asasi Manusia',
  'Farid Junaedi - Inspektur Jenderal - Kementerian Hak Asasi Manusia',
  'Novita Ilmaris, S.Kom., S.H., M.H. - Sekretaris Jenderal - Kementerian Hak Asasi Manusia',
  'Hilda Mulyadin - Kepala Biro Keuangan dan Barang Milik Negara - Kementerian Hak Asasi Manusia',
  'Siti Fajar Ningrum - Direktur Kepatuhan HAM Masyarakat, Komunitas dan Pelaku Usaha - Kementerian Hak Asasi Manusia',
  'HENNY TRI RAMA YANTI - Direktur Kepatuhan HAM Instansi Pemerintah - Kementerian Hak Asasi Manusia',
  'OSBIN SAMOSIR - Direktur Pelayanan HAM - Kementerian Hak Asasi Manusia',
  'SAMBIYO - Sekretaris Direktorat Jenderal Pelayanan dan Kepatuhan HAM - Kementerian Hak Asasi Manusia',
  'SOFIA ALATAS - Direktur Penyusunan dan Evaluasi Instrumen HAM - Kementerian Hak Asasi Manusia',
  'GIYANTO - Direktur Penguatan Kapasitas HAM Masyarakat, Komunitas dan Pelaku Usaha - Kementerian Hak Asasi Manusia',
  'NOVIE SOEGIHARTI - Direktur Penguatan Kapasitas HAM Aparatur Negara - Kementerian Hak Asasi Manusia',
  'LINDA PRATIWI - Kepala Pusat Data dan Informasi HAM - Kementerian Hak Asasi Manusia',
  'INDRA JAYA ALI - Inspektur Wilayah II - Kementerian Hak Asasi Manusia',
  'ANDRIYANTO WAHYU - Inspektur Wilayah I - Kementerian Hak Asasi Manusia',
  'INDRA JAYA ALI - Sekretaris Inspektorat Jenderal - Kementerian Hak Asasi Manusia',
  'Bob Ronald Fretsy Sagala - Kepala Biro Perencanaan dan Kerja Sama - Kementerian Hak Asasi Manusia',
  'RATIH EKARINI SAVITRI - Sekretaris Direktorat Jenderal Instrumen dan Penguatan HAM - Kementerian Hak Asasi Manusia',
  'ADITYA SARSITO SUKARSONO - Kepala Pusat Pengembangan SDM HAM - Kementerian Hak Asasi Manusia',
  'EDWIN ALDRIN PURBA - Kepala Biro Sumber Daya Manusia, Hukum, Organisasi dan Tata Laksana - Kementerian Hak Asasi Manusia',
  'PUNGKA M SINAGA - Kepala Biro Umum, Protokol dan Humas - Kementerian Hak Asasi Manusia',
  'MIKAEL AZEDO HARWITO - Kepala Kantor Wilayah Daerah Khusus Jakarta - Kementerian Hak Asasi Manusia',
  'KRISTIANA MEINALITA SAMOSIR - Kepala Kantor Wilayah Kalimantan Tengah - Kementerian Hak Asasi Manusia',
  'I Gde Sandi Gunasta - Kepala Kantor Wilayah Sulawesi Barat - Kementerian Hak Asasi Manusia',
  'DANIEL RUMSOWEK, S.Pd. - Kepala Kantor Wilayah Kementerian HAM Sulawesi Selatan Wilayah Kerja Sulawesi Tenggara - Kementerian Hak Asasi Manusia',
  'ZULZAENI MANSYUR - Kepala Bagian Tata Usaha dan Umum - Kementerian Hak Asasi Manusia',
  'Mangatas Nadeak - Kepala Kantor Wilayah Sulawesi Tengah - Kementerian Hak Asasi Manusia',
  'KARYADI - KEPALA KANTOR WILAYAH - Kementerian Hak Asasi Manusia',
  'Umi Laili - Kepala Kantor Wilayah Kalimantan Timur - Kementerian Hak Asasi Manusia',
  'Oce Yuliana Naomi Boymau, S.F., Apt., M.Sc.PH. - Kepala Kantor Wilayah KemenHAM NTT - Kementerian Hak Asasi Manusia',
  'Toar RE Mangaribi, S.H., M.Si. - Kepala Kantor Wilayah - Kementerian Hak Asasi Manusia',
  'Hasbullah Fudail - Kepala Kantor Wilayah Kementerian Hak Asasi Manusia Jawa Barat - Kementerian Hak Asasi Manusia',
  'BASNAMARA S.H., M.H. - Kepala Kantor Wilayah Lampung - Kementerian Hak Asasi Manusia',
  'SUHERMAN - Kepala Kantor Wilayah Bangka Belitung - Kementerian Hak Asasi Manusia',
  'Dr. Menase Kadepa, S.E.,M.Si.,M.Hum - Kepala Kantor Wilayah Kementerian HAM Banten - Kementerian Hak Asasi Manusia',
  'Mustafa Beleng - Kepala Kantor Wilayah Kementerian HAM Jawa Tengah - Kementerian Hak Asasi Manusia',
  'Hendry Marulitua - Kepala Kantor Wilayah Kementerian Hak Asasi Manusia Sumatera Selatan - Kementerian Hak Asasi Manusia',
  'DEWI NOFYENTI - Kepala Kantor Wilayah Sumatera Barat - Kementerian Hak Asasi Manusia',
  'FLORA NAINGGOLAN - Kepala Kantor Wilayah Sumatera Utara - Kementerian Hak Asasi Manusia',
  'Sukiman - Kepala Kantor Wilayah Kementerian HAM Jambi - Kementerian Hak Asasi Manusia',
  'BUKHARI - Kepala Kantor Wilayah Aceh - Kementerian Hak Asasi Manusia',
];

// Grup tujuan: memilih grup di form otomatis mencentang semua anggotanya (anggota ditulis dengan awal teks pilihan di atas).
// Pimti Pratama sengaja memuat juga Sekretaris Unit Utama dan Kapus, sesuai daftar sumber.
const cari = (awal) => {
  const t = TUJUAN.find((x) => x.startsWith(awal));
  if (!t) throw new Error('Tujuan tidak ada di daftar: ' + awal);
  return t;
};
const SES_KAPUS = ['SAMBIYO - ', 'LINDA PRATIWI - ', 'RATIH EKARINI SAVITRI - ', 'ADITYA SARSITO SUKARSONO - ', 'INDRA JAYA ALI - Sekretaris'];
export const GRUP_TUJUAN = Object.fromEntries(Object.entries({
  'Pimti Madya': ['SOFIA ALATAS - Direktur Jenderal', 'Munafrizal Manan - ', 'Farid Junaedi - ', 'Novita Ilmaris, '],
  'Ses Unit Utama dan Kapus': SES_KAPUS,
  'Pimti Pratama': ['Hilda Mulyadin - ', 'Siti Fajar Ningrum - ', 'HENNY TRI RAMA YANTI - ', 'OSBIN SAMOSIR - ', 'SOFIA ALATAS - Direktur Penyusunan', 'GIYANTO - ',
    'NOVIE SOEGIHARTI - ', 'INDRA JAYA ALI - Inspektur Wilayah II', 'ANDRIYANTO WAHYU - ', 'Bob Ronald Fretsy Sagala - ', 'EDWIN ALDRIN PURBA - ', 'PUNGKA M SINAGA - ', ...SES_KAPUS],
  'Kakanwil': ['MIKAEL AZEDO HARWITO - ', 'KRISTIANA MEINALITA SAMOSIR - ', 'I Gde Sandi Gunasta - ', 'DANIEL RUMSOWEK, ', 'ZULZAENI MANSYUR - ', 'Mangatas Nadeak - ', 'KARYADI - ',
    'Umi Laili - ', 'Oce Yuliana Naomi Boymau, ', 'Toar RE Mangaribi, ', 'Hasbullah Fudail - ', 'BASNAMARA S.H., M.H. - ', 'SUHERMAN - ', 'Dr. Menase Kadepa, ', 'Mustafa Beleng - ',
    'Hendry Marulitua - ', 'DEWI NOFYENTI - ', 'FLORA NAINGGOLAN - ', 'Sukiman - ', 'BUKHARI - '],
}).map(([nama, awal]) => [nama, awal.map(cari)]));
