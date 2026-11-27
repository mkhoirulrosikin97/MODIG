// Pakai: DATABASE_URL="postgres://..." npm run seed   (butuh db/seed.json dari scripts/xlsx_to_seed.py)
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { grupOf, urutDariNomor } from '../lib/nomor.js';

const sql = neon(process.env.DATABASE_URL);
const { surat, klasifikasi } = JSON.parse(readFileSync('db/seed.json', 'utf8'));

for (const q of readFileSync('db/schema.sql', 'utf8').split(';').map((s) => s.trim()).filter(Boolean)) await sql.query(q);

const [{ n }] = await sql.query('select count(*)::int n from surat');
if (n) { console.error(`Tabel surat sudah berisi ${n} baris, seed dibatalkan.`); process.exit(1); }

// Excel lama menghitung urutan lintas tanggal; dua surat bertanggal 2025 ikut urutan 2026, jadi semua dihitung ke tahun terbanyak.
const tahunUtama = +Object.entries(surat.reduce((m, r) => ((m[(r.tgl_surat || '').slice(0, 4)] = (m[(r.tgl_surat || '').slice(0, 4)] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0][0];
const counter = {};
for (const r of surat) {
  const urut = r.nomor && grupOf(r.jenis) ? urutDariNomor(r.nomor) : null;
  if (!urut) continue;
  const k = [grupOf(r.jenis), r.kode, tahunUtama].join('|');
  counter[k] = Math.max(counter[k] || 0, urut);
}

const COLS = 'unit,tgl_masuk,tgl_surat,jenis,kode,nomor,perihal,asal,penandatangan,tujuan,pengawas,administrator,pimti_pratama,pimti_madya,pengirim,tgl_kirim,penerima,tgl_terima,link,ket,arsip,status';
for (let i = 0; i < surat.length; i += 500)
  await sql.query(`insert into surat(${COLS}) select ${COLS} from jsonb_populate_recordset(null::surat, $1::jsonb)`, [JSON.stringify(surat.slice(i, i + 500))]);

await sql.query('insert into klasifikasi(kode,uraian) select kode,uraian from jsonb_to_recordset($1::jsonb) as t(kode text,uraian text)', [JSON.stringify(klasifikasi)]);
await sql.query('insert into counter(grup,kode,tahun,last) select grup,kode,tahun,last from jsonb_to_recordset($1::jsonb) as t(grup text,kode text,tahun int,last int)',
  [JSON.stringify(Object.entries(counter).map(([k, last]) => { const [grup, kode, tahun] = k.split('|'); return { grup, kode, tahun: +tahun, last }; }))]);

console.log(`Selesai: ${surat.length} surat, ${klasifikasi.length} klasifikasi, ${Object.keys(counter).length} counter (tahun ${tahunUtama}).`);
