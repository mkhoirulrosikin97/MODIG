import test from 'node:test';
import assert from 'node:assert/strict';
import { idFolder, bulanDari, namaFileAman, mulaiUnggahan, FOLDER_JENIS } from '../lib/drive.js';

test('idFolder dari link atau ID', () => {
  assert.equal(idFolder('https://drive.google.com/drive/folders/1AbC_dEf-GhIjKlMnOp?usp=sharing'), '1AbC_dEf-GhIjKlMnOp');
  assert.equal(idFolder('https://drive.google.com/drive/u/0/folders/1AbC_dEf-GhIjKlMnOp'), '1AbC_dEf-GhIjKlMnOp');
  assert.equal(idFolder('1AbC_dEf-GhIjKlMnOp'), '1AbC_dEf-GhIjKlMnOp');
  assert.equal(idFolder(''), '');
  assert.equal(idFolder('bukan link'), '');
});

test('nama file panjang tetap berakhiran .pdf', () => {
  const n = namaFileAman('SEK.3-KU.04.03-01/I/2026 - ' + 'Nota Dinas perihal permohonan data '.repeat(8) + '.pdf');
  assert.ok(n.length <= 150);
  assert.ok(n.endsWith('.pdf'));
});

test('bulan dan nama file', () => {
  assert.equal(bulanDari('2026-01-05'), '01 Januari');
  assert.equal(bulanDari('2026-12-31'), '12 Desember');
  assert.equal(bulanDari('xx'), null);
  assert.equal(namaFileAman('SEK.3-KU.04.03-01/I/2026 - surat.pdf'), 'SEK.3-KU.04.03-01-I-2026 - surat.pdf');
  assert.equal(FOLDER_JENIS['Nota Dinas'], FOLDER_JENIS['Surat Dinas']);
});

// Google palsu: folder disimpan di memori, supaya terlihat folder dibuat sekali dan dipakai ulang.
function googlePalsu() {
  const folder = [], log = [];
  const f = async (url, opt = {}) => {
    const u = String(url), j = (o, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => o });
    log.push(u.split('?')[0]);
    if (u.includes('oauth2')) return j({ access_token: 't', expires_in: 3600 });
    if (u.includes('/upload/')) { log.push({ origin: opt.headers.origin, mime: opt.headers['x-upload-content-type'], body: JSON.parse(opt.body) }); return { ok: true, status: 200, headers: { get: () => 'https://sesi.google/abc' }, json: async () => ({}) }; }
    if (opt.method === 'POST') {
      const b = JSON.parse(opt.body); const id = 'D' + (folder.length + 1);
      folder.push({ id, name: b.name, induk: b.parents[0] }); return j({ id });
    }
    const q = new URL(u).searchParams.get('q'), nama = /name = '(.*?)' and '(.*?)' in parents/.exec(q);
    return j({ files: folder.filter((x) => x.name === nama[1] && x.induk === nama[2]).map((x) => ({ id: x.id })) });
  };
  return { f, folder, log };
}

test('mulaiUnggahan membuat bulan lalu jenis, memakai ulang folder, dan memberi alamat sesi', async () => {
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', GOOGLE_REFRESH_TOKEN: 'c' });
  const { f, folder, log } = googlePalsu();
  const p = { nama: 'a.pdf', jenis: 'Nota Dinas', tglSurat: '2026-03-10', induk: 'ROOT', origin: 'https://modig.vercel.app' };
  const a = await mulaiUnggahan(p, f);
  assert.equal(a.folder, '03 Maret / Nota Dinas & Surat Dinas');
  assert.equal(a.url, 'https://sesi.google/abc');
  assert.deepEqual(folder.map((x) => [x.name, x.induk]), [['03 Maret', 'ROOT'], ['Nota Dinas & Surat Dinas', 'D1']]);
  const sesi = log.find((x) => x.origin);
  assert.equal(sesi.origin, 'https://modig.vercel.app'); // wajib, kalau tidak browser kena CORS
  assert.equal(sesi.mime, 'application/pdf');
  assert.deepEqual(sesi.body, { name: 'a.pdf', parents: ['D2'] });
  await mulaiUnggahan({ ...p, jenis: 'Surat Dinas' }, f); // folder yang sama, tidak membuat baru
  assert.equal(folder.length, 2);
  await mulaiUnggahan({ ...p, jenis: 'Surat Perintah' }, f); // hanya folder jenis baru
  assert.equal(folder.length, 3);
});

test('nama file bebas, tanpa ekstensi pun diterima', async () => {
  const { f, log } = googlePalsu();
  const p = { nama: 'surat tanpa ekstensi', jenis: 'Surat Keputusan', tglSurat: '2026-05-01', induk: 'ROOT', origin: 'x' };
  await mulaiUnggahan(p, f);
  assert.equal(log.find((x) => x.origin).mime, 'application/octet-stream');
});

test('mulaiUnggahan menolak jenis naskah dan tanggal yang salah', async () => {
  const p = { nama: 'a.pdf', jenis: 'Nota Dinas', tglSurat: '2026-03-10', induk: 'ROOT', origin: 'x' };
  await assert.rejects(mulaiUnggahan({ ...p, jenis: 'X' }, () => {}), /tidak dikenal/);
  await assert.rejects(mulaiUnggahan({ ...p, tglSurat: '' }, () => {}), /Tanggal surat/);
});

test('mulaiUnggahan tanpaJenis: folder bulan saja di dalam folder induk, tanpa folder jenis', async () => {
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', GOOGLE_REFRESH_TOKEN: 'c' });
  const { f, folder, log } = googlePalsu();
  const p = { nama: 'masuk.pdf', jenis: 'Surat Masuk', tglSurat: '2026-12-14', induk: 'MASUK', origin: 'x', tanpaJenis: true };
  const a = await mulaiUnggahan(p, f);
  assert.equal(a.folder, '12 Desember');
  assert.deepEqual(folder.map((x) => [x.name, x.induk]), [['12 Desember', 'MASUK']]);
  assert.deepEqual(log.find((x) => x.origin).body, { name: 'masuk.pdf', parents: ['D1'] });
  await mulaiUnggahan(p, f);   // bulan yang sama dipakai ulang
  assert.equal(folder.length, 1);
  await assert.rejects(mulaiUnggahan({ ...p, tglSurat: '' }, () => {}), /Tanggal surat/);
});
