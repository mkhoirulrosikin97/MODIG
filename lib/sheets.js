// Sinkron arsip surat keluar ke Google Spreadsheet (satu arah: aplikasi -> Sheets).
// Aplikasi tetap sumber data utama. Yang ditulis hanya tab TAB; tab lain di spreadsheet itu tidak disentuh.
// Memakai kredensial Google yang sama dengan upload Drive (GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN), tetapi token harus punya izin Spreadsheet.
import { sql, COLS } from './db.js';
import { token } from './drive.js';

export const TAB = 'Arsip Aplikasi';
// Urutan kolom sama dengan sheet di Excel lama. Kolom A berisi ID baris di aplikasi (dipakai untuk mencari baris yang diubah/dihapus).
export const HEAD = ['NO', 'TANGGAL MASUK', 'TANGGAL SURAT', 'JENIS NASKAH', 'KODE KLASIFIKASI', 'NOMOR SURAT', 'PERIHAL', 'ASAL SURAT', 'PENANDATANGAN', 'TUJUAN SURAT',
  'Pengawas', 'Administrator', 'Pimti Pratama', 'Pengirim Pimti Madya', 'PENGIRIM', 'TANGGAL KIRIM', 'PENERIMA', 'TANGGAL TERIMA', 'LINK SURAT', 'KET', 'ARSIP', 'Status', 'LAMPIRAN', 'SURAT INDUK'];
const KOLOM_TANGGAL = [1, 2, 15, 17];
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
  teks(r.link), teks(r.ket), teks(r.arsip), teks(r.status), (r.lampiran || []).map((l) => `${l.nama}: ${l.link}`).join('\n'), teks(r.induk_nomor)];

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
export async function siapkanTab(id) {
  const info = await g(`${API}/${id}?fields=properties.title,sheets.properties(sheetId,title)`);
  let tab = info.sheets?.find((s) => s.properties.title === TAB);
  if (!tab) {
    const j = await tulis(id, [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }]);
    tab = { properties: j.replies[0].addSheet.properties };
  }
  return { judul: info.properties.title, sheetId: tab.properties.sheetId };
}

const formatTanggal = (sheetId) => KOLOM_TANGGAL.map((c) => ({ repeatCell: {
  range: { sheetId, startRowIndex: 1, startColumnIndex: c, endColumnIndex: c + 1 },
  cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } } }, fields: 'userEnteredFormat.numberFormat' } }));

// Tulis ulang seluruh tab dari data aplikasi.
export async function sinkronSemua(id, rows) {
  const { sheetId } = await siapkanTab(id);
  const nilai = [HEAD, ...rows.map(barisSheet)];
  await tulis(id, [
    { updateSheetProperties: { properties: { sheetId, gridProperties: { rowCount: Math.max(nilai.length + 100, 1000), columnCount: HEAD.length, frozenRowCount: 1 } }, fields: 'gridProperties(rowCount,columnCount,frozenRowCount)' } },
    { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
    ...formatTanggal(sheetId),
  ]);
  const rng = encodeURIComponent(`'${TAB}'`);
  await g(`${API}/${id}/values/${rng}:clear`, { method: 'POST', body: '{}' });
  await g(`${API}/${id}/values/${rng}!A1?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: nilai }) });
  return rows.length;
}

// Nomor baris (1 = judul kolom) milik id di kolom A, atau 0 bila belum ada.
async function cariBaris(id, idSurat) {
  const j = await g(`${API}/${id}/values/${encodeURIComponent(`'${TAB}'!A:A`)}`);
  const i = (j.values || []).findIndex((v, n) => n > 0 && String(v[0]) === String(idSurat));
  return i < 0 ? 0 : i + 1;
}

export async function sinkronSatu(id, r) {
  const { sheetId } = await siapkanTab(id);
  const n = await cariBaris(id, r.id);
  const nilai = JSON.stringify({ values: [barisSheet(r)] });
  if (n) await g(`${API}/${id}/values/${encodeURIComponent(`'${TAB}'!A${n}`)}?valueInputOption=RAW`, { method: 'PUT', body: nilai });
  else {
    await g(`${API}/${id}/values/${encodeURIComponent(`'${TAB}'!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: nilai });
    await tulis(id, formatTanggal(sheetId));
  }
}

export async function hapusSatu(id, idSurat) {
  const { sheetId } = await siapkanTab(id);
  const n = await cariBaris(id, idSurat);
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
export const putuskan = async () => { await tabel(); await sql.query("delete from pengaturan where kunci in ('google_sheet', 'google_sheet_status')"); };

const SATU = `select ${COLS}, (select i.nomor from surat i where i.id = surat.induk_id) induk_nomor from surat`;
export const semuaBaris = () => sql.query(`${SATU} order by id`);

// Dipanggil setelah surat dibuat/diubah/dihapus. Tidak pernah melempar galat: kegagalan Sheets tidak boleh menggagalkan penyimpanan surat;
// alasannya dicatat dan tampil di dialog Google Sheets, dan tombol "Sinkronkan sekarang" bisa memulihkannya.
async function aman(fn) {
  if (!googleSiap()) return;
  try {
    const k = await bacaSheet();
    if (!k?.id) return;
    await fn(k.id);
    await catatStatus({ ok: true });
  } catch (e) {
    console.error('Sinkron Google Sheets gagal:', e.message);
    await catatStatus({ ok: false, error: e.message }).catch(() => {});
  }
}
export const sinkronBaris = (idSurat) => aman(async (id) => {
  const [r] = await sql.query(`${SATU} where id = $1`, [idSurat]);
  if (r) await sinkronSatu(id, r);
});
export const hapusBaris = (idSurat) => aman((id) => hapusSatu(id, idSurat));
