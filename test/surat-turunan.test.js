import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/neon-hook.mjs', import.meta.url);
process.env.APP_PASSWORD = 'rahasia-uji'; process.env.APP_USERNAME = 'admin'; process.env.DATABASE_URL = 'postgres://u:p@localhost/uji';

const { sql } = await import('../lib/db.js');
const auth = (await import('../api/auth.js')).default;
const surat = (await import('../api/surat.js')).default;

// basis data tiruan: hanya pernyataan yang dipakai jalur surat turunan
const baris = [{ id: 1, unit: 'KU', jenis: 'Nota Dinas', kode: 'KU.01.01', tgl_surat: '2026-11-20', nomor: 'SEK.3-KU.01.01-198/XI/2026', perihal: 'Permohonan', induk_id: null, lampiran: [] }];
sql.query = async (teks, p = []) => {
  const t = teks.replace(/\s+/g, ' ');
  if (/^(create|alter) table/.test(t)) return [];
  if (/^select id, unit, jenis, kode, .* from surat where id = \$1 and induk_id is null/.test(t)) return baris.filter((r) => r.id === p[0] && r.induk_id === null);
  if (/^insert into surat/.test(t)) {
    const r = { id: baris.length + 1, unit: p[0], tgl_surat: p[2], jenis: p[3], kode: p[4], nomor: null, perihal: p[5], asal: p[6], penandatangan: p[7], tujuan: p[8], status: 'Menunggu TTD', nomor_luar: true, induk_id: p[10], lampiran: [] };
    baris.push(r); return [r];
  }
  if (/^select count/.test(t)) return [{ total: baris.filter((r) => r.induk_id === null).length }];
  if (/^select .* from surat where induk_id = any/.test(t)) return baris.filter((r) => p[0].includes(r.induk_id));
  if (/^select .* from surat where .*induk_id is null/.test(t)) return baris.filter((r) => r.induk_id === null);
  if (/^select induk_id, nomor from surat where id/.test(t)) return baris.filter((r) => r.id === p[0]);
  if (/^select 1 from surat where lower\(nomor\)/.test(t)) return baris.filter((r) => r.nomor && r.nomor.toLowerCase() === p[0].toLowerCase() && r.id !== p[1]);
  if (/^update surat set/.test(t)) {
    const r = baris.find((x) => x.id === p[p.length - 1]); if (!r) return [];
    for (const m of t.matchAll(/(\w+) = \$(\d+)/g)) if (m[1] !== 'id') r[m[1]] = p[+m[2] - 1];
    return [r];
  }
  throw new Error('SQL tidak dikenal: ' + t);
};

const panggil = async (metode, { body, query = {}, cookie } = {}) => {
  const h = {}, res = { code: 200, setHeader: (k, v) => { h[k] = v; }, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  await surat({ method: metode, body, query, headers: { cookie, 'x-forwarded-proto': 'https' } }, res);
  return { ...res.body, st: res.code };
};
const masuk = async () => {
  const h = {}, res = { setHeader: (k, v) => { h[k] = v; }, status() { return this; }, json() { return this; } };
  await auth({ method: 'POST', body: { username: 'admin', password: 'rahasia-uji' }, headers: { 'x-forwarded-proto': 'https' } }, res);
  return h['Set-Cookie'].map((c) => c.split(';')[0]).join('; ');
};

test('surat turunan: dibuat dari induk, tampil di bawahnya, nomor menyusul', async () => {
  const cookie = await masuk();
  // tanpa perihal / induk tidak ada
  assert.equal((await panggil('POST', { cookie, body: { induk_id: 1, perihal: ' ' } })).st, 400);
  assert.equal((await panggil('POST', { cookie, body: { induk_id: 99, perihal: 'X' } })).st, 400);

  const baru = await panggil('POST', { cookie, body: { induk_id: 1, perihal: 'Penyampaian Laporan', penandatangan: 'Sekretaris Jenderal' } });
  assert.equal(baru.st, 201);
  assert.deepEqual([baru.nomor, baru.induk_id, baru.jenis, baru.kode, baru.tgl_surat, baru.status], [null, 1, 'Nota Dinas', 'KU.01.01', '2026-11-20', 'Menunggu TTD']);   // jenis dan tanggal surat mengikuti induk -> folder Drive sama
  assert.equal((await panggil('POST', { cookie, body: { induk_id: baru.id, perihal: 'Cucu' } })).st, 400);   // turunan tidak bisa jadi induk

  const daftar = await panggil('GET', { cookie });
  assert.equal(daftar.total, 1); assert.equal(daftar.rows.length, 1);                      // daftar utama hanya induk
  assert.deepEqual(daftar.rows[0].turunan.map((x) => x.id), [baru.id]);                    // turunan ikut di bawah induknya

  // nomor menyusul, hanya untuk turunan
  assert.equal((await panggil('PATCH', { cookie, query: { id: '1' }, body: { nomor: 'SEK.3-XX' } })).st, 400);        // induk nomornya tidak bisa diubah
  assert.equal((await panggil('PATCH', { cookie, query: { id: String(baru.id) }, body: { nomor: 'SEK.3-KU.01.01-1/XI/2026' } })).st, 400);   // jangan menyamar nomor kita
  assert.equal((await panggil('PATCH', { cookie, query: { id: String(baru.id) }, body: { nomor: 'sek.3-ku.01.01-198/xi/2026' } })).st, 400);   // sama dengan nomor yang sudah ada
  const ok = await panggil('PATCH', { cookie, query: { id: String(baru.id) }, body: { nomor: ' B-123/SJ/2026 ', status: 'Ditandatangani' } });
  assert.equal(ok.st, 200); assert.equal(ok.nomor, 'B-123/SJ/2026'); assert.equal(ok.status, 'Ditandatangani');
  assert.equal((await panggil('PATCH', { cookie, query: { id: String(baru.id) }, body: { nomor: '' } })).nomor, null);   // dikosongkan lagi (mis. salah ketik)
});
