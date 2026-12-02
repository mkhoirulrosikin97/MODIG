import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buatToken, tokenValid, passwordBenar, ambilCookie, cookieMasuk, cookieKeluar } from '../lib/auth.js';

process.env.APP_PASSWORD = 'rahasia-uji';

test('token sesi valid, kedaluwarsa, dan dipalsukan', () => {
  const t = buatToken(1_000_000_000_000);
  assert.ok(tokenValid(t, 1_000_000_000_000 + 1000));
  assert.ok(!tokenValid(t, 1_000_000_000_000 + 8 * 24 * 3600 * 1000), 'lewat 7 hari harus ditolak');
  const [exp, mac] = t.split('.');
  assert.ok(!tokenValid(`${+exp + 99999}.${mac}`, 1_000_000_000_000), 'masa berlaku tidak boleh diperpanjang sendiri');
  assert.ok(!tokenValid('', 0) && !tokenValid('abc', 0) && !tokenValid(undefined, 0));
});

test('mengganti password mengeluarkan semua sesi lama', () => {
  const t = buatToken();
  process.env.APP_PASSWORD = 'baru';
  assert.ok(!tokenValid(t));
  process.env.APP_PASSWORD = 'rahasia-uji';
});

test('password dan cookie', () => {
  assert.ok(passwordBenar('rahasia-uji'));
  assert.ok(!passwordBenar('salah') && !passwordBenar('') && !passwordBenar(undefined));
  const c = cookieMasuk({ headers: { 'x-forwarded-proto': 'https' } });
  assert.match(c, /HttpOnly/); assert.match(c, /Secure/); assert.match(c, /SameSite=Strict/);
  assert.match(cookieKeluar({ headers: {} }), /Max-Age=0/);
  assert.equal(ambilCookie({ headers: { cookie: 'a=1; modig_sesi=xyz.abc; b=2' } }), 'xyz.abc');
});

test('vektor tanda tangan tetap (dipakai juga oleh uji Python agar kedua sisi sepakat)', () => {
  process.env.APP_PASSWORD = 'rahasia-uji';
  assert.equal(buatToken(1_000_000_000_000), '1000604800.' + buatToken(1_000_000_000_000).split('.')[1]);
  console.log('VEKTOR', buatToken(1_000_000_000_000));
});
