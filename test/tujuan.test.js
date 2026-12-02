import test from 'node:test';
import assert from 'node:assert/strict';
import { TUJUAN } from '../lib/tujuan.js';

test('daftar tujuan: tanpa awalan Internal SRIKANDI, tanpa duplikat, tanpa spasi berlebih', () => {
  assert.equal(TUJUAN.length, 43);
  assert.equal(new Set(TUJUAN).size, TUJUAN.length);
  for (const t of TUJUAN) {
    assert.ok(!/srikandi/i.test(t), t);
    assert.equal(t, t.trim());
    assert.ok(!/\t|\s{2,}/.test(t), t);
  }
});

import { GRUP_TUJUAN } from '../lib/tujuan.js';

test('grup tujuan: jumlah anggota, tanpa duplikat, semua ada di daftar', () => {
  const n = Object.fromEntries(Object.entries(GRUP_TUJUAN).map(([g, a]) => [g, a.length]));
  assert.deepEqual(n, { 'Pimti Madya': 4, 'Ses Unit Utama dan Kapus': 5, 'Pimti Pratama': 17, Kakanwil: 20 });
  for (const a of Object.values(GRUP_TUJUAN)) {
    assert.equal(new Set(a).size, a.length);
    for (const t of a) assert.ok(TUJUAN.includes(t));
  }
  assert.ok(GRUP_TUJUAN['Pimti Madya'].some((t) => t.startsWith('SOFIA ALATAS - Direktur Jenderal')));
  assert.ok(GRUP_TUJUAN['Pimti Pratama'].some((t) => t.startsWith('SOFIA ALATAS - Direktur Penyusunan')));
  assert.ok(!GRUP_TUJUAN['Pimti Pratama'].some((t) => t.startsWith('Natalius')));
});
