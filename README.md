# Penomoran Surat Keluar

Vercel (static + serverless) + Neon Postgres. Fitur: nomor otomatis, monitoring, backup ke .xlsx.

## Setup
1. **Neon**: buat project, salin connection string (`postgres://...`).
2. **Isi database dari Excel** (sekali saja, di komputer Anda):
   ```
   python scripts/xlsx_to_seed.py Penomoran_Surat_Keluar.xlsx   # sudah dibuat: db/seed.json
   npm install
   DATABASE_URL="postgres://..." npm run seed
   ```
   `db/seed.json` ada di `.gitignore` agar data surat tidak masuk GitHub.
3. **GitHub**: `git init && git add . && git commit -m init`, push ke repo **private**.
4. **Vercel**: Import repo (Framework Preset: *Other*, tanpa build command). Environment Variables:
   - `DATABASE_URL` = connection string Neon
   - `APP_PASSWORD` = password bersama untuk membuka aplikasi
5. Buka URL Vercel, masukkan password.

## Catatan
- Format nomor sama dengan rumus Excel lama: Nota Dinas `SEK.3-KU.01.01-01/I/2026`, Surat Dinas `SEK.3-KU.01.01-01`
  (Nota+Surat Dinas satu urutan per kode), Surat Perintah urutan sendiri, Surat Keputusan `SEK.3-01.KU.01.01 TAHUN 2026`.
- Urutan reset tiap tahun. Nomor tidak bisa dihapus/diubah; surat batal ditandai status **Batal**.
- Tes: `npm test` (membandingkan hasil dengan seluruh nomor di Excel).
- **Alur nomor**: *Nomor Baru* mengambil nomor dengan status **Menunggu TTD**. Setelah ditandatangani, buka nomornya di *Arsip* → isi link surat (status otomatis jadi Selesai). Dashboard menampilkan daftar yang masih menunggu.
- **Template & panduan**: link ada di `public/templates.json` (diambil dari Apps Script lama).
- Dashboard memakai Chart.js dari CDN jsDelivr (butuh internet di browser).
- **Rapikan Word**: menu untuk merapikan .docx Nota Dinas sesuai aturan (margin, Arial 11, justify, spasi 1,2, blok tanda tangan, tembusan Sekjen untuk Hilda Mulyadin) dan mengisi nomor + tanggal dari data penomoran. Dijalankan oleh `api/rapikan.py` (Python, dependensi di `requirements.txt`; Vercel memasangnya otomatis). Aturan per jenis naskah ada di `ATURAN` pada file itu; baru Nota Dinas.
- Tes Word: `pip install python-docx && python3 -m unittest discover -s test`.
- **Isi Srikandi**: menu untuk membaca .docx (nomor, hal, tujuan, penandatangan) lalu mengisi form Srikandi lewat ekstensi Chrome di folder `ekstensi-srikandi/` (lihat README di dalamnya). Nota Dinas dan Surat Dinas.
- Tes ekstensi: `pip install playwright && playwright install chromium && python3 -m unittest discover -s test`.
