import { sql, handler, hariIni } from '../lib/db.js';
import { TUJUAN, GRUP_TUJUAN } from '../lib/tujuan.js';

// ?unit=KU membatasi ke satu unit (awalan kode); kosong = semua.
// Tanggal acuan = tanggal masuk (cadangan: tanggal surat), sama seperti dashboard MODIG lama.
export default handler(async (req, res) => {
  const tahun = +req.query.tahun || +hariIni().slice(0, 4);
  const unit = req.query.unit || '';
  const D = 'coalesce(tgl_masuk, tgl_surat)';
  const W = `nomor is not null and ${D} between $1::date and $2::date and ($3 = '' or unit = $3)`;
  const q = (text, extra = []) => sql.query(text, [`${tahun}-01-01`, `${tahun}-12-31`, unit, ...extra]);
  // Daftar pantauan memakai semua tahun, supaya surat yang tertinggal tidak hilang saat pergantian tahun. Terbaru di atas.
  const pantau = (kondisi) => sql.query(
    `select id, nomor, perihal, status, to_char(${D},'YYYY-MM-DD') tgl, ($2::date - ${D})::int umur, count(*) over ()::int total
     from surat where nomor is not null and ($1 = '' or unit = $1) and ${kondisi} order by ${D} desc nulls last, id desc limit 10`, [unit, hariIni()]);
  const [klasifikasi, [ringkas], bulan, belumLink, belumArsip, [menunggu], belumTtd] = await Promise.all([
    sql.query('select kode, uraian from klasifikasi order by kode'),
    q(`select count(*)::int total,
         count(*) filter (where status = 'Selesai')::int selesai,
         round(avg(tgl_kirim - tgl_masuk) filter (where tgl_kirim >= tgl_masuk), 1)::float rata_hari,
         count(*) filter (where coalesce(status,'') not in ('Batal','Ditolak') and not (pengawas and administrator and pimti_pratama))::int belum_cek
       from surat where ${W}`),
    q(`select extract(month from ${D})::int bulan, jenis, count(*)::int n, count(*) filter (where status = 'Selesai')::int selesai
       from surat where ${W} group by 1, 2 order by 1`),
    pantau(`link is null and coalesce(status,'') not in ('Batal','Ditolak')`),
    pantau(`coalesce(status,'') not in ('Selesai','Batal','Ditolak') and link is null`),
    sql.query(`select count(*)::int n from surat where nomor is not null and ($1 = '' or unit = $1) and status = 'Menunggu TTD'`, [unit]),
    pantau(`status = 'Menunggu TTD'`),
  ]);
  res.json({
    tahun, klasifikasi, ringkas: { ...ringkas, menunggu: menunggu.n }, bulan,
    belum_link: { total: belumLink[0]?.total ?? 0, rows: belumLink }, belum_arsip: { total: belumArsip[0]?.total ?? 0, rows: belumArsip },
    belum_ttd: { total: belumTtd[0]?.total ?? 0, rows: belumTtd },
    tujuan: TUJUAN, grup_tujuan: GRUP_TUJUAN, // daftar & grup tujuan (lib/tujuan.js)
  });
});
