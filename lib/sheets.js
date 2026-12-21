// Sinkron arsip surat keluar ke Google Spreadsheet (satu arah: aplikasi -> Sheets).
// Aplikasi tetap sumber data utama. Yang ditulis hanya tab TAB; tab lain di spreadsheet itu tidak disentuh.
// Memakai kredensial Google yang sama dengan upload Drive (GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN), tetapi token harus punya izin Spreadsheet.
import { sql, COLS } from './db.js';
import { token } from './drive.js';
import { tabelMasuk, KOLOM_MASUK, rapiMasuk } from './masuk.js';

export const TAB = 'Arsip Aplikasi';
// Urutan kolom sama dengan sheet di Excel lama. Kolom A berisi ID baris di aplikasi (dipakai untuk mencari baris yang diubah/dihapus).
export const HEAD = ['NO', 'TANGGAL MASUK', 'TANGGAL SURAT', 'JENIS NASKAH', 'KODE KLASIFIKASI', 'NOMOR SURAT', 'PERIHAL', 'ASAL SURAT', 'PENANDATANGAN', 'TUJUAN SURAT',
  'Pengawas', 'Administrator', 'Pimti Pratama', 'Pengirim Pimti Madya', 'PENGIRIM', 'TANGGAL KIRIM', 'PENERIMA', 'TANGGAL TERIMA', 'LINK SURAT', 'KET', 'ARSIP', 'Status', 'LAMPIRAN', 'SURAT INDUK'];
const API = 'https://sheets.googleapis.com/v4/spreadsheets';

export const googleSiap = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN);

// Link spreadsheet (https://docs.google.com/spreadsheets/d/XXXX/edit...) atau ID-nya saja.
export const idSheet = (s) => {
  const t = String(s || '').trim();
  const m = /\/spreadsheets\/d\/([\w-]+)/.exec(t);
  if (m) return m[1];
  return /^[\w-]{25,}$/.test(t) ? t : '';
};
export const urlSheet = (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

// Tanggal YYYY-MM-DD -> nomor seri tanggal Sheets (hari sejak 30 Des 1899), supaya sel benar-benar bertipe tanggal.
export const serial = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000 + 25569 : '');
const teks = (v) => (v === null || v === undefined ? '' : v);
export const barisSheet = (r) => [r.id, serial(r.tgl_masuk), serial(r.tgl_surat), teks(r.jenis), teks(r.kode), teks(r.nomor), teks(r.perihal), teks(r.asal), teks(r.penandatangan), teks(r.tujuan),
  r.pengawas === true, r.administrator === true, r.pimti_pratama === true, teks(r.pimti_madya), teks(r.pengirim), serial(r.tgl_kirim), teks(r.penerima), serial(r.tgl_terima),
  teks(r.link), teks(r.ket), teks(r.arsip), teks(r.status), (r.lampiran || []).map((l) => l.link).join('\n'), teks(r.induk_nomor)];

// Surat masuk: kolom sama dengan register Google Sheets Anda (* | KODE | TANGGAL DITERIMA | ... | TINJUT); kolom terakhir tambahan = link scan lembar disposisi.
export const TAB_MASUK = 'Surat Masuk Aplikasi';
export const HEAD_MASUK = ['*', 'KODE', 'TANGGAL DITERIMA', 'NOMOR SURAT', 'TANGGAL SURAT', 'PERIHAL', 'ASAL SURAT', 'DISPOSISI', 'KET DISPO', 'TANGGAL DISPO', 'LINK G DRIVE', 'TINJUT', 'LINK LEMBAR DISPO'];
export const barisMasuk = (r) => [r.no_indeks, r.indeks, serial(r.tgl_diterima), teks(r.nomor_surat), serial(r.tgl_surat), teks(r.perihal), teks(r.asal), (r.disposisi || []).join(', '),
  teks(r.ket_dispo), serial(r.tgl_dispo), teks(r.link), teks(r.tinjut), teks(r.link_dispo)];

// Satu "spec" = satu tab: nama, judul kolom, kolom kunci (untuk mencari baris), kolom bertipe tanggal, dan pembuat baris.
export const ARSIP = { tab: TAB, head: HEAD, huruf: 'A', tanggal: [1, 2, 15, 17], baris: barisSheet };
export const arsipSpec = (unit) => ({ ...ARSIP, tab: unit || TAB });   // tab = kode klasifikasi tingkat 1 (KU, BM, AR, ...)
export const MASUK = { tab: TAB_MASUK, head: HEAD_MASUK, huruf: 'B', tanggal: [2, 4, 9], baris: barisMasuk };

async function g(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (await token(fetch)) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = j.error?.message || String(r.status);
    if (/scope/i.test(m)) throw new Error('Token Google belum punya izin Google Sheets: buat ulang GOOGLE_REFRESH_TOKEN dengan scripts/drive_token.mjs (lihat README bagian Google Sheets)');
    if (r.status === 404 || /not found/i.test(m)) throw new Error('Spreadsheet tidak ditemukan, atau akun Google yang tersambung tidak punya akses edit');
    if (r.status === 403) throw new Error('Akun Google yang tersambung tidak boleh mengedit spreadsheet ini (' + m + ')');
    throw new Error('Google Sheets: ' + m);
  }
  return j;
}
const tulis = (id, perintah) => g(`${API}/${id}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: perintah }) });

// Pastikan tab TAB ada (dibuat bila belum). Mengembalikan judul spreadsheet dan sheetId tab itu.
export async function siapkanTab(id, spec = ARSIP) {
  const info = await g(`${API}/${id}?fields=properties.title,sheets.properties(sheetId,title)`);
  let tab = info.sheets?.find((s) => s.properties.title === spec.tab);
    if (!tab) {
    const j = await tulis(id, [{ addSheet: { properties: { title: spec.tab, gridProperties: { frozenRowCount: 1 } } } }]);
    tab = { properties: j.replies[0].addSheet.properties };
    await g(`${API}/${id}/values/${encodeURIComponent(`'${spec.tab}'!A1`)}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: [spec.head] }) });
  }
  return { judul: info.properties.title, sheetId: tab.properties.sheetId };
}

const formatTanggal = (sheetId, spec) => spec.tanggal.map((c) => ({ repeatCell: {
  range: { sheetId, startRowIndex: 1, startColumnIndex: c, endColumnIndex: c + 1 },
  cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } } }, fields: 'userEnteredFormat.numberFormat' } }));

// Tulis ulang seluruh tab dari data aplikasi.
export async function sinkronSemua(id, rows, spec = ARSIP) {
  const { sheetId } = await siapkanTab(id, spec);
  const nilai = [spec.head, ...rows.map(spec.baris)];
  await tulis(id, [
    { updateSheetProperties: { properties: { sheetId, gridProperties: { rowCount: Math.max(nilai.length + 100, 1000), columnCount: spec.head.length, frozenRowCount: 1 } }, fields: 'gridProperties(rowCount,columnCount,frozenRowCount)' } },
    { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
    ...formatTanggal(sheetId, spec),
  ]);
  const rng = encodeURIComponent(`'${spec.tab}'`);
  await g(`${API}/${id}/values/${rng}:clear`, { method: 'POST', body: '{}' });
  await g(`${API}/${id}/values/${rng}!A1?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: nilai }) });
  return rows.length;
}

// Nomor baris (1 = judul kolom) yang kolom kuncinya (ID untuk arsip, KODE untuk surat masuk) sama dengan `kunci`, atau 0 bila belum ada.
async function cariBaris(id, kunci, spec) {
  const j = await g(`${API}/${id}/values/${encodeURIComponent(`'${spec.tab}'!${spec.huruf}:${spec.huruf}`)}`);
  const i = (j.values || []).findIndex((v, n) => n > 0 && String(v[0]) === String(kunci));
  return i < 0 ? 0 : i + 1;
}

export async function sinkronSatu(id, r, spec = ARSIP) {
  const { sheetId } = await siapkanTab(id, spec);
  const n = await cariBaris(id, spec.baris(r)[spec.huruf.charCodeAt(0) - 65], spec);
  const nilai = JSON.stringify({ values: [spec.baris(r)] });
  if (n) await g(`${API}/${id}/values/${encodeURIComponent(`'${spec.tab}'!A${n}`)}?valueInputOption=RAW`, { method: 'PUT', body: nilai });
  else {
    await g(`${API}/${id}/values/${encodeURIComponent(`'${spec.tab}'!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: nilai });
    await tulis(id, formatTanggal(sheetId, spec));
  }
}

export async function hapusSatu(id, kunci, spec = ARSIP) {
  const { sheetId } = await siapkanTab(id, spec);
  const n = await cariBaris(id, kunci, spec);
  if (n) await tulis(id, [{ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: n - 1, endIndex: n } } }]);
}

/* ---------- konfigurasi (tabel pengaturan) dan pemanggil dari api/surat.js ---------- */
let siap;
const tabel = () => (siap ||= sql.query('create table if not exists pengaturan (kunci text primary key, nilai jsonb not null)').catch((e) => { siap = null; throw e; }));
const baca = async (kunci) => { await tabel(); const [r] = await sql.query('select nilai from pengaturan where kunci = $1', [kunci]); return r?.nilai ?? null; };
const simpan = async (kunci, nilai) => { await tabel(); await sql.query('insert into pengaturan (kunci, nilai) values ($1, $2::jsonb) on conflict (kunci) do update set nilai = excluded.nilai', [kunci, JSON.stringify(nilai)]); };
export const bacaSheet = () => baca('google_sheet');
export const simpanSheet = (v) => simpan('google_sheet', v);
export const bacaStatus = () => baca('google_sheet_status');
export const catatStatus = (v) => simpan('google_sheet_status', { waktu: new Date().toISOString(), ...v });
export const bacaSheetMasuk = () => baca('google_sheet_masuk');
export const simpanSheetMasuk = (v) => simpan('google_sheet_masuk', v);
export const bacaStatusMasuk = () => baca('google_sheet_masuk_status');
export const catatStatusMasuk = (v) => simpan('google_sheet_masuk_status', { waktu: new Date().toISOString(), ...v });
export const putuskan = async (masuk = false) => { await tabel(); await sql.query('delete from pengaturan where kunci = any($1)', [masuk ? ['google_sheet_masuk', 'google_sheet_masuk_status'] : ['google_sheet', 'google_sheet_status']]); };

const SATU = `select ${COLS}, (select i.nomor from surat i where i.id = surat.induk_id) induk_nomor from surat`;
export const semuaBaris = () => sql.query(`${SATU} order by id`);
export const semuaMasuk = async () => { await tabelMasuk(); return (await sql.query(`select ${KOLOM_MASUK} from surat_masuk order by tahun, no_indeks`)).map(rapiMasuk); };
// Tulis ulang kedua tab (arsip surat keluar dan surat masuk). Mengembalikan jumlah baris masing-masing.
export const sinkronKeluarSemua = async (id) => {
  const rows = await semuaBaris(), per = new Map();
  await sinkronSemua(id, rows, ARSIP);   // tab keseluruhan
  for (const r of rows) if (r.unit) per.set(r.unit, [...(per.get(r.unit) || []), r]);
  for (const [unit, list] of per) await sinkronSemua(id, list, arsipSpec(unit));   // tab per klasifikasi
  return { jumlah: rows.length };
};
export const sinkronMasukSemua = async (id) => ({ masuk: await sinkronSemua(id, await semuaMasuk(), MASUK) });

// Dipanggil setelah surat dibuat/diubah/dihapus. Tidak pernah melempar galat: kegagalan Sheets tidak boleh menggagalkan penyimpanan surat;
// alasannya dicatat dan tampil di dialog Google Sheets, dan tombol "Sinkronkan sekarang" bisa memulihkannya.
async function aman(fn, masuk = false) {
  if (!googleSiap()) return;
  const [bacaK, catat] = masuk ? [bacaSheetMasuk, catatStatusMasuk] : [bacaSheet, catatStatus];
  try {
    const k = await bacaK();
    if (!k?.id) return;
    await fn(k.id);
    await catat({ ok: true });
  } catch (e) {
    console.error('Sinkron Google Sheets gagal:', e.message);
    await catat({ ok: false, error: e.message }).catch(() => {});
  }
}
export const sinkronBaris = (idSurat, unitLama) => aman(async (id) => {
  const [r] = await sql.query(`${SATU} where id = $1`, [idSurat]);
  if (!r) return;
  await sinkronSatu(id, r, ARSIP);
  if (r.unit) await sinkronSatu(id, r, arsipSpec(r.unit));
  if (unitLama && unitLama !== r.unit) await hapusSatu(id, idSurat, arsipSpec(unitLama));
});
export const hapusBaris = (idSurat, unit) => aman(async (id) => {
  await hapusSatu(id, idSurat, ARSIP);
  if (unit) await hapusSatu(id, idSurat, arsipSpec(unit));
});
export const sinkronMasuk = (idMasuk) => aman(async (id) => {
  await tabelMasuk();
  const [r] = await sql.query(`select ${KOLOM_MASUK} from surat_masuk where id = $1`, [idMasuk]);
  if (r) await sinkronSatu(id, rapiMasuk(r), MASUK);
}, true);
export const hapusMasuk = (kodeIndeks) => aman((id) => hapusSatu(id, kodeIndeks, MASUK), true);