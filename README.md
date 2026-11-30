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

## Menu
- **Dashboard**: statistik, grafik, dan *Monitoring* (menunggu TTD, belum diunggah suratnya, belum diarsip).
- **Arsip**: daftar, cari/filter, ubah, hapus (dengan konfirmasi), **＋ Nomor Baru** (kanan atas) dan **Backup (.xlsx)** (dengan konfirmasi).
  - *Nomor Baru*: nomor otomatis Biro, atau **nomor dari pihak lain** (Sekjen/Menteri) yang diketik sendiri. Nomor luar tidak memakai counter, jadi tidak bisa bentrok dengan nomor Biro; format `SEK.3-` tidak boleh diketik manual.
  - Asal surat, penandatangan, tujuan, dan pengirim berupa dropdown dengan pilihan *Lainnya* (ketik sendiri). Penerima diketik (boleh banyak). Tanggal kirim dan terima terisi hari ini.
  - Hapus: bila yang dihapus adalah nomor **terakhir** pada kode klasifikasinya, nomornya dipakai lagi oleh surat berikutnya (mis. hapus `PR.01.07-09`, nomor berikutnya tetap 09). Nomor di tengah deret yang dihapus menjadi celah, supaya urutan nomor tetap sesuai urutan terbit.
- **Rapikan Word**: Nota Dinas, Surat Dinas (A4) dan Surat Keputusan (8,5 x 13 inci, baru ukuran kertas). Isi surat tidak diubah; nomor, tanggal, kode `${ttd_pengirim}` ditambahkan otomatis, hal lain yang janggal hanya diberi warna merah.
  Hasil diunduh dengan nama `<nomor surat>_<hal>.docx` (tanda `/` pada nomor menjadi `-`). Dijalankan oleh `api/rapikan.py` (Python, dependensi di `requirements.txt`). Aturan per jenis ada di `ATURAN` pada file itu.
- **Isi Srikandi**: membaca .docx lalu mengisi form Srikandi lewat ekstensi Chrome di `ekstensi-srikandi/` (lihat README di dalamnya). Penandatangan berupa dropdown (Hilda Mulyadin / Novita Ilmaris); Dikirimkan melalui, verifikator, dan tembusan terisi otomatis menurut penandatangan dan kode (KU / BM), dan bisa diubah sebelum dikirim.
- **Referensi & Template**: Tata Naskah Dinas, Panduan Persuratan, dan tombol unduh tiap template (link di `public/templates.json`).

## Catatan
- Format nomor sama dengan rumus Excel lama: Nota Dinas `SEK.3-KU.01.01-01/I/2026`, Surat Dinas `SEK.3-KU.01.01-01`
  (Nota+Surat Dinas satu urutan per kode), Surat Perintah urutan sendiri, Surat Keputusan `SEK.3-01.KU.01.01 TAHUN 2026`. Urutan reset tiap tahun.
- Database yang sudah terisi tidak perlu dimigrasi manual: kolom `nomor_luar` dibuat otomatis saat API pertama kali dipanggil.
- Tes: `node --test` (format nomor), `pip install python-docx playwright && playwright install chromium && python3 -m unittest discover -s test` (Word, aplikasi, ekstensi).
