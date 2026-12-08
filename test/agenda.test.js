import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/neon-hook.mjs', import.meta.url);
process.env.APP_PASSWORD = 'rahasia-uji';
process.env.APP_USERNAME = 'Bendahara';
process.env.DATABASE_URL = 'postgres://u:p@localhost/uji';

const { bersihAgenda, tglSah, bulanSah } = await import('../lib/agenda.js');
const { sql } = await import('../lib/db.js');
const auth = (await import('../api/auth.js')).default;
const agenda = (await import('../api/agenda.js')).default;

test('validasi agenda: tanggal, jam, urutan jam, isian dibersihkan', () => {
  assert.ok(tglSah('2026-12-31') && !tglSah('2026-02-30') && !tglSah('26-1-1') && !tglSah('2026-13-01'));
  assert.ok(bulanSah('2026-12') && !bulanSah('2026-13') && !bulanSah('') && !bulanSah(undefined));
  const ok = bersihAgenda({ judul: '  Rapat   anggaran ', tanggal: '2026-12-10', jam: '09:30', jam_selesai: '11:00', pimpinan: ' Kepala Biro ', lokasi: '', catatan: '' });
  assert.deepEqual(ok.data, { tanggal: '2026-12-10', jam: '09:30', jam_selesai: '11:00', judul: 'Rapat anggaran', pimpinan: 'Kepala Biro', lokasi: null, catatan: null });
  assert.equal(bersihAgenda({ judul: '', tanggal: '2026-12-10', jam: '09:30' }).galat, 'Isi nama kegiatan');
  assert.match(bersihAgenda({ judul: 'x', tanggal: '2026-12-10', jam: '9:30' }).galat, /Jam mulai/);
  assert.match(bersihAgenda({ judul: 'x', tanggal: '2026-12-10', jam: '25:00' }).galat, /Jam mulai/);
  assert.match(bersihAgenda({ judul: 'x', tanggal: '2026-12-10', jam: '10:00', jam_selesai: '09:00' }).galat, /setelah jam mulai/);
  assert.equal(bersihAgenda({ judul: 'x', tanggal: '2026-12-10', jam: '10:00', jam_selesai: '' }).data.jam_selesai, null);
  assert.match(bersihAgenda({ judul: 'x', tanggal: 'besok', jam: '10:00' }).galat, /Tanggal/);
});

// basis data tiruan untuk api/agenda.js
const baris = [];
let id = 0;
sql.query = async (teks, p = []) => {
  const t = teks.replace(/\s+/g, ' ');
  if (/^(create|alter) (table|index)/.test(t)) return [];
  if (/^insert into agenda/.test(t)) { const r = { id: ++id, tanggal: p[0], jam: p[1], jam_selesai: p[2], judul: p[3], pimpinan: p[4], lokasi: p[5], catatan: p[6] }; baris.push(r); return [r]; }
  if (/^select .* from agenda where to_char/.test(t)) return baris.filter((r) => r.tanggal.slice(0, 7) === p[0]);
  if (/^select .* from agenda where tanggal >=/.test(t)) return baris.filter((r) => r.tanggal >= p[0]).slice(0, 6);
  if (/^update agenda/.test(t)) { const r = baris.find((x) => x.id === p[7]); return r ? [Object.assign(r, { tanggal: p[0], jam: p[1], jam_selesai: p[2], judul: p[3], pimpinan: p[4], lokasi: p[5], catatan: p[6] })] : []; }
  if (/^delete from agenda/.test(t)) { const i = baris.findIndex((x) => x.id === p[0]); return i < 0 ? [] : [baris.splice(i, 1)[0]]; }
  throw new Error('SQL tidak dikenal oleh basis data tiruan: ' + t);
};
const panggil = async (fn, { metode = 'POST', body, cookie = '', query = {} } = {}) => {
  const h = {}, res = { code: 200, setHeader: (k, v) => { h[k] = v; }, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  await fn({ method: metode, body, query, headers: { cookie, 'x-forwarded-proto': 'https' } }, res);
  const set = [].concat(h['Set-Cookie'] || []).map((c) => c.split(';')[0]).filter((c) => !/=$/.test(c)).join('; ');
  return { kode: res.code, ...res.body, cookie: set };
};

test('API agenda: wajib masuk; tambah, lihat per bulan, ubah, hapus', async () => {
  assert.equal((await panggil(agenda, { metode: 'GET' })).kode, 401);
  const cookie = (await panggil(auth, { body: { username: 'bendahara', password: 'rahasia-uji' } })).cookie;
  const baru = await panggil(agenda, { cookie, body: { judul: 'Rapim', tanggal: '2026-12-15', jam: '08:00', jam_selesai: '10:00', pimpinan: 'Kepala Biro' } });
  assert.equal(baru.kode, 200); assert.equal(baru.judul, 'Rapim');
  assert.equal((await panggil(agenda, { cookie, body: { judul: 'Salah', tanggal: '2026-12-15', jam: '10:00', jam_selesai: '09:00' } })).kode, 400);
  const bln = await panggil(agenda, { cookie, metode: 'GET', query: { bulan: '2026-12' } });
  assert.equal(bln.rows.length, 1); assert.equal(bln.bulan, '2026-12');
  assert.equal((await panggil(agenda, { cookie, metode: 'GET', query: { bulan: '2027-01' } })).rows.length, 0);
  const ubah = await panggil(agenda, { cookie, metode: 'PUT', query: { id: baru.id }, body: { judul: 'Rapim ubah', tanggal: '2026-12-16', jam: '13:00' } });
  assert.equal(ubah.judul, 'Rapim ubah'); assert.equal(ubah.tanggal, '2026-12-16');
  assert.equal((await panggil(agenda, { cookie, metode: 'PUT', query: { id: 999 }, body: { judul: 'x', tanggal: '2026-12-16', jam: '13:00' } })).kode, 404);
  assert.equal((await panggil(agenda, { cookie, metode: 'DELETE', query: { id: baru.id } })).ok, true);
  assert.equal((await panggil(agenda, { cookie, metode: 'DELETE', query: { id: baru.id } })).kode, 404);
});
