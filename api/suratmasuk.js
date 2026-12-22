import { sql, handler, hariIni } from '../lib/db.js';
import { SIFAT, kodeIndeks, DISPO_JUDUL, DISPO_PILIHAN, DISPO_TUJUAN, MAKS_TUJUAN, bersihTujuan, bersihDispo } from '../lib/disposisi.js';
import { tabelMasuk as tabel, KOLOM_MASUK as KOLOM, rapiMasuk as rapi } from '../lib/masuk.js';
import { sinkronMasuk, hapusMasuk } from '../lib/sheets.js';

// Surat masuk + Lembar Disposisi. Tabel dan kolom dibuat otomatis (lib/masuk.js), jadi database yang sudah ada tidak perlu dimigrasi.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const bersih = (v) => (typeof v === 'string' ? v.trim() || null : null);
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
    const sifat = [...new Set((Array.isArray(b.sifat) ? b.sifat : []).map((x) => String(x).replace(/[,\n]/g, ' ').trim().slice(0, 30)).filter(Boolean))];   // pilihan baku atau ketikan sendiri (tanpa koma)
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
        await sinkronMasuk(r.id);
        return res.json(rapi(r));
      } catch (e) {
        if (e.code !== '23505') throw e;
        if (manual !== null) return gagal(res, `Nomor indeks ${manual} sudah dipakai di tahun ${tahun}`, 409);
      }
    }
    return gagal(res, 'Nomor indeks bentrok, coba lagi', 409);
  }

  // Setelah surat masuk dibuat: link file di Drive, scan lembar disposisi, siapa yang didisposisi (dicentang), keterangan, tanggal dispo, dan tindak lanjut.
  if (req.method === 'PATCH') {
    const sets = [], p = [];
    const set = (k, v) => { p.push(v); sets.push(`${k} = $${p.length}`); };
    for (const k of ['link', 'link_dispo']) if (k in b) {
      const v = bersih(b[k]);
      if (v && (!/^https?:\/\//i.test(v) || v.length > 500)) return gagal(res, 'Link tidak valid');
      set(k, v);
    }
    for (const k of ['ket_dispo', 'tinjut']) if (k in b) { const v = bersih(b[k]); if (v && v.length > 2000) return gagal(res, 'Teks terlalu panjang (maksimal 2000 huruf)'); set(k, v); }
    if ('tgl_dispo' in b) { const v = bersih(b.tgl_dispo); if (v && !DATE.test(v)) return gagal(res, 'Tanggal disposisi tidak valid'); set('tgl_dispo', v); }
    if ('tgl_selesai' in b) { const v = bersih(b.tgl_selesai); if (v && !DATE.test(v)) return gagal(res, 'Tanggal penyelesaian tidak valid'); set('tgl_selesai', v); }
    if ('paraf' in b) { const v = bersih(b.paraf); if (v && v.length > 60) return gagal(res, 'Paraf maksimal 60 huruf'); set('paraf', v); }
    if ('dispo_pilihan' in b) {
      if (!Array.isArray(b.dispo_pilihan) || b.dispo_pilihan.some((x) => !DISPO_PILIHAN.includes(x))) return gagal(res, 'Pilihan disposisi tidak valid');
      p.push(JSON.stringify([...new Set(b.dispo_pilihan)])); sets.push(`dispo_pilihan = $${p.length}::jsonb`);
    }
    if ('disposisi' in b) {
      const d = bersihDispo(b.disposisi);
      if (!d) return gagal(res, 'Daftar disposisi tidak valid (maksimal 20 nama, tiap nama maksimal 60 huruf)');
      p.push(JSON.stringify(d)); sets.push(`disposisi = $${p.length}::jsonb`);
    }
    if (!sets.length) return gagal(res, 'Tidak ada yang diubah');
    p.push(+req.query.id);
    const [r] = await sql.query(`update surat_masuk set ${sets.join(', ')} where id = $${p.length} returning ${KOLOM}`, p);
    if (!r) return gagal(res, 'Data tidak ditemukan', 404);
    await sinkronMasuk(r.id);   // ke Google Sheets bila tersambung
    return res.json(rapi(r));
  }

  if (req.method === 'DELETE') {
    const [r] = await sql.query('delete from surat_masuk where id = $1 returning no_indeks, tahun, to_char(tgl_diterima,\'YYYY-MM-DD\') tgl_diterima', [+req.query.id]);
    if (r) await hapusMasuk(kodeIndeks(r.no_indeks, r.tgl_diterima));
    return r ? res.json({ ok: true }) : gagal(res, 'Data tidak ditemukan', 404);
  }

  res.status(405).json({ error: 'Method tidak didukung' });
}, ['suratmasuk']);
