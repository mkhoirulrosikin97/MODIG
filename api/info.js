import { sql, handler, hariIni } from '../lib/db.js';

// ?unit=KU membatasi ke satu unit (awalan kode); kosong = semua.
export default handler(async (req, res) => {
  const tahun = +req.query.tahun || +hariIni().slice(0, 4);
  const unit = req.query.unit || '';
  const W = `nomor is not null and tgl_surat between $1::date and $2::date and ($3 = '' or unit = $3)`;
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
    q(`select extract(month from tgl_surat)::int bulan, jenis, count(*)::int n, count(*) filter (where status = 'Selesai')::int selesai
       from surat where ${W} group by 1, 2 order by 1`),
    q(`select id, nomor, perihal, to_char(tgl_surat,'YYYY-MM-DD') tgl_surat, status, ($4::date - tgl_surat)::int umur
       from surat where ${W} and coalesce(status,'') not in ('Selesai','Batal','Ditolak')
       order by tgl_surat, id limit 10`, [hariIni()]),
  ]);
  res.json({ tahun, klasifikasi, ringkas, bulan, tertunda });
});
