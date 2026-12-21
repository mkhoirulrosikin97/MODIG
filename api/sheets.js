import { handler } from '../lib/db.js';
import { googleSiap, idSheet, urlSheet, siapkanTab, sinkronKeluarSemua, sinkronMasukSemua, bacaSheet, simpanSheet, bacaStatus, catatStatus,
  bacaSheetMasuk, simpanSheetMasuk, bacaStatusMasuk, catatStatusMasuk, putuskan, ARSIP, MASUK } from '../lib/sheets.js';

const gagal = (res, msg, kode = 400) => res.status(kode).json({ error: msg });

// Dua spreadsheet terpisah: surat keluar (default) dan surat masuk (?jenis=masuk). Melihat/menyinkronkan: pemakai menu terkait. Menyambung/memutus: admin.
export default handler(async (req, res) => {
  const b = req.body || {}, masuk = req.query.jenis === 'masuk';
  const C = masuk
    ? { baca: bacaSheetMasuk, simpan: simpanSheetMasuk, status: bacaStatusMasuk, catat: catatStatusMasuk, spec: MASUK, semua: sinkronMasukSemua }
    : { baca: bacaSheet, simpan: simpanSheet, status: bacaStatus, catat: catatStatus, spec: ARSIP, semua: sinkronKeluarSemua };
  const keadaan = async () => {
    const k = await C.baca();
    return { google_siap: googleSiap(), terhubung: !!k?.id, judul: k?.judul || null, tab: masuk ? C.spec.tab : 'KU, BM, AR, dst', url: k?.id ? urlSheet(k.id) : null, status: k?.id ? await C.status() : null };
  };

  if (req.method === 'GET') return res.json(await keadaan());

  if (req.method === 'PUT') {
    if (req.pengguna.peran !== 'admin') return gagal(res, 'Hanya admin yang boleh menyambungkan spreadsheet', 403);
    if (!googleSiap()) return gagal(res, 'Google belum disambungkan di server (isi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN; lihat README)');
    const id = idSheet(b.link);
    if (!id) return gagal(res, 'Link spreadsheet tidak valid. Tempel link dari bilah alamat Google Sheets (docs.google.com/spreadsheets/d/...)');
    try {
      const { judul } = await siapkanTab(id, C.spec);
      await C.simpan({ id, judul });
      await C.catat({ ok: true, ...(await C.semua(id)) });
    } catch (e) { return gagal(res, e.message); }
    return res.json(await keadaan());
  }

  if (req.method === 'POST') {
    const k = await C.baca();
    if (!k?.id) return gagal(res, 'Belum ada spreadsheet yang disambungkan');
    if (!googleSiap()) return gagal(res, 'Google belum disambungkan di server');
    try { await C.catat({ ok: true, ...(await C.semua(k.id)) }); }
    catch (e) { await C.catat({ ok: false, error: e.message }); return gagal(res, e.message); }
    return res.json(await keadaan());
  }

  if (req.method === 'DELETE') {
    if (req.pengguna.peran !== 'admin') return gagal(res, 'Hanya admin yang boleh memutus spreadsheet', 403);
    await putuskan(masuk);   // isi spreadsheet dibiarkan apa adanya
    return res.json(await keadaan());
  }

  res.status(405).json({ error: 'Method tidak didukung' });
}, { baca: ['arsip', 'suratmasuk'], tulis: ['arsip', 'suratmasuk'] });