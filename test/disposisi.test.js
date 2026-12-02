import test from 'node:test';
import assert from 'node:assert/strict';
import { kodeIndeks, bersihTujuan, DISPO_TUJUAN, MAKS_TUJUAN } from '../lib/disposisi.js';

test('nomor indeks: urut/SEK.3/bulan romawi/tahun dari tanggal diterima', () => {
  assert.equal(kodeIndeks(1466, '2026-11-20'), '1466/SEK.3/XI/2026');
  assert.equal(kodeIndeks(1, '2027-01-05'), '1/SEK.3/I/2027');
  assert.equal(kodeIndeks(300, '2026-12-31'), '300/SEK.3/XII/2026');
  assert.equal(kodeIndeks(7, '2026-04-09'), '7/SEK.3/IV/2026');
  assert.equal(kodeIndeks(7, '2026-09-09'), '7/SEK.3/IX/2026');
});

test('daftar tujuan disposisi: dirapikan, ganda dan kosong dibuang, batas jumlah dan panjang', () => {
  assert.deepEqual(bersihTujuan(['  Budi   Santoso ', '', 'Budi Santoso', 'Sari']), ['Budi Santoso', 'Sari']);
  assert.deepEqual(bersihTujuan([]), []);
  assert.equal(bersihTujuan('Budi'), null);
  assert.equal(bersihTujuan(['Budi', 5]), null);
  assert.equal(bersihTujuan(Array.from({ length: MAKS_TUJUAN + 1 }, (_, i) => 'Nama ' + i)), null);
  assert.equal(bersihTujuan(['x'.repeat(61)]), null);
  assert.deepEqual(bersihTujuan(DISPO_TUJUAN), DISPO_TUJUAN);   // daftar bawaan lolos validasinya sendiri
});
