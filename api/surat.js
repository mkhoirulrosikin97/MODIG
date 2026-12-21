import { sql, COLS, handler, hariIni } from '../lib/db.js';
import { JENIS, grupOf, buatNomor, counterSetelahHapus } from '../lib/nomor.js';
import { bersihLampiran, MAKS_LAMPIRAN } from '../lib/nama.js';
import { sinkronBaris, hapusBaris } from '../lib/sheets.js';

const STATUS = ['Menunggu TTD', 'Ditandatangani', 'Terkirim', 'Selesai', 'Ditolak', 'Batal'];
const BOOL = ['pengawas', 'administrator', 'pimti_pratama'];
const TEKS = ['perihal', 'asal', 'penandatangan', 'tujuan', 'pimti_madya', 'pengirim', 'penerima', 'link', 'ket', 'arsip', 'status'];
const TGL = ['tgl_masuk', 'tgl_kirim', 'tgl_terima'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const bersih = (v) => (typeof v === 'string' ? v.trim() || null : null);
const gagal = (res, msg) => res.status(400).json({ error: msg });

// Lepas nomor lama ke counter: bila itu nomor terakhir pada kodenya, counter turun agar dipakai lagi. r = { nomor, kode, jenis, nomor_luar, tahun }
async function lepasNomor(r) {
  const grup = grupOf(r.jenis);
  if (r.nomor_luar || !r.nomor || !grup || !r.tahun) return false;
  const [c] = await sql.query('select last from counter where grup = $1 and kode = $2 and tahun = $3', [grup, r.kode, r.tahun]);
  if (!c) return false;
  const daftarJenis = JENIS.filter((j) => grupOf(j) === grup).map((j) => `'${j}'`).join(',');
  const sisa = await sql.query(
    `select nomor from surat where kode = $1 and jenis in (${daftarJenis}) and extract(year from tgl_surat) = $2 and nomor is not null and not nomor_luar`, [r.kode, r.tahun]);
  const baru = counterSetelahHapus(r.nomor, c.last, sisa.map((x) => x.nomor));
  if (baru === null) return false;
  const u = await sql.query('update counter set last = $4 where grup = $1 and kode = $2 and tahun = $3 and last = $5 returning last', [grup, r.kode, r.tahun, baru, c.last]);
  return u.length > 0;
}

export default handler(async (req, res) => {
  const b = req.body || {};

  if (req.method === 'GET' && req.query.preview) {
    // Perkiraan nomor berikutnya tanpa menaikkan counter; nomor pasti baru terbit saat disimpan.
    const { jenis, tgl_surat } = req.query, kode = (req.query.kode || '').toUpperCase();
    if (!JENIS.includes(jenis) || !DATE.test(tgl_surat || '')) return res.json({ nomor: null });
    const [[ada], [c]] = await Promise.all([
      sql.query('select 1 from klasifikasi where kode = $1', [kode]),
      sql.query('select last from counter where grup = $1 and kode = $2 and tahun = $3', [grupOf(jenis), kode, +tgl_surat.slice(0, 4)]),
    ]);
    return res.json({ nomor: ada ? buatNomor(jenis, kode, (c?.last ?? 0) + 1, tgl_surat) : null });
  }

  if (req.method === 'GET') {
    const { q, unit, status, jenis, link } = req.query;
    const page = Math.max(1, +req.query.page || 1);
    const p = [], w = ['true'];
    const tambah = (cond, v) => { p.push(v); w.push(cond.replaceAll('?', '$' + p.length)); };
    if (q) tambah('(nomor ilike ? or perihal ilike ? or tujuan ilike ? or exists (select 1 from surat a where a.induk_id = surat.id and (a.nomor ilike ? or a.perihal ilike ? or a.tujuan ilike ?)))', `%${q}%`);   // cocok juga bila yang cocok surat turunannya
    if (unit) tambah('unit = ?', unit);
    // default: hanya surat bernomor; jenis '-' = baris tanpa nomor (surat turunan Sekjen dsb.)
    // Surat turunan (induk_id terisi) tidak berdiri sendiri: ia tampil di bawah induknya, jadi daftar utama hanya memuat surat tanpa induk.
    w.push('induk_id is null');
    if (jenis === '-') w.push('nomor is null'); else { w.push('nomor is not null'); if (jenis) tambah('jenis = ?', jenis); }
    if (status === '-') w.push('status is null');
    else if (status === '!arsip') w.push("coalesce(status,'') not in ('Selesai','Batal','Ditolak') and link is null"); // belum diarsip (belum ada dokumen)
    else if (status) tambah('status = ?', status);
    if (link === '-') w.push('link is null'); else if (link === '+') w.push('link is not null'); // belum / sudah ada file
    const where = w.join(' and ');
    const [rows, [{ total }]] = await Promise.all([
      sql.query(`select ${COLS} from surat where ${where} order by coalesce(tgl_masuk, tgl_surat) desc nulls last, id desc limit 50 offset ${(page - 1) * 50}`, p),
      sql.query(`select count(*)::int total from surat where ${where}`, p),
    ]);
    // Surat turunan ikut dibawa, selalu tepat di bawah induknya (urutan pembuatan), apa pun tanggal dan statusnya.
    const anak = rows.length ? await sql.query(`select ${COLS} from surat where induk_id = any($1::int[]) order by id`, [rows.map((r) => r.id)]) : [];
    for (const r of rows) r.turunan = anak.filter((a) => a.induk_id === r.id);
    return res.json({ rows, total });
  }

  // Surat turunan: surat lanjutan dari nota dinas kita yang ditandatangani pihak lain (Sekjen/Menteri). Belum bernomor; nomornya diisi kemudian lewat PATCH.
  // Jenis, kode, unit, dan tanggal surat mengikuti induk, jadi file-nya otomatis masuk folder bulan/jenis yang sama dengan induknya.
  if (req.method === 'POST' && b.induk_id) {
    if (!bersih(b.perihal)) return gagal(res, 'Perihal wajib diisi');
    const [ induk ] = await sql.query("select id, unit, jenis, kode, to_char(tgl_surat,'YYYY-MM-DD') tgl_surat from surat where id = $1 and induk_id is null", [+b.induk_id]);
    if (!induk) return gagal(res, 'Surat induk tidak ditemukan (surat turunan tidak bisa menjadi induk)');
    const [row] = await sql.query(
      `insert into surat(unit,tgl_masuk,tgl_surat,jenis,kode,nomor,perihal,asal,penandatangan,tujuan,pengirim,status,nomor_luar,induk_id)
       values ($1,$2,$3,$4,$5,null,$6,$7,$8,$9,$10,'Menunggu TTD',true,$11) returning ${COLS}`,
      [induk.unit, hariIni(), induk.tgl_surat, induk.jenis, induk.kode, bersih(b.perihal), bersih(b.asal), bersih(b.penandatangan), bersih(b.tujuan), bersih(b.pengirim), induk.id]);
    await sinkronBaris(row.id);   // ke Google Sheets bila tersambung
    return res.status(201).json(row);
  }

  if (req.method === 'POST') {
    const kode = (bersih(b.kode) || '').toUpperCase(), manual = bersih(b.nomor_manual);
    if (!JENIS.includes(b.jenis)) return gagal(res, 'Jenis naskah tidak valid');
    if (!DATE.test(b.tgl_surat || '')) return gagal(res, 'Tanggal surat tidak valid');
    if (!bersih(b.perihal)) return gagal(res, 'Perihal wajib diisi');
    const tgl = {};
    for (const k of TGL) {
      const v = bersih(b[k]);
      if (v && !DATE.test(v)) return gagal(res, `${k} tidak valid`);
      tgl[k] = v;
    }
    const ada = await sql.query(`select 1 from klasifikasi where kode = $1 and kode ~ '^[A-Z]+\\.\\d+\\.\\d+$'`, [kode]);
    if (!ada.length) return gagal(res, 'Kode klasifikasi tidak ditemukan');

    let nomor, luar = false;
    if (manual) {
      // Nomor dari pihak lain (Sekjen/Menteri): tidak menyentuh counter kita, jadi tidak bisa bentrok dengan nomor otomatis.
      if (/^\s*SEK\.3-/i.test(manual)) return gagal(res, 'Nomor berawalan SEK.3- dibuat otomatis oleh aplikasi. Kosongkan nomor manual untuk mengambil nomor.');
      if (manual.length > 120) return gagal(res, 'Nomor terlalu panjang');
      const dobel = await sql.query('select 1 from surat where lower(nomor) = lower($1)', [manual]);
      if (dobel.length) return gagal(res, 'Nomor itu sudah ada di arsip');
      nomor = manual; luar = true;
    } else {
      // Nomor Surat Dinas/Perintah tidak memuat tahun; urutan di-reset per tahun, jadi tanggal harus di tahun berjalan.
      if (b.tgl_surat.slice(0, 4) !== hariIni().slice(0, 4)) return gagal(res, 'Tanggal surat harus di tahun berjalan');
      const [{ last }] = await sql.query(
        `insert into counter(grup,kode,tahun,last) values ($1,$2,$3,1)
         on conflict (grup,kode,tahun) do update set last = counter.last + 1 returning last`,
        [grupOf(b.jenis), kode, +b.tgl_surat.slice(0, 4)]);
      nomor = buatNomor(b.jenis, kode, last, b.tgl_surat);
    }
    // Nomor diambil dulu, surat belum tentu sudah ditandatangani: status awal "Menunggu TTD". Nomor luar sudah ditandatangani.
    const [row] = await sql.query(
      `insert into surat(unit,tgl_masuk,tgl_surat,jenis,kode,nomor,perihal,asal,penandatangan,tujuan,pengirim,tgl_kirim,penerima,tgl_terima,status,nomor_luar,pimti_madya)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning ${COLS}`,
      [kode.split('.')[0], tgl.tgl_masuk || hariIni(), b.tgl_surat, b.jenis, kode, nomor, bersih(b.perihal), bersih(b.asal), bersih(b.penandatangan),
       bersih(b.tujuan), bersih(b.pengirim), tgl.tgl_kirim, bersih(b.penerima), tgl.tgl_terima, luar ? 'Ditandatangani' : 'Menunggu TTD', luar, bersih(b.pimti_madya)]);
    await sinkronBaris(row.id);
    return res.status(201).json(row);
  }

  if (req.method === 'PATCH') {
    const sets = [], p = [];
    const set = (k, v) => { p.push(v); sets.push(`${k} = $${p.length}`); };
    for (const k of TEKS) if (k in b) set(k, bersih(b[k]));
    for (const k of TGL) if (k in b) { const v = bersih(b[k]); if (v && !DATE.test(v)) return gagal(res, `${k} tidak valid`); set(k, v); }
    for (const k of BOOL) if (k in b) set(k, b[k] === true);
    if ('lampiran' in b) {
      const l = bersihLampiran(b.lampiran);
      if (!l) return gagal(res, `Daftar lampiran tidak valid (maksimal ${MAKS_LAMPIRAN})`);
      p.push(JSON.stringify(l)); sets.push(`lampiran = $${p.length}::jsonb`);
    }
    if ('perihal' in b && !bersih(b.perihal)) return gagal(res, 'Perihal wajib diisi');
    if (b.status && !STATUS.includes(b.status)) return gagal(res, 'Status tidak valid');
        const [cur] = await sql.query(`select nomor, kode, jenis, nomor_luar, induk_id, extract(year from tgl_surat)::int tahun, to_char(tgl_surat,'YYYY-MM-DD') tgl_surat from surat where id = $1`, [+req.query.id]);
    if (!cur) return res.status(404).json({ error: 'Surat tidak ditemukan' });
    const manual = cur.induk_id || cur.nomor_luar;   // nomor dari pihak lain: diketik sendiri
    if ('nomor' in b && manual) {
      const nomor = bersih(b.nomor);
      if (nomor) {
        if (/^\s*SEK\.3-/i.test(nomor)) return gagal(res, 'Nomor berawalan SEK.3- dibuat otomatis oleh aplikasi untuk surat kita sendiri');
        if (nomor.length > 120) return gagal(res, 'Nomor terlalu panjang');
        const dobel = await sql.query('select 1 from surat where lower(nomor) = lower($1) and id <> $2', [nomor, +req.query.id]);
        if (dobel.length) return gagal(res, 'Nomor itu sudah ada di arsip');
      }
      set('nomor', nomor);
    }
    let lama = null;
    if ('jenis' in b || 'kode' in b || 'tgl_surat' in b) {
      const jenis = b.jenis || cur.jenis, kode = (bersih(b.kode) || cur.kode || '').toUpperCase(), tgl = bersih(b.tgl_surat) || cur.tgl_surat;
      if (!JENIS.includes(jenis)) return gagal(res, 'Jenis naskah tidak valid');
      if (!DATE.test(tgl || '')) return gagal(res, 'Tanggal surat tidak valid');
      const ada = await sql.query(`select 1 from klasifikasi where kode = $1 and kode ~ '^[A-Z]+\\.\\d+\\.\\d+$'`, [kode]);
      if (!ada.length) return gagal(res, 'Kode klasifikasi tidak ditemukan');
      const tahun = +tgl.slice(0, 4);
      // Jenis, kode, atau tahun berubah = nomor otomatis diganti: ambil nomor baru dulu, nomor lama dilepas setelah update berhasil.
      if (!manual && cur.nomor && (jenis !== cur.jenis || kode !== cur.kode || tahun !== cur.tahun)) {
        if (String(tahun) !== hariIni().slice(0, 4)) return gagal(res, 'Tanggal surat harus di tahun berjalan');
        const [{ last }] = await sql.query(
          `insert into counter(grup,kode,tahun,last) values ($1,$2,$3,1)
           on conflict (grup,kode,tahun) do update set last = counter.last + 1 returning last`, [grupOf(jenis), kode, tahun]);
        set('nomor', buatNomor(jenis, kode, last, tgl));
        lama = cur;
      }
      set('jenis', jenis); set('kode', kode); set('unit', kode.split('.')[0]); set('tgl_surat', tgl);
    }
    if (!sets.length) return gagal(res, 'Tidak ada yang diubah');
    p.push(+req.query.id);
    const [row] = await sql.query(`update surat set ${sets.join(', ')} where id = $${p.length} returning ${COLS}`, p);   // nomor unik (lower) dijaga pemeriksaan di atas
    if (row) { if (lama) await lepasNomor(lama); await sinkronBaris(row.id, (cur.kode || '').split('.')[0]); }
    return row ? res.json(row) : res.status(404).json({ error: 'Surat tidak ditemukan' });
  }

  if (req.method === 'DELETE') {
    const [r] = await sql.query(`select nomor, kode, jenis, nomor_luar, extract(year from tgl_surat)::int tahun from surat where id = $1`, [+req.query.id]);
    if (!r) return res.status(404).json({ error: 'Surat tidak ditemukan' });
    await sql.query('delete from surat where id = $1', [+req.query.id]);
    // Bila yang dihapus adalah nomor terakhir pada kode itu, counter diturunkan agar nomornya dipakai lagi oleh surat berikutnya.
    // Nomor luar dan nomor di tengah deret tidak menyentuh counter. Kunci counter = (kelompok, kode, tahun tanggal surat).
    const dipakaiLagi = await lepasNomor(r);
    await hapusBaris(+req.query.id, (r.kode || '').split('.')[0]);
    return res.json({ ok: true, nomor_dipakai_lagi: dipakaiLagi });
  }

  res.status(405).json({ error: 'Method tidak didukung' });
}, { baca: ['arsip', 'dashboard', 'rapikan', 'srikandi'], tulis: ['arsip'] });
