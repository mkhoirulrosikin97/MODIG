import ExcelJS from 'exceljs';
import { sql, COLS, handler, hariIni } from '../lib/db.js';
import { HEAD } from '../lib/sheets.js';

// Kolom sama dengan sheet di Excel lama (HEAD di lib/sheets.js), supaya hasil backup bisa dipakai lagi seperti file aslinya.
const tgl = (s) => (s ? new Date(s + 'T00:00:00Z') : null);

export default handler(async (req, res) => {
  const [rows, klasifikasi] = await Promise.all([
    sql.query(`select ${COLS} from surat order by id`),
    sql.query('select kode, uraian from klasifikasi order by kode'),
  ]);
  const nomorDari = new Map(rows.map((r) => [r.id, r.nomor]));
  const wb = new ExcelJS.Workbook();
  const sheet = (nama, list) => {
    const ws = wb.addWorksheet(nama);
    ws.addRow(HEAD).font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    list.forEach((r, i) => ws.addRow([i + 1, tgl(r.tgl_masuk), tgl(r.tgl_surat), r.jenis, r.kode, r.nomor, r.perihal, r.asal, r.penandatangan, r.tujuan,
      r.pengawas, r.administrator, r.pimti_pratama, r.pimti_madya, r.pengirim, tgl(r.tgl_kirim), r.penerima, tgl(r.tgl_terima), r.link, r.ket, r.arsip, r.status, (r.lampiran || []).map((l) => `${l.nama}: ${l.link}`).join('\n'), nomorDari.get(r.induk_id) || '']));
    for (const c of [2, 3, 16, 18]) ws.getColumn(c).numFmt = 'dd/mm/yyyy';
    ws.getColumn(6).width = 30; ws.getColumn(7).width = 60;
  };
  sheet('Semua', rows);
  const perUnit = Map.groupBy(rows, (r) => r.unit || 'Lainnya');
  for (const [unit, list] of perUnit) sheet(unit, list);
  const ws = wb.addWorksheet('Klasifikasi');
  ws.addRows([['KODE', 'URAIAN'], ...klasifikasi.map((k) => [k.kode, k.uraian])]);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="backup-surat-${hariIni()}.xlsx"`);
  res.end(Buffer.from(await wb.xlsx.writeBuffer()));
}, ['arsip']);
