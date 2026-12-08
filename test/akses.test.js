import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/neon-hook.mjs', import.meta.url);   // database sungguhan tidak dibutuhkan

process.env.APP_PASSWORD = 'rahasia-uji';
process.env.APP_USERNAME = 'Bendahara';
process.env.DATABASE_URL = 'postgres://u:p@localhost/uji';     // tidak pernah dihubungi: sql.query diganti basis data tiruan di bawah

const { hashPassword, cekPassword, izinkan, bersihMenu, usernameSah, passwordSah, menuBoleh, KUNCI_MENU } = await import('../lib/akses.js');
const { buatId, bacaId } = await import('../lib/auth.js');
const { sql, handler } = await import('../lib/db.js');
const auth = (await import('../api/auth.js')).default;
const kelola = (await import('../api/pengguna.js')).default;

test('password di-hash (garam acak) dan dicek', () => {
  const h = hashPassword('kata-sandi-1');
  assert.notEqual(h, hashPassword('kata-sandi-1'));
  assert.ok(cekPassword('kata-sandi-1', h) && !cekPassword('salah', h) && !cekPassword('', h) && !cekPassword('x', 'rusak') && !cekPassword(5, h));
});

test('validasi username, password, menu', () => {
  assert.ok(usernameSah('budi.s') && usernameSah('a-b_9') && !usernameSah('ab') && !usernameSah('Budi') && !usernameSah('-budi') && !usernameSah('a b c'));
  assert.ok(passwordSah('12345678') && !passwordSah('1234567') && !passwordSah(null));
  assert.deepEqual(bersihMenu(['rapikan', 'arsip', 'ngawur', 'arsip']), ['arsip', 'rapikan']);   // urutan baku, yang tidak dikenal dibuang
  assert.deepEqual(bersihMenu('arsip'), []);
  assert.deepEqual(menuBoleh('admin', []), KUNCI_MENU);
});

test('aturan izin: admin semua, pengguna hanya menu yang dicentang, beda baca dan tulis', () => {
  const admin = { peran: 'admin', menu: KUNCI_MENU }, a = { peran: 'pengguna', menu: ['arsip'] }, r = { peran: 'pengguna', menu: ['rapikan'] };
  assert.ok(izinkan(admin, 'admin') && !izinkan(a, 'admin') && izinkan(a, undefined) && !izinkan(null, undefined));
  assert.ok(izinkan(a, ['arsip']) && !izinkan(a, ['suratmasuk']) && izinkan(admin, ['suratmasuk']));
  const surat = { baca: ['arsip', 'rapikan'], tulis: ['arsip'] };
  assert.ok(izinkan(r, surat, 'GET') && !izinkan(r, surat, 'POST') && !izinkan(r, surat, 'DELETE') && izinkan(a, surat, 'POST'));
});

test('cookie identitas: bertanda tangan, kedaluwarsa, tidak bisa dipalsukan', () => {
  const t = buatId({ jenis: 'd', username: 'budi', versi: 3 }, 1_000_000_000_000);
  assert.deepEqual(bacaId(t, 1_000_000_000_000 + 1000), { jenis: 'd', versi: 3, username: 'budi' });
  assert.equal(bacaId(t, 1_000_000_000_000 + 8 * 24 * 3600 * 1000), null);
  const [p, exp, mac] = t.split('.');
  const palsu = Buffer.from('e|0|budi').toString('base64url');          // mencoba menjadi akun server
  assert.equal(bacaId(`${palsu}.${exp}.${mac}`, 1_000_000_000_000), null);
  assert.equal(bacaId(`${p}.${+exp + 999}.${mac}`, 1_000_000_000_000), null);
  assert.equal(bacaId('', 0), null); assert.equal(bacaId(undefined, 0), null);
});

// ---- basis data tiruan: hanya pernyataan SQL yang dipakai api/auth.js, api/pengguna.js, lib/db.js ----
const tabel = new Map();
sql.query = async (teks, p = []) => {
  const t = teks.replace(/\s+/g, ' ');
  if (/^(create|alter) table/.test(t)) return [];
  if (/select count\(\*\)/.test(t)) return [{ n: [...tabel.values()].filter((r) => r.status === 'menunggu').length }];
  if (/^insert into pengguna/.test(t)) {
    if (tabel.has(p[0])) return [];
    tabel.set(p[0], { username: p[0], nama: p[1], pw_hash: p[2], alasan: p[3], peran: 'pengguna', status: 'menunggu', menu: [], versi: 0, dibuat: '2026-12-07' });
    return [{ username: p[0] }];
  }
  if (/where username = \$1 and status = 'aktif'/.test(t)) { const r = tabel.get(p[0]); return r?.status === 'aktif' ? [r] : []; }
  if (/^select username, nama, pw_hash/.test(t) || /^select username, status from pengguna/.test(t)) { const r = tabel.get(p[0]); return r ? [r] : []; }
  if (/^select .* from pengguna order by/.test(t)) return [...tabel.values()];
  const r = tabel.get(p[0]);
  if (/set status = 'aktif', peran/.test(t)) return Object.assign(r, { status: 'aktif', peran: p[1], menu: JSON.parse(p[2]), versi: r.versi + 1, disetujui_oleh: p[3] }), [];
  if (/set status = 'ditolak'/.test(t)) return Object.assign(r, { status: 'ditolak' }), [];
  if (/set peran = \$2, menu/.test(t)) return Object.assign(r, { peran: p[1], menu: JSON.parse(p[2]) }), [];
  if (/set status = 'nonaktif'/.test(t)) return Object.assign(r, { status: 'nonaktif', versi: r.versi + 1 }), [];
  if (/set status = 'aktif', versi/.test(t)) return Object.assign(r, { status: 'aktif', versi: r.versi + 1 }), [];
  if (/set pw_hash/.test(t)) return Object.assign(r, { pw_hash: p[1], versi: r.versi + 1 }), [];
  if (/^delete from pengguna/.test(t)) return tabel.delete(p[0]), [];
  throw new Error('SQL tidak dikenal oleh basis data tiruan: ' + t);
};

const panggil = async (fn, { metode = 'POST', body, cookie = '', query = {} } = {}) => {
  const h = {}, res = { code: 200, setHeader: (k, v) => { h[k] = v; }, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  await fn({ method: metode, body, query, headers: { cookie, 'x-forwarded-proto': 'https' } }, res);
  const set = [].concat(h['Set-Cookie'] || []).map((c) => c.split(';')[0]).filter((c) => !/=$/.test(c)).join('; ');
  return { kode: res.code, ...res.body, cookie: set };
};
const masuk = (username, password) => panggil(auth, { body: { username, password } });
const adminUtama = async () => (await masuk('bendahara', 'rahasia-uji')).cookie;

test('alur lengkap: daftar -> menunggu -> admin menyetujui -> masuk dengan menu terbatas -> dicabut', async () => {
  // belum ada akun: pesan galat sama untuk username tak dikenal dan password salah
  assert.equal((await masuk('budi', 'password-budi')).kode, 401);

  const d = await panggil(auth, { body: { aksi: 'daftar', username: 'Budi', nama: 'Budi Santoso', password: 'password-budi', alasan: 'Staf TU' } });
  assert.equal(d.kode, 200); assert.equal(tabel.get('budi').status, 'menunggu');
  assert.notEqual(tabel.get('budi').pw_hash, 'password-budi');
  assert.equal((await panggil(auth, { body: { aksi: 'daftar', username: 'budi', nama: 'X', password: 'password-lain' } })).kode, 409);   // username sudah dipakai
  assert.equal((await panggil(auth, { body: { aksi: 'daftar', username: 'bendahara', nama: 'X', password: 'password-lain' } })).kode, 409);   // meniru akun server
  assert.equal((await panggil(auth, { body: { aksi: 'daftar', username: 'cc', nama: 'X', password: 'password-lain' } })).kode, 400);
  assert.equal((await panggil(auth, { body: { aksi: 'daftar', username: 'cici', nama: 'Cici', password: 'pendek' } })).kode, 400);

  // password benar tetapi belum disetujui: ditolak dengan alasan; password salah tetap pesan umum
  const tunggu = await masuk('budi', 'password-budi');
  assert.equal(tunggu.kode, 403); assert.match(tunggu.error, /belum disetujui/);
  assert.equal((await masuk('budi', 'salah-salah')).kode, 401);

  // admin utama melihat dan menyetujui
  const admin = await adminUtama();
  assert.ok(admin);
  const daftar = await panggil(kelola, { metode: 'GET', cookie: admin });
  assert.equal(daftar.kode, 200); assert.equal(daftar.rows[0].username, 'budi'); assert.equal(daftar.rows[0].status, 'menunggu');
  assert.equal((await panggil(kelola, { cookie: admin, body: { aksi: 'setujui', username: 'budi', menu: [] } })).kode, 400);   // wajib pilih menu
  assert.equal((await panggil(kelola, { cookie: admin, body: { aksi: 'setujui', username: 'budi', menu: ['arsip', 'rapikan'] } })).kode, 200);

  const budi = await masuk('budi', 'password-budi');
  assert.equal(budi.kode, 200); assert.equal(budi.peran, 'pengguna'); assert.deepEqual(budi.menu, ['arsip', 'rapikan']);
  const cek = await panggil(auth, { metode: 'GET', cookie: budi.cookie });
  assert.deepEqual([cek.masuk, cek.peran, cek.menu], [true, 'pengguna', ['arsip', 'rapikan']]);

  // endpoint dijaga menurut menu; pengguna biasa tidak bisa membuka halaman admin
  const ok = (req, res) => res.json({ ok: 1 });
  const lewat = (aturan, m = 'GET') => panggil(handler(ok, aturan), { metode: m, cookie: budi.cookie });
  assert.equal((await lewat(['arsip'])).kode, 200);
  assert.equal((await lewat(['suratmasuk'])).kode, 403);
  assert.equal((await lewat({ baca: ['rapikan'], tulis: ['arsip'] }, 'GET')).kode, 200);
  assert.equal((await lewat({ baca: ['rapikan'], tulis: ['suratmasuk'] }, 'POST')).kode, 403);
  assert.equal((await panggil(kelola, { metode: 'GET', cookie: budi.cookie })).kode, 403);
  assert.equal((await panggil(kelola, { cookie: budi.cookie, body: { aksi: 'setujui', username: 'budi', peran: 'admin' } })).kode, 403);
  assert.equal((await panggil(handler(ok, ['arsip']), { cookie: '' })).kode, 401);

  // admin mengubah menu: berlaku seketika tanpa login ulang
  await panggil(kelola, { cookie: admin, body: { aksi: 'ubah', username: 'budi', menu: ['suratmasuk'] } });
  assert.equal((await lewat(['arsip'])).kode, 403); assert.equal((await lewat(['suratmasuk'])).kode, 200);

  // nonaktif: sesi yang sedang berjalan langsung mati, dan tidak bisa masuk lagi
  await panggil(kelola, { cookie: admin, body: { aksi: 'nonaktifkan', username: 'budi' } });
  assert.equal((await lewat(['suratmasuk'])).kode, 401);
  assert.equal((await masuk('budi', 'password-budi')).kode, 403);
  await panggil(kelola, { cookie: admin, body: { aksi: 'aktifkan', username: 'budi' } });
  assert.equal((await lewat(['suratmasuk'])).kode, 401, 'sesi lama tidak hidup lagi setelah diaktifkan ulang (versi berubah)');
  assert.equal((await masuk('budi', 'password-budi')).kode, 200);

  // reset password mengeluarkan sesi lama
  const lama = (await masuk('budi', 'password-budi')).cookie;
  assert.equal((await panggil(kelola, { cookie: admin, body: { aksi: 'reset_password', username: 'budi', password: 'pendek' } })).kode, 400);
  await panggil(kelola, { cookie: admin, body: { aksi: 'reset_password', username: 'budi', password: 'password-baru-1' } });
  assert.equal((await panggil(handler(ok, ['suratmasuk']), { cookie: lama })).kode, 401);
  assert.equal((await masuk('budi', 'password-budi')).kode, 401); assert.equal((await masuk('budi', 'password-baru-1')).kode, 200);
});

test('admin dari database, penolakan, dan perlindungan akun sendiri', async () => {
  await panggil(auth, { body: { aksi: 'daftar', username: 'sari', nama: 'Sari', password: 'password-sari' } });
  await panggil(auth, { body: { aksi: 'daftar', username: 'tono', nama: 'Tono', password: 'password-tono' } });
  const utama = await adminUtama();
  await panggil(kelola, { cookie: utama, body: { aksi: 'setujui', username: 'sari', peran: 'admin' } });   // admin tanpa centang menu
  await panggil(kelola, { cookie: utama, body: { aksi: 'tolak', username: 'tono' } });
  assert.match((await masuk('tono', 'password-tono')).error, /ditolak/);
  assert.equal((await panggil(kelola, { cookie: utama, body: { aksi: 'tolak', username: 'tono' } })).kode, 409);   // sudah diproses

  const sari = await masuk('sari', 'password-sari');
  assert.deepEqual([sari.kode, sari.peran, sari.menu], [200, 'admin', KUNCI_MENU]);
  assert.equal((await panggil(kelola, { metode: 'GET', cookie: sari.cookie })).kode, 200);
  assert.equal((await panggil(kelola, { cookie: sari.cookie, body: { aksi: 'nonaktifkan', username: 'sari' } })).kode, 400);
  assert.equal((await panggil(kelola, { cookie: sari.cookie, body: { aksi: 'hapus', username: 'sari' } })).kode, 400);
  assert.equal((await panggil(kelola, { cookie: sari.cookie, body: { aksi: 'ubah', username: 'sari', peran: 'pengguna', menu: ['arsip'] } })).kode, 400);
  assert.equal((await panggil(kelola, { cookie: sari.cookie, body: { aksi: 'hapus', username: 'tono' } })).kode, 200);
  assert.equal(tabel.has('tono'), false);
  assert.equal((await panggil(kelola, { cookie: sari.cookie, body: { aksi: 'hapus', username: 'tono' } })).kode, 404);
});

test('cookie identitas palsu tidak membuat admin', async () => {
  const sesi = (await adminUtama()).split('; ')[0];                         // sesi sah, tetapi identitas dikarang
  const palsu = `${sesi}; modig_id=${Buffer.from('e|0|penyusup').toString('base64url')}.9999999999.abc`;
  assert.equal((await panggil(kelola, { metode: 'GET', cookie: palsu })).kode, 401);
  assert.equal((await panggil(kelola, { metode: 'GET', cookie: sesi })).kode, 401);   // tanpa cookie identitas (sesi lama sebelum fitur ini) harus masuk ulang
});
