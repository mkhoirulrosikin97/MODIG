import { handler } from '../lib/db.js';
import { googleSiap, idSheet, urlSheet, siapkanTab, sinkronKeduanya, bacaSheet, simpanSheet, bacaStatus, catatStatus, putuskan, TAB, TAB_MASUK } from '../lib/sheets.js';

const gagal = (res, msg, kode = 400) => res.status(kode).json({ error: msg });

// Hubungan arsip dengan Google Spreadsheet. Melihat status/menyinkronkan: pemakai menu Arsip atau Surat Masuk. Menyambung/memutus spreadsheet: admin.
export default handler(async (req, res) => {
  const b = req.body || {};
  const keadaan = async () => {
    const k = await bacaSheet();
    return { google_siap: googleSiap(), terhubung: !!k?.id, judul: k?.judul || null, tab: TAB, tab_masuk: TAB_MASUK, url: k?.id ? urlSheet(k.id) : null, status: k?.id ? await bacaStatus() : null };
  };

  if (req.method === 'GET') return res.json(await keadaan());

  if (req.method === 'PUT') {
    if (req.pengguna.peran !== 'admin') return gagal(res, 'Hanya admin yang boleh menyambungkan spreadsheet', 403);
    if (!googleSiap()) return gagal(res, 'Google belum disambungkan di server (isi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN; lihat README)');
    const id = idSheet(b.link);
    if (!id) return gagal(res, 'Link spreadsheet tidak valid. Tempel link dari bilah alamat Google Sheets (docs.google.com/spreadsheets/d/...)');
    try {
      const { judul } = await siapkanTab(id);
      await simpanSheet({ id, judul });
      await catatStatus({ ok: true, ...(await sinkronKeduanya(id)) });
    } catch (e) { return gagal(res, e.message); }
    return res.json(await keadaan());
  }

  if (req.method === 'POST') {
    const k = await bacaSheet();
    if (!k?.id) return gagal(res, 'Belum ada spreadsheet yang disambungkan');
    if (!googleSiap()) return gagal(res, 'Google belum disambungkan di server');
    try { await catatStatus({ ok: true, ...(await sinkronKeduanya(k.id)) }); }
    catch (e) { await catatStatus({ ok: false, error: e.message }); return gagal(res, e.message); }
    return res.json(await keadaan());
  }

  if (req.method === 'DELETE') {
    if (req.pengguna.peran !== 'admin') return gagal(res, 'Hanya admin yang boleh memutus spreadsheet', 403);
    await putuskan();   // isi spreadsheet dibiarkan apa adanya
    return res.json(await keadaan());
  }

  res.status(405).json({ error: 'Method tidak didukung' });
}, { baca: ['arsip', 'suratmasuk'], tulis: ['arsip', 'suratmasuk'] });
