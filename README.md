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
   - `APP_USERNAME` = username untuk membuka aplikasi (opsional; bila kosong, username apa pun diterima dan hanya dipakai sebagai nama di navbar)
   - `APP_PASSWORD` = password bersama untuk membuka aplikasi
   - `SESSION_SECRET` (opsional) = kunci tanda tangan sesi; bila kosong dipakai `APP_PASSWORD`
5. Buka URL Vercel, masukkan username dan password di halaman login.

## Login & logout
- Halaman login biasa (bukan popup) dengan **username + password**; kolomnya memakai `autocomplete=username/current-password`, jadi pengelola password browser bisa menyimpan dan mengisi otomatis. Username juga bisa diingat di perangkat (kotak centang). Satu akun bersama (`APP_USERNAME` + `APP_PASSWORD`). Pesan galat sama untuk username/password salah. Logo di `public/logo.png` (transparan), ilustrasi di `public/login-ilustrasi.svg`. Pasangan yang benar membuat server memberi cookie sesi `HttpOnly` bertanda tangan, berlaku 7 hari, jadi di HP tidak perlu mengetik ulang tiap buka. Password tidak disimpan di browser.
- **Navbar atas** di setiap menu berisi judul menu, tombol **ganti tema** (terang/gelap), dan menu **profil** (nama pengguna + **Keluar**). Keluar menghapus sesi di perangkat itu. Mengganti `APP_PASSWORD` (atau `SESSION_SECRET`) otomatis mengeluarkan semua perangkat.
- Sesi habis di tengah pemakaian: aplikasi kembali ke halaman login.

## Menu
- **Dashboard**: statistik, grafik, dan *Monitoring* (menunggu TTD, belum diunggah suratnya, belum diarsip).
- **Arsip**: daftar, cari/filter, ubah, hapus, **＋ Nomor Baru** (kanan atas) dan **Backup (.xlsx)**. Hapus dan Backup meminta persetujuan lewat popup; simpan, ubah, dan hapus menampilkan notifikasi *Berhasil tersimpan* / *Berhasil terupdate* / *Berhasil dihapus*. Di HP baris Arsip tampil sebagai kartu.
  - *Nomor Baru*: nomor otomatis Biro, atau **nomor dari pihak lain** (Sekjen/Menteri) yang diketik sendiri. Nomor luar tidak memakai counter, jadi tidak bisa bentrok dengan nomor Biro; format `SEK.3-` tidak boleh diketik manual.
  - Asal surat, penandatangan, tujuan, dan pengirim berupa dropdown dengan pilihan *Lainnya* (ketik sendiri). Penerima diketik (boleh banyak). Tanggal kirim dan terima terisi hari ini.
  - Hapus: bila yang dihapus adalah nomor **terakhir** pada kode klasifikasinya, nomornya dipakai lagi oleh surat berikutnya (mis. hapus `PR.01.07-09`, nomor berikutnya tetap 09). Nomor di tengah deret yang dihapus menjadi celah, supaya urutan nomor tetap sesuai urutan terbit.
- **Rapikan Word**: Nota Dinas, Surat Dinas (A4) dan Surat Keputusan (8,5 x 13 inci, baru ukuran kertas). Isi surat tidak diubah; hal yang janggal hanya diberi warna merah. Ada dua pilihan dalam satu menu:
  - **Untuk pimpinan** (bawaan): tanpa nomor surat, tanggal surat, dan kode `${ttd_pengirim}`; tidak perlu memilih nomor. Ruang tanda tangan tetap disediakan supaya tata letak sama dengan versi Srikandi. Diunduh sebagai `<nama file asli>_untuk-pimpinan.docx`.
  - **Siap Srikandi (lengkap)**: nomor, tanggal surat (dari Arsip), dan kode `${ttd_pengirim}` ditambahkan otomatis. Diunduh sebagai `<nomor surat>_<hal>.docx` (tanda `/` pada nomor menjadi `-`). Hanya versi ini yang bisa dipakai menu Isi Srikandi. Dijalankan oleh `api/rapikan.py` (Python, dependensi di `requirements.txt`). Aturan per jenis ada di `ATURAN` pada file itu.
- **Isi Srikandi**: membaca .docx lalu mengisi form Srikandi lewat ekstensi Chrome di `ekstensi-srikandi/` (lihat README di dalamnya). Penandatangan berupa dropdown (Hilda Mulyadin / Novita Ilmaris); Dikirimkan melalui, verifikator, dan tembusan terisi otomatis menurut penandatangan dan kode (KU / BM), dan bisa diubah sebelum dikirim.
- **Referensi & Template**: Tata Naskah Dinas, Panduan Persuratan, dan tombol unduh tiap template (link di `public/templates.json`).

## Tampilan
- Dashboard bergaya kartu KPI + sidebar gelap, palet navy/biru/hijau zaitun/kuning. Layar login memakai biru-hijau-kuning dari logo. Tabel Arsip memakai komponen **Bootstrap 5.3** (`table table-hover table-striped`, `badge`, `btn`, `pagination`) dari CDN; warnanya diatur lewat variabel `--bs-table-*` di `<style>` agar ikut tema gelap. Bootstrap hanya dipakai untuk tabel; bagian lain tetap CSS sendiri.

## Catatan
- Format nomor sama dengan rumus Excel lama: Nota Dinas `SEK.3-KU.01.01-01/I/2026`, Surat Dinas `SEK.3-KU.01.01-01`
  (Nota+Surat Dinas satu urutan per kode), Surat Perintah urutan sendiri, Surat Keputusan `SEK.3-01.KU.01.01 TAHUN 2026`. Urutan reset tiap tahun.
- Database yang sudah terisi tidak perlu dimigrasi manual: kolom `nomor_luar` dibuat otomatis saat API pertama kali dipanggil.
- Tes: `node --test` (format nomor, sesi login), `pip install python-docx playwright && playwright install chromium && python3 -m unittest discover -s test` (Word, aplikasi, ekstensi).
