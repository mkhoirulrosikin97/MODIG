import { sql, handler, hariIni } from '../lib/db.js';

export default handler(async (req, res) => {
  const tahun = +req.query.tahun || +hariIni().slice(0, 4);
  const W = 'nomor is not null and tgl_surat between $1::date and $2::date';
  const q = (text, extra = []) => sql.query(text, [`${tahun}-01-01`, `${tahun}-12-31`, ...extra]);
  const [klasifikasi, [ringkas], bulan, unit, status, tertunda] = await Promise.all([
    sql.query('select kode, uraian from klasifikasi order by kode'),
    q(`select count(*)::int bernomor,
         count(*) filter (where coalesce(status,'') not in ('Selesai','Batal','Ditolak'))::int proses,
         count(*) filter (where coalesce(status,'') not in ('Batal','Ditolak') and not (pengawas and administrator and pimti_pratama))::int belum_cek,
         count(*) filter (where coalesce(status,'') <> 'Batal' and link is null)::int tanpa_link
       from surat where ${W}`),
    q(`select extract(month from tgl_surat)::int bulan, count(*)::int n from surat where ${W} group by 1 order by 1`),
    q(`select unit, count(*)::int n from surat where ${W} group by 1 order by n desc`),
    q(`select coalesce(status,'(belum ada status)') status, count(*)::int n from surat where ${W} group by 1 order by n desc`),
    q(`select id, nomor, perihal, to_char(tgl_surat,'YYYY-MM-DD') tgl_surat, status, ($3::date - tgl_surat)::int umur
       from surat where ${W} and coalesce(status,'') not in ('Selesai','Batal','Ditolak')
       order by tgl_surat, id limit 15`, [hariIni()]),
  ]);
  res.json({ tahun, klasifikasi, ringkas, bulan, unit, status, tertunda });
});
