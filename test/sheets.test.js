import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/neon-hook.mjs', import.meta.url);
process.env.DATABASE_URL = 'postgres://u:p@localhost/uji';
const S = await import('../lib/sheets.js');

const ID = 'ABCdef123456789012345678901234567890';
test('idSheet: link atau ID, selain itu kosong', () => {
  assert.equal(S.idSheet(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`), ID);
  assert.equal(S.idSheet(ID), ID);
  assert.equal(S.idSheet('https://example.com/abc'), '');
  assert.equal(S.idSheet(''), '');
});

test('serial: tanggal -> nomor seri Sheets, kosong bila tidak valid', () => {
  assert.equal(S.serial('1970-01-01'), 25569);
  assert.equal(S.serial('2026-12-14'), 46370);
  assert.equal(S.serial(null), '');
  assert.equal(S.serial('besok'), '');
});

test('barisSheet: urutan kolom sama dengan HEAD, kosong jadi teks kosong', () => {
  const r = { id: 7, tgl_masuk: '2026-12-14', tgl_surat: '2026-12-14', jenis: 'Nota Dinas', kode: 'KU.01.01', nomor: 'SEK.3-KU.01.01-1/XII/2026', perihal: 'Uji', pengawas: true,
    lampiran: [{ nama: 'a.pdf', link: 'https://x/a' }], induk_nomor: 'N-1' };
  const b = S.barisSheet(r);
  assert.equal(b.length, S.HEAD.length);
  assert.equal(b[0], 7); assert.equal(b[2], 46370); assert.equal(b[5], r.nomor); assert.equal(b[10], true); assert.equal(b[11], false);
  assert.equal(b[7], ''); assert.equal(b[15], ''); assert.equal(b[22], 'a.pdf: https://x/a'); assert.equal(b[23], 'N-1');
});

// Google tiruan: mencatat semua permintaan.
const panggilan = [];
let kolomA = [['NO'], [1], [2], [3]];
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  const j = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (url.includes('oauth2.googleapis.com')) return j({ access_token: 'tok', expires_in: 3600 });
  panggilan.push({ url: decodeURIComponent(url), method: opt.method || 'GET', body: opt.body ? JSON.parse(opt.body) : null });
  if (url.includes('fields=properties.title')) return j({ properties: { title: 'Arsip 2026' }, sheets: [{ properties: { sheetId: 5, title: S.TAB } }] });
  if (url.includes('/values/') && url.includes('A%3AA')) return j({ values: kolomA });
  return j({});
};
process.env.GOOGLE_CLIENT_ID = 'i'; process.env.GOOGLE_CLIENT_SECRET = 's'; process.env.GOOGLE_REFRESH_TOKEN = 'r';
const bersih = () => { panggilan.length = 0; };

test('sinkronSemua: judul kolom + semua baris, hanya tab Arsip Aplikasi', async () => {
  bersih();
  const n = await S.sinkronSemua(ID, [{ id: 1, nomor: 'A', lampiran: [] }, { id: 2, nomor: 'B', lampiran: [] }]);
  assert.equal(n, 2);
  const put = panggilan.find((p) => p.method === 'PUT');
  assert.ok(put.url.includes(`'${S.TAB}'!A1`));
  assert.deepEqual(put.body.values[0], S.HEAD);
  assert.deepEqual(put.body.values.map((v) => v[0]), ['NO', 1, 2]);
  assert.ok(panggilan.some((p) => p.url.includes(':clear')));
});

test('sinkronSatu: baris yang sudah ada ditimpa di tempat, yang baru ditambahkan', async () => {
  bersih();
  await S.sinkronSatu(ID, { id: 2, nomor: 'B2', lampiran: [] });
  const put = panggilan.find((p) => p.method === 'PUT');
  assert.ok(put.url.includes(`'${S.TAB}'!A3`));          // id 2 ada di baris ke-3 (judul + id 1 + id 2)
  assert.ok(!panggilan.some((p) => p.url.includes(':append')));
  bersih();
  await S.sinkronSatu(ID, { id: 9, nomor: 'Z', lampiran: [] });
  assert.ok(panggilan.some((p) => p.url.includes(':append')));
});

test('hapusSatu: hanya menghapus baris yang cocok', async () => {
  bersih();
  await S.hapusSatu(ID, 3);
  const b = panggilan.find((p) => p.url.includes(':batchUpdate'));
  assert.deepEqual(b.body.requests[0].deleteDimension.range, { sheetId: 5, dimension: 'ROWS', startIndex: 3, endIndex: 4 });
  bersih();
  await S.hapusSatu(ID, 99);
  assert.ok(!panggilan.some((p) => p.url.includes(':batchUpdate')));
});

test('sinkronBaris/hapusBaris: tidak melakukan apa pun bila Google belum disambungkan', async () => {
  const simpan = process.env.GOOGLE_REFRESH_TOKEN; delete process.env.GOOGLE_REFRESH_TOKEN;
  bersih();
  await S.sinkronBaris(1); await S.hapusBaris(1);
  assert.equal(panggilan.length, 0);
  process.env.GOOGLE_REFRESH_TOKEN = simpan;
});
