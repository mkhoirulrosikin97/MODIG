create table if not exists surat (
  id serial primary key,
  unit text,                       -- awalan kode (KU, BM, PR, ...) = nama sheet di Excel lama
  tgl_masuk date, tgl_surat date,
  jenis text, kode text, nomor text,
  perihal text, asal text, penandatangan text, tujuan text,
  pengawas boolean not null default false,
  administrator boolean not null default false,
  pimti_pratama boolean not null default false,
  pimti_madya text,
  pengirim text, tgl_kirim date, penerima text, tgl_terima date,
  link text, ket text, arsip text, status text,
  nomor_luar boolean not null default false,   -- nomor dari pihak lain (Sekjen/Menteri), tidak lewat counter
  created_at timestamptz not null default now()
);
create index if not exists surat_tgl on surat (tgl_surat);
create index if not exists surat_unit on surat (unit);
-- counter = sumber nomor urut; satu statement atomik, jadi dua orang yang minta nomor bersamaan tidak akan bentrok
create table if not exists counter (
  grup text, kode text, tahun int, last int not null,
  primary key (grup, kode, tahun)
);
create table if not exists klasifikasi (kode text primary key, uraian text not null);
-- surat masuk + Lembar Disposisi (tabel ini juga dibuat otomatis oleh api/suratmasuk.js)
create table if not exists surat_masuk (
  id serial primary key, tahun int not null, no_indeks int not null,
  tgl_diterima date not null, sifat text not null default 'Biasa',
  nomor_surat text, tgl_surat date, asal text, perihal text,
  created_at timestamptz not null default now(), unique (tahun, no_indeks)
);

-- pengaturan kecil (mis. daftar "Diteruskan Kepada" di Lembar Disposisi); juga dibuat otomatis oleh api/suratmasuk.js
create table if not exists pengaturan (kunci text primary key, nilai jsonb not null);
