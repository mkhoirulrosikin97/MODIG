import test from 'node:test';
import assert from 'node:assert/strict';
import { namaBerkas, bersihLampiran } from '../lib/nama.js';

test('penamaan sesuai contoh per jenis', () => {
  assert.equal(namaBerkas({ jenis: 'Surat Dinas', nomor: 'SEK.3-KU.04.01-61', perihal: 'Tindak Lanjut Penerapan Petunjuk Teknis Akuntansi (PTA) dalam Penyusunan Laporan Keuangan Kementerian HAM Tahun Anggaran 2026' }, '.pdf'),
    'SEK.3-KU.04.01-61_Tindak Lanjut Penerapan Petunjuk Teknis Akuntansi (PTA) dalam Penyusunan Laporan Keuangan Kementerian HAM Tahun Anggaran 2026.pdf');
  assert.equal(namaBerkas({ jenis: 'Nota Dinas', nomor: 'SEK.3-RT.01.01-134/XI/2026', perihal: 'Tanggapan Tindak Lanjut Kebutuhan Renovasi Ruang Kerja Wakil Menteri Hak Asasi Manusia' }, '.docx'),
    'SEK.3-RT.01.01-134XI2026_Tanggapan Tindak Lanjut Kebutuhan Renovasi Ruang Kerja Wakil Menteri Hak Asasi Manusia.docx');
  assert.equal(namaBerkas({ jenis: 'Surat Keputusan', nomor: 'SEK.3-108.KU.01.01 TAHUN 2026', perihal: 'PENUNJUKAN NARSUM KEGIATAN RAPAT' }),
    'SEK.3-108.KU.01.01 TAHUN 2026_SK_PENUNJUKAN NARSUM KEGIATAN RAPAT');
  assert.equal(namaBerkas({ jenis: 'Surat Perintah', nomor: 'SEK.3-KU.03.02-04', perihal: 'menghadiri Undangan Publikasi Data Satu HAM' }, '.pdf'),
    'SEK.3-KU.03.02-04_SP_menghadiri Undangan Publikasi Data Satu HAM.pdf');
});

test('perihal kosong, terlalu panjang, dan tanda terlarang', () => {
  assert.equal(namaBerkas({ jenis: 'Surat Dinas', nomor: 'SEK.3-KU.04.01-61', perihal: '' }, '.pdf'), 'SEK.3-KU.04.01-61.pdf');
  assert.equal(namaBerkas({ jenis: 'Surat Dinas', nomor: 'SEK.3-KU.04.01-61', perihal: 'Rapat: A/B?' }), 'SEK.3-KU.04.01-61_Rapat- A-B-');
  const panjang = namaBerkas({ jenis: 'Surat Keputusan', nomor: 'SEK.3-108.KU.01.01 TAHUN 2026', perihal: 'PENUNJUKAN NARSUM '.repeat(30) }, '.pdf');
  assert.ok(panjang.length <= 204 && panjang.endsWith('.pdf'));
});

test('daftar lampiran dirapikan: hanya nama + link http(s), maksimal 30', () => {
  assert.deepEqual(bersihLampiran([{ nama: ' A.pdf ', link: ' https://drive.google.com/file/d/1/view ', x: 1 }, { nama: 'B', link: 'javascript:alert(1)' }, { nama: 5, link: 'https://a.b' }, null]),
    [{ nama: 'A.pdf', link: 'https://drive.google.com/file/d/1/view' }]);
  assert.deepEqual(bersihLampiran([]), []);
  assert.equal(bersihLampiran('x'), null);
  assert.equal(bersihLampiran(Array.from({ length: 31 }, () => ({ nama: 'a', link: 'https://a.b' }))), null);
});
