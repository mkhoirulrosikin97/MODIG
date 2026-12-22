// Tabel surat masuk (+ kolom disposisi). Dibuat/ditambah otomatis sekali per cold start, jadi database yang sudah ada tidak perlu dimigrasi.
import { sql } from './db.js';
import { kodeIndeks } from './disposisi.js';

let siap;
export const tabelMasuk = () => (siap ||= (async () => {
  await sql.query('create table if not exists pengaturan (kunci text primary key, nilai jsonb not null)');
  await sql.query(`create table if not exists surat_masuk (
    id serial primary key, tahun int not null, no_indeks int not null,
    tgl_diterima date not null, sifat text not null default 'Biasa',
    nomor_surat text, tgl_surat date, asal text, perihal text,
    created_at timestamptz not null default now(), unique (tahun, no_indeks))`);
  // link = file surat di Google Drive; link_dispo = scan lembar disposisi; disposisi = nama-nama yang dicentang; ket_dispo/tgl_dispo/tinjut = isian setelah dispo
  await sql.query(`alter table surat_masuk add column if not exists link text, add column if not exists link_dispo text,
    add column if not exists disposisi jsonb not null default '[]'::jsonb, add column if not exists ket_dispo text,
    add column if not exists tgl_dispo date, add column if not exists tinjut text`);
    await sql.query(`alter table surat_masuk add column if not exists dispo_pilihan jsonb not null default '[]'::jsonb,
    add column if not exists tgl_selesai date, add column if not exists paraf text`);
})().catch((e) => { siap = null; throw e; }));

export const KOLOM_MASUK = `id, tahun, no_indeks, to_char(tgl_diterima,'YYYY-MM-DD') tgl_diterima, sifat, nomor_surat, to_char(tgl_surat,'YYYY-MM-DD') tgl_surat, asal, perihal,
  link, link_dispo, disposisi, ket_dispo, to_char(tgl_dispo,'YYYY-MM-DD') tgl_dispo, tinjut, dispo_pilihan, to_char(tgl_selesai,'YYYY-MM-DD') tgl_selesai, paraf`;
export const rapiMasuk = (r) => ({ ...r, sifat: r.sifat.split(',').filter(Boolean), indeks: kodeIndeks(r.no_indeks, r.tgl_diterima) });
