import test from 'node:test';
import assert from 'node:assert/strict';
import { idFolder, bulanDari, namaFileAman, unggah, FOLDER_JENIS } from '../lib/drive.js';

test('idFolder dari link atau ID', () => {
  assert.equal(idFolder('https://drive.google.com/drive/folders/1AbC_dEf-GhIjKlMnOp?usp=sharing'), '1AbC_dEf-GhIjKlMnOp');
  assert.equal(idFolder('https://drive.google.com/drive/u/0/folders/1AbC_dEf-GhIjKlMnOp'), '1AbC_dEf-GhIjKlMnOp');
  assert.equal(idFolder('1AbC_dEf-GhIjKlMnOp'), '1AbC_dEf-GhIjKlMnOp');
  assert.equal(idFolder(''), '');
  assert.equal(idFolder('bukan link'), '');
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
    if (u.includes('/upload/')) { log.push('UPLOAD'); return j({ id: 'F1', webViewLink: 'https://drive.google.com/file/d/F1/view' }); }
    if (opt.method === 'POST') {
      const b = JSON.parse(opt.body); const id = 'D' + (folder.length + 1);
      folder.push({ id, name: b.name, induk: b.parents[0] }); return j({ id });
    }
    const q = new URL(u).searchParams.get('q'), nama = /name = '(.*?)' and '(.*?)' in parents/.exec(q);
    return j({ files: folder.filter((x) => x.name === nama[1] && x.induk === nama[2]).map((x) => ({ id: x.id })) });
  };
  return { f, folder, log };
}

test('unggah membuat bulan lalu jenis, dan memakai ulang folder yang sudah ada', async () => {
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', GOOGLE_REFRESH_TOKEN: 'c' });
  const { f, folder } = googlePalsu();
  const p = { isi: Buffer.from('x'), nama: 'a.pdf', jenis: 'Nota Dinas', tglSurat: '2026-03-10', induk: 'ROOT' };
  const a = await unggah(p, f);
  assert.equal(a.folder, '03 Maret / Nota Dinas & Surat Dinas');
  assert.equal(a.link, 'https://drive.google.com/file/d/F1/view');
  assert.deepEqual(folder.map((x) => [x.name, x.induk]), [['03 Maret', 'ROOT'], ['Nota Dinas & Surat Dinas', 'D1']]);
  await unggah({ ...p, jenis: 'Surat Dinas' }, f); // folder yang sama, tidak membuat baru
  assert.equal(folder.length, 2);
  await unggah({ ...p, jenis: 'Surat Perintah' }, f); // hanya folder jenis baru
  assert.equal(folder.length, 3);
});

test('unggah menolak jenis file, jenis naskah, dan tanggal yang salah', async () => {
  const p = { isi: Buffer.from('x'), nama: 'a.pdf', jenis: 'Nota Dinas', tglSurat: '2026-03-10', induk: 'ROOT' };
  await assert.rejects(unggah({ ...p, nama: 'a.exe' }, () => {}), /tidak didukung/);
  await assert.rejects(unggah({ ...p, jenis: 'X' }, () => {}), /tidak dikenal/);
  await assert.rejects(unggah({ ...p, tglSurat: '' }, () => {}), /Tanggal surat/);
});
