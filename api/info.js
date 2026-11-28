import { sql, handler, hariIni } from '../lib/db.js';

// ?unit=KU membatasi ke satu unit (awalan kode); kosong = semua.
// Tanggal acuan = tanggal masuk (cadangan: tanggal surat), sama seperti dashboard MODIG lama.
export default handler(async (req, res) => {
  const tahun = +req.query.tahun || +hariIni().slice(0, 4);
  const unit = req.query.unit || '';
  const D = 'coalesce(tgl_masuk, tgl_surat)';
  const W = `nomor is not null and ${D} between $1::date and $2::date and ($3 = '' or unit = $3)`;
  const q = (text, extra = []) => sql.query(text, [`${tahun}-01-01`, `${tahun}-12-31`, unit, ...extra]);
  const [klasifikasi, [ringkas], bulan, tertunda] = await Promise.all([
    sql.query('select kode, uraian from klasifikasi order by kode'),
    q(`select count(*)::int total,
         count(*) filter (where status = 'Selesai')::int selesai,
         round(avg(tgl_kirim - tgl_masuk) filter (where tgl_kirim >= tgl_masuk), 1)::float rata_hari,
         count(*) filter (where coalesce(status,'') not in ('Selesai','Batal','Ditolak'))::int proses,
         count(*) filter (where coalesce(status,'') not in ('Batal','Ditolak') and not (pengawas and administrator and pimti_pratama))::int belum_cek,
         count(*) filter (where coalesce(status,'') <> 'Batal' and link is null)::int tanpa_link
       from surat where ${W}`),
    q(`select extract(month from ${D})::int bulan, jenis, count(*)::int n, count(*) filter (where status = 'Selesai')::int selesai
       from surat where ${W} group by 1, 2 order by 1`),
    // Nomor sudah diambil tapi belum ditandatangani / softfile belum masuk. Semua tahun, supaya tidak hilang saat pergantian tahun.
    sql.query(`select id, nomor, perihal, to_char(${D},'YYYY-MM-DD') tgl_masuk, ($2::date - ${D})::int umur, count(*) over ()::int total
       from surat where nomor is not null and ($1 = '' or unit = $1) and status = 'Menunggu TTD'
       order by ${D}, id limit 10`, [unit, hariIni()]),
  ]);
  res.json({ tahun, klasifikasi, ringkas: { ...ringkas, menunggu: tertunda[0]?.total ?? 0 }, bulan, tertunda });
});
