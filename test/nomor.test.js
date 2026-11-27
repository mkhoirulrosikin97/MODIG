// Jalankan: node --test   (butuh db/seed.json; di-skip kalau tidak ada)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buatNomor, grupOf, urutDariNomor } from '../lib/nomor.js';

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
