import { sql, handler, hariIni } from '../lib/db.js';
import { SIFAT, kodeIndeks, DISPO_JUDUL, DISPO_PILIHAN, DISPO_TUJUAN, MAKS_TUJUAN, bersihTujuan } from '../lib/disposisi.js';

// Surat masuk + Lembar Disposisi. Tabel dibuat otomatis sekali per cold start, jadi database yang sudah ada tidak perlu dimigrasi.
let siap;
const tabel = () => (siap ||= Promise.all([sql.query('create table if not exists pengaturan (kunci text primary key, nilai jsonb not null)'), sql.query(`create table if not exists surat_masuk (
  id serial primary key, tahun int not null, no_indeks int not null,
  tgl_diterima date not null, sifat text not null default 'Biasa',
  nomor_surat text, tgl_surat date, asal text, perihal text,
  created_at timestamptz not null default now(), unique (tahun, no_indeks))`)]));

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const bersih = (v) => (typeof v === 'string' ? v.trim() || null : null);
const KOLOM = `id, tahun, no_indeks, to_char(tgl_diterima,'YYYY-MM-DD') tgl_diterima, sifat, nomor_surat, to_char(tgl_surat,'YYYY-MM-DD') tgl_surat, asal, perihal`;
const rapi = (r) => ({ ...r, sifat: r.sifat.split(',').filter(Boolean), indeks: kodeIndeks(r.no_indeks, r.tgl_diterima) });
const gagal = (res, msg, kode = 400) => res.status(kode).json({ error: msg });

export default handler(async (req, res) => {
  await tabel();
  const b = req.body || {};

  if (req.method === 'GET') {
    const tahun = +req.query.tahun || +hariIni().slice(0, 4);
    const [rows, [maks], tahunAda] = await Promise.all([
      sql.query(`select ${KOLOM} from surat_masuk where tahun = $1 order by no_indeks desc limit 500`, [tahun]),
      sql.query('select coalesce(max(no_indeks), 0) m from surat_masuk where tahun = $1', [tahun]),
      sql.query('select distinct tahun from surat_masuk order by tahun desc'),
    ]);
    const [simpan] = await sql.query("select nilai from pengaturan where kunci = 'disposisi_tujuan'");
    return res.json({ tahun, rows: rows.map(rapi), saran: maks.m + 1, ada_nomor: maks.m > 0, tahun_ada: tahunAda.map((t) => t.tahun),
      judul: DISPO_JUDUL, pilihan: DISPO_PILIHAN, tujuan: bersihTujuan(simpan?.nilai) ?? DISPO_TUJUAN, tujuan_bawaan: DISPO_TUJUAN });
  }

  // Daftar "Diteruskan Kepada" di Lembar Disposisi: disimpan di database supaya berlaku untuk semua pemakai dan tidak hilang saat ganti pegawai.
  if (req.method === 'PUT') {
    const tujuan = bersihTujuan(b.tujuan);
    if (!tujuan) return gagal(res, `Daftar tujuan tidak valid (maksimal ${MAKS_TUJUAN} nama, tiap nama maksimal 60 huruf)`);
    await sql.query(`insert into pengaturan (kunci, nilai) values ('disposisi_tujuan', $1::jsonb) on conflict (kunci) do update set nilai = excluded.nilai`, [JSON.stringify(tujuan)]);
    return res.json({ tujuan });
  }

  if (req.method === 'POST') {
    const diterima = b.tgl_diterima || hariIni();
    if (!DATE.test(diterima)) return gagal(res, 'Tanggal diterima tidak valid');
    if (b.tgl_surat && !DATE.test(b.tgl_surat)) return gagal(res, 'Tanggal surat tidak valid');
    const sifat = SIFAT.filter((x) => (b.sifat || []).includes(x));
    if (!sifat.length) return gagal(res, 'Pilih sifat surat');
    const nomor = bersih(b.nomor_surat), perihal = bersih(b.perihal);
    if (!nomor && !perihal) return gagal(res, 'Isi nomor surat atau isi ringkas (perihal)');
    const tahun = +diterima.slice(0, 4);
    const manual = b.no_indeks === '' || b.no_indeks == null ? null : +b.no_indeks;
    if (manual !== null && !(Number.isInteger(manual) && manual >= 1 && manual <= 999999)) return gagal(res, 'Nomor indeks harus bilangan bulat');
    const param = [tahun, diterima, sifat.join(','), nomor, b.tgl_surat || null, bersih(b.asal), perihal];
    // Nomor otomatis = terbesar di tahun itu + 1, dalam satu statement; bila bentrok dengan orang lain, coba lagi sekali.
    for (let coba = 0; coba < 2; coba++) {
      try {
        const [r] = manual !== null
          ? await sql.query(`insert into surat_masuk (tahun, tgl_diterima, sifat, nomor_surat, tgl_surat, asal, perihal, no_indeks) values ($1,$2,$3,$4,$5,$6,$7,$8) returning ${KOLOM}`, [...param, manual])
          : await sql.query(`insert into surat_masuk (tahun, tgl_diterima, sifat, nomor_surat, tgl_surat, asal, perihal, no_indeks)
              select $1,$2,$3,$4,$5,$6,$7, coalesce(max(no_indeks), 0) + 1 from surat_masuk where tahun = $1 returning ${KOLOM}`, param);
        return res.json(rapi(r));
      } catch (e) {
        if (e.code !== '23505') throw e;
        if (manual !== null) return gagal(res, `Nomor indeks ${manual} sudah dipakai di tahun ${tahun}`, 409);
      }
    }
    return gagal(res, 'Nomor indeks bentrok, coba lagi', 409);
  }

  if (req.method === 'DELETE') {
    const [r] = await sql.query('delete from surat_masuk where id = $1 returning id', [+req.query.id]);
    return r ? res.json({ ok: true }) : gagal(res, 'Data tidak ditemukan', 404);
  }

  res.status(405).json({ error: 'Method tidak didukung' });
}, ['suratmasuk']);
