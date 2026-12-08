import { sql, handler, hariIni } from '../lib/db.js';
import { bersihAgenda, bulanSah } from '../lib/agenda.js';

// Agenda pimpinan di kalender Dashboard. Tabel dibuat otomatis sekali per cold start, jadi database yang sudah ada tidak perlu dimigrasi.
let siap;
const tabel = () => (siap ||= sql.query(`create table if not exists agenda (
  id serial primary key, tanggal date not null, jam time not null,
  judul text not null, catatan text, dibuat_oleh text,
  created_at timestamptz not null default now())`).then(() => sql.query('create index if not exists agenda_tanggal on agenda (tanggal)')).catch((e) => { siap = null; throw e; }));

const KOLOM = `id, to_char(tanggal,'YYYY-MM-DD') tanggal, to_char(jam,'HH24:MI') jam, judul, catatan`;
const gagal = (res, msg, kode = 400) => res.status(kode).json({ error: msg });

export default handler(async (req, res) => {
  await tabel();

  if (req.method === 'GET') {
    const hari = hariIni(), bulan = bulanSah(req.query.bulan) ? req.query.bulan : hari.slice(0, 7);
    const rows = await sql.query(`select ${KOLOM} from agenda where to_char(tanggal,'YYYY-MM') = $1 order by tanggal, jam, id`, [bulan]);
    return res.json({ bulan, hari, rows });
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    const { data, galat } = bersihAgenda(req.body);
    if (galat) return gagal(res, galat);
    const v = [data.tanggal, data.jam, data.judul, data.catatan];
    if (req.method === 'POST') {
      const [r] = await sql.query(`insert into agenda (tanggal, jam, judul, catatan, dibuat_oleh) values ($1,$2,$3,$4,$5) returning ${KOLOM}`, [...v, req.pengguna.username]);
      return res.json(r);
    }
    const [r] = await sql.query(`update agenda set tanggal=$1, jam=$2, judul=$3, catatan=$4 where id=$5 returning ${KOLOM}`, [...v, +req.query.id]);
    return r ? res.json(r) : gagal(res, 'Agenda tidak ditemukan', 404);
  }

  if (req.method === 'DELETE') {
    const [r] = await sql.query('delete from agenda where id = $1 returning id', [+req.query.id]);
    return r ? res.json({ ok: true }) : gagal(res, 'Agenda tidak ditemukan', 404);
  }

  res.status(405).json({ error: 'Method tidak didukung' });
}, ['dashboard']);
