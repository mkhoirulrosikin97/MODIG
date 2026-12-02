// Simpan file surat ke Google Drive lewat REST API (tanpa paket tambahan).
// Susunan folder (dibuat otomatis bila belum ada):  <folder induk> / 01 Januari ... 12 Desember / <folder jenis> / <file>
// Bulan diambil dari tanggal surat. Nota Dinas dan Surat Dinas berbagi satu folder.
export const BULAN_FOLDER = ['01 Januari', '02 Februari', '03 Maret', '04 April', '05 Mei', '06 Juni', '07 Juli', '08 Agustus', '09 September', '10 Oktober', '11 November', '12 Desember'];
export const FOLDER_JENIS = {
  'Nota Dinas': 'Nota Dinas & Surat Dinas',
  'Surat Dinas': 'Nota Dinas & Surat Dinas',
  'Surat Keputusan': 'Surat Keputusan',
  'Surat Perintah': 'Surat Perintah',
};
export const MAKS_BYTE = 4 * 1024 * 1024; // batas body fungsi Vercel 4,5 MB
export const MIME = {
  pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
};

// Folder induk boleh diisi link Drive (https://drive.google.com/drive/folders/XXXX?...) atau ID-nya saja.
export const idFolder = (s) => {
  const t = String(s || '').trim();
  const m = /\/folders\/([\w-]+)/.exec(t) || /[?&]id=([\w-]+)/.exec(t);
  if (m) return m[1];
  return /^[\w-]{10,}$/.test(t) ? t : '';
};

export const ekstensi = (nama) => (/\.([A-Za-z0-9]+)$/.exec(nama || '') || [])[1]?.toLowerCase() || '';
// Karakter yang dilarang di nama file (/ \ : * ? " < > |) diganti "-".
export const namaFileAman = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 150);

export const bulanDari = (tgl) => {
  const m = /^\d{4}-(\d{2})-\d{2}$/.exec(tgl || '');
  return m && +m[1] >= 1 && +m[1] <= 12 ? BULAN_FOLDER[+m[1] - 1] : null;
};

const kutip = (s) => s.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
const API = 'https://www.googleapis.com/drive/v3';
const SEMUA = 'supportsAllDrives=true';

let tokenCache = { nilai: '', habis: 0 };
async function token(f) {
  if (tokenCache.nilai && Date.now() < tokenCache.habis) return tokenCache.nilai;
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: rahasia, GOOGLE_REFRESH_TOKEN: refresh } = process.env;
  if (!id || !rahasia || !refresh) throw new Error('Google Drive belum disambungkan (lihat README bagian Google Drive)');
  const r = await f('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: rahasia, refresh_token: refresh, grant_type: 'refresh_token' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('Akses Google Drive ditolak, buat ulang GOOGLE_REFRESH_TOKEN (' + (j.error || r.status) + ')');
  tokenCache = { nilai: j.access_token, habis: Date.now() + (j.expires_in - 60) * 1000 };
  return tokenCache.nilai;
}

async function drive(f, url, opt = {}) {
  const r = await f(url, { ...opt, headers: { ...opt.headers, authorization: 'Bearer ' + (await token(f)) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Google Drive: ' + (j.error?.message || r.status));
  return j;
}

// Cari folder bernama `nama` di dalam `induk`; buat bila belum ada.
export async function pastikanFolder(f, induk, nama) {
  const q = `name = '${kutip(nama)}' and '${induk}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const cari = await drive(f, `${API}/files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`);
  if (cari.files?.[0]) return cari.files[0].id;
  const baru = await drive(f, `${API}/files?${SEMUA}&fields=id`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: nama, mimeType: 'application/vnd.google-apps.folder', parents: [induk] }),
  });
  return baru.id;
}

// Kembalikan { id, link, folder } file yang baru diunggah.
export async function unggah({ isi, nama, jenis, tglSurat, induk }, f = fetch) {
  const bulan = bulanDari(tglSurat), folderJenis = FOLDER_JENIS[jenis];
  if (!bulan) throw new Error('Tanggal surat tidak valid, tidak bisa menentukan folder bulan');
  if (!folderJenis) throw new Error('Jenis naskah tidak dikenal: ' + jenis);
  const mime = MIME[ekstensi(nama)];
  if (!mime) throw new Error('Jenis file tidak didukung (pakai PDF, Word, JPG, atau PNG)');
  const fBulan = await pastikanFolder(f, induk, bulan);
  const fJenis = await pastikanFolder(f, fBulan, folderJenis);

  const batas = 'modig' + Date.now().toString(36);
  const meta = JSON.stringify({ name: nama, parents: [fJenis] });
  const badan = Buffer.concat([
    Buffer.from(`--${batas}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${batas}\r\nContent-Type: ${mime}\r\n\r\n`),
    isi, Buffer.from(`\r\n--${batas}--`),
  ]);
  const j = await drive(f, `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&${SEMUA}&fields=id,webViewLink`, {
    method: 'POST', headers: { 'content-type': `multipart/related; boundary=${batas}` }, body: badan,
  });
  return { id: j.id, link: j.webViewLink || `https://drive.google.com/file/d/${j.id}/view`, folder: `${bulan} / ${folderJenis}` };
}
