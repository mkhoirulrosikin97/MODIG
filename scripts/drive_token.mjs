// Sekali jalan di komputer sendiri untuk mengambil GOOGLE_REFRESH_TOKEN.
// node scripts/drive_token.mjs <CLIENT_ID> <CLIENT_SECRET>
import http from 'node:http';
const [id, rahasia] = process.argv.slice(2);
if (!id || !rahasia) { console.error('Pakai: node scripts/drive_token.mjs <CLIENT_ID> <CLIENT_SECRET>'); process.exit(1); }
const PORT = 53682, redirect = `http://localhost:${PORT}`;
const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: id, redirect_uri: redirect, response_type: 'code', access_type: 'offline', prompt: 'consent',
  scope: 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets' });
console.log('Buka alamat ini di browser, lalu setujui akses:\n\n' + url + '\n');
const srv = http.createServer(async (req, res) => {
  const code = new URL(req.url, redirect).searchParams.get('code');
  if (!code) { res.end('Menunggu persetujuan…'); return; }
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: id, client_secret: rahasia, redirect_uri: redirect, grant_type: 'authorization_code' }) });
  const j = await r.json();
  res.end(j.refresh_token ? 'Berhasil. Kembali ke terminal.' : 'Gagal, lihat terminal.');
  console.log(j.refresh_token ? '\nGOOGLE_REFRESH_TOKEN=' + j.refresh_token : '\nGagal: ' + JSON.stringify(j));
  srv.close();
}).listen(PORT);
