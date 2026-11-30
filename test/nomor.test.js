// Jalankan: node --test   (butuh db/seed.json; di-skip kalau tidak ada)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buatNomor, grupOf, urutDariNomor, counterSetelahHapus } from '../lib/nomor.js';

test('contoh format', () => {
  assert.equal(buatNomor('Nota Dinas', 'KU.04.03', 1, '2026-01-02'), 'SEK.3-KU.04.03-01/I/2026');
  assert.equal(buatNomor('Surat Dinas', 'KU.04.01', 1, '2026-01-02'), 'SEK.3-KU.04.01-01');
  assert.equal(buatNomor('Surat Keputusan', 'AR.04.02', 1, '2026-06-17'), 'SEK.3-01.AR.04.02 TAHUN 2026');
  assert.equal(urutDariNomor('SEK.3-01.AR.04.02 TAHUN 2026'), 1);
  assert.equal(urutDariNomor('SEK.3-KU.04.03-12/III/2026'), 12);
});

test('hitung ulang semua nomor Excel (urutan baris per sheet, seperti COUNTIFS lama)', { skip: !existsSync('db/seed.json') }, () => {
  const { surat } = JSON.parse(readFileSync('db/seed.json', 'utf8'));
  const cnt = {}, beda = [];
  for (const r of surat) {
    if (!grupOf(r.jenis) || !r.kode) continue;
    const k = r.unit + grupOf(r.jenis) + r.kode;
    cnt[k] = (cnt[k] || 0) + 1;
    const tgl = r.tgl_surat || '2026-01-01';
    if (buatNomor(r.jenis, r.kode, cnt[k], tgl) !== r.nomor) beda.push([r.unit, r.nomor, buatNomor(r.jenis, r.kode, cnt[k], tgl)]);
  }
  console.log('selisih:', beda.length, beda.slice(0, 8));
  assert.equal(beda.length, 0);
});

test('nomor terakhir yang dihapus dipakai lagi (kasus PR.01.07-09)', () => {
  const ada = (...u) => u.map((n) => `SEK.3-PR.01.07-${String(n).padStart(2, '0')}`);
  // 01..09 terbit, 09 dihapus -> counter turun ke 08, nomor berikutnya 09
  assert.equal(counterSetelahHapus('SEK.3-PR.01.07-09', 9, ada(1, 2, 3, 4, 5, 6, 7, 8)), 8);
  // yang dihapus bukan nomor terakhir (counter 10): tidak ada yang berubah, 05 menjadi celah
  assert.equal(counterSetelahHapus('SEK.3-PR.01.07-05', 10, ada(1, 2, 3, 4, 6, 7, 8, 9, 10)), null);
  // 09 sempat hilang lalu 10 dihapus: counter turun ke 08, jadi 09 yang kosong dipakai lagi
  assert.equal(counterSetelahHapus('SEK.3-PR.01.07-10', 10, ada(1, 2, 3, 4, 5, 6, 7, 8)), 8);
  // nomor terakhir yang masih ada di bawahnya tetap dihormati
  assert.equal(counterSetelahHapus('SEK.3-PR.01.07-10', 10, ada(1, 2, 3, 9)), 9);
  // semua dihapus -> counter 0, nomor berikutnya 01
  assert.equal(counterSetelahHapus('SEK.3-PR.01.07-01', 1, []), 0);
  // Nota Dinas dan Surat Keputusan memakai format berbeda tetapi urutnya terbaca sama
  assert.equal(counterSetelahHapus('SEK.3-PR.01.07-03/XI/2026', 3, ['SEK.3-PR.01.07-01', 'SEK.3-PR.01.07-02/XI/2026']), 2);
  assert.equal(counterSetelahHapus('SEK.3-02.AR.04.02 TAHUN 2026', 2, ['SEK.3-01.AR.04.02 TAHUN 2026']), 1);
  // nomor yang tidak dikenali (mis. nomor luar) tidak menyentuh counter
  assert.equal(counterSetelahHapus('B-123/SJ/2026', 5, ada(1, 2)), null);
});
