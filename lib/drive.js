// Pindahkan file ke Sampah Drive (bisa dipulihkan dari Sampah), bukan hapus permanen.
export const sampahkanFile = (id, f = fetch) => drive(f, `https://www.googleapis.com/drive/v3/files/${id}?${SEMUA}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
// Simpan file surat ke Google Drive lewat REST API (tanpa paket tambahan).
// Susunan folder (dibuat otomatis bila belum ada):  <folder induk> / 01 Januari ... 12 Desember / <folder jenis> / <file>
// Bulan diambil dari tanggal surat. Nota Dinas dan Surat Dinas berbagi satu folder.
export const BULAN_FOLDER = ['01 Januari', '02 Februari', '03 Maret', '04 April', '05 Mei', '06 Juni', '07 Juli', '08 Agustus', '09 September', '10 Oktober', '11 November', '12 Desember'];
export const FOLDER_JENIS = {
  'Nota Dinas': 'Nota Dinas & Surat Dinas',
  'Surat Dinas': 'Nota Dinas & Surat Dinas',
  'Surat Keputusan': 'Surat Keputusan',
  'Surat Perintah': 'Surat Perintah',
  'Surat Masuk': 'Surat Masuk',   // surat masuk dan scan lembar disposisinya; bulan mengikuti tanggal diterima
};
// Surat masuk (dan scan lembar disposisinya) disimpan di folder ini: <folder masuk> / <bulan tanggal diterima> / <file> (tanpa folder jenis).
// Boleh diganti lewat DRIVE_FOLDER_MASUK_ID di server (link folder atau ID-nya).
export const FOLDER_MASUK_BAWAAN = '1rYGdfXZLh8MpAX0p2P_FpvJ8XGBjvQrt';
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
// Dipotong maksimal 150 karakter, tetapi ekstensi (.pdf dll) selalu dipertahankan.
export const namaFileAman = (s) => {
  const bersih = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim();
  if (bersih.length <= 150) return bersih;
  const e = ekstensi(bersih), ujung = e ? '.' + e : '';
  return bersih.slice(0, 150 - ujung.length).trimEnd() + ujung;
};

export const bulanDari = (tgl) => {
  const m = /^\d{4}-(\d{2})-\d{2}$/.exec(tgl || '');
  return m && +m[1] >= 1 && +m[1] <= 12 ? BULAN_FOLDER[+m[1] - 1] : null;
};

const kutip = (s) => s.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
const API = 'https://www.googleapis.com/drive/v3';
const SEMUA = 'supportsAllDrives=true';

let tokenCache = { nilai: '', habis: 0 };
export async function token(f) {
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
const sedangDibuat = new Map();
const daftarFolder = async (f, induk, nama) => {
  const q = `name = '${kutip(nama)}' and '${induk}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const r = await drive(f, `${API}/files?${new URLSearchParams({ q, fields: 'files(id,createdTime)', pageSize: '10', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`);
  return (r.files || []).sort((x, y) => ((x.createdTime || '') + x.id).localeCompare((y.createdTime || '') + y.id));
};
async function buatFolder(f, induk, nama) {
  const ada = await daftarFolder(f, induk, nama);
  if (ada[0]) return ada[0].id;
  const baru = await drive(f, `${API}/files?${SEMUA}&fields=id`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: nama, mimeType: 'application/vnd.google-apps.folder', parents: [induk] }),
  });
  const tertua = (await daftarFolder(f, induk, nama))[0]?.id || baru.id;
  if (tertua !== baru.id) await sampahkanFile(baru.id, f).catch(() => {});
  return tertua;
}
export function pastikanFolder(f, induk, nama) {
  const kunci = induk + '/' + nama;
  if (!sedangDibuat.has(kunci)) sedangDibuat.set(kunci, buatFolder(f, induk, nama).finally(() => sedangDibuat.delete(kunci)));
  return sedangDibuat.get(kunci);
}

// Mulai sesi unggah "resumable". Server hanya membuat folder dan sesinya; isi file dikirim LANGSUNG dari browser ke Google
// (alamat sesi `url` sudah berisi izinnya), jadi tidak lewat Vercel dan tidak kena batas ukuran 4,5 MB.
// Header Origin wajib diisi di sini supaya Google mengizinkan browser dari alamat aplikasi mengirim file ke sesi itu.
// Balasan akhir dari Google (dibaca browser) berisi { id, webViewLink }.
export async function mulaiUnggahan({ nama, jenis, tglSurat, induk, origin, tanpaJenis = false }, f = fetch) {
  const bulan = bulanDari(tglSurat), folderJenis = tanpaJenis ? null : FOLDER_JENIS[jenis];
  if (!bulan) throw new Error('Tanggal surat tidak valid, tidak bisa menentukan folder bulan');
  if (!tanpaJenis && !folderJenis) throw new Error('Jenis naskah tidak dikenal: ' + jenis);
  const mime = MIME[ekstensi(nama)] || 'application/octet-stream'; // nama dan jenis file bebas
  const fBulan = await pastikanFolder(f, induk, bulan);
  const fJenis = folderJenis ? await pastikanFolder(f, fBulan, folderJenis) : fBulan;   // tanpaJenis: file langsung di folder bulan

  const r = await f(`https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&${SEMUA}&fields=id,webViewLink`, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + (await token(f)), 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': mime, origin },
    body: JSON.stringify({ name: nama, parents: [fJenis] }),
  });
  const url = r.headers?.get('location');
  if (!r.ok || !url) {
    const j = await r.json().catch(() => ({}));
    throw new Error('Google Drive: ' + (j.error?.message || r.status));
  }
  return { url, folder: folderJenis ? `${bulan} / ${folderJenis}` : bulan };
}
