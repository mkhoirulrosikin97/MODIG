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
   - `DRIVE_FOLDER_ID`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` = untuk upload surat ke Google Drive (opsional, langkahnya di bagian *Google Drive* di bawah)
5. Buka URL Vercel, masukkan username dan password di halaman login.

## Dashboard: Monitoring & Kalender
Di bawah grafik, sisi kiri berisi **Monitoring** dua daftar: **Belum TTD** (status *Menunggu TTD*) dan **Belum diarsip** (status belum *Selesai*). Klik nomor surat untuk membukanya di Arsip; **Lihat semua** muncul bila lebih dari 10. Sisi kanan berisi **kalender kecil** (titik kuning = ada agenda, bingkai = hari ini, ‹ › pindah bulan, **Hari ini** kembali ke sekarang).
- Klik tanggal: popup berisi agenda hari itu (jam, kegiatan, catatan) dengan tombol **＋ Tambah agenda**, ikon ✎ ubah, dan 🗑 hapus (dengan popup persetujuan). Tombol **＋ Agenda** di bawah kalender langsung membuka form tambah.
- Isian agenda hanya: **kegiatan, tanggal, jam** (24 jam, tampil `09.00 WIB`), dan **catatan**. Pesan: *Berhasil tersimpan* / *Berhasil terupdate* / *Berhasil dihapus*.
- Data di tabel `agenda` (dibuat otomatis, tanpa migrasi), API `api/agenda.js`, validasi `lib/agenda.js`. Akses mengikuti menu **Dashboard** di Hak Akses; agenda dipakai bersama semua pengguna. Daftar Belum TTD dari `api/info.js` (`belum_ttd`).

## Surat Masuk & Lembar Disposisi
Menu **Surat Masuk**: unggah surat masuk (PDF atau Word, maks. 3 MB), data dibaca otomatis (sifat, nomor surat, tanggal surat, asal = jabatan penandatangan, perihal), diperiksa, lalu aplikasi menampilkan **pratinjau Lembar Disposisi** yang langsung dicetak dari browser (tombol **Cetak**), tanpa file untuk diunduh.
- Tanggal diterima otomatis hari ini. **Nomor indeks** otomatis = terbesar di tahun itu + 1; bila tahun itu masih kosong, isi nomor pertamanya sendiri (mis. 1467), berikutnya otomatis.
- Indeks Kode/Agenda = `<urut>/SEK.3/<bulan romawi>/<tahun>` dari tanggal diterima, mis. `1467/SEK.3/XII/2026`.
- PDF hasil scan (tanpa teks) tidak bisa dibaca otomatis; isi manual saja.
- Ukuran cetak: 3/4 lebar A4, menempel di kiri-atas kertas A4 (margin kiri 0,25", atas 0,41"), selalu satu lembar. Di dialog cetak browser pilih kertas **A4**; margin dan skala tidak perlu diatur (sudah ditentukan lembar).
- **Diteruskan Kepada**: klik **✎ Atur daftar tujuan** untuk mengganti, menambah, menghapus, atau mengurutkan nama (maksimal 12). Tersimpan di database dan berlaku untuk semua pemakai. Di pratinjau, nama juga bisa diklik dan diketik ulang untuk lembar itu saja. Baris bertitik untuk tulisan tangan selalu ada di bawah.
- Daftar bawaan, pilihan disposisi, dan judul ada di `lib/disposisi.js` (`DISPO_TUJUAN`, `DISPO_PILIHAN`, `DISPO_JUDUL`); tampilan lembar di fungsi `lembarDisposisi` pada `public/index.html`.
- **Upload surat dan scan lembar disposisi (Google Drive):** file yang dipilih di form Surat Masuk (PDF/Word) selain dibaca otomatis juga **otomatis diunggah ke Google Drive** saat surat dibuat; link-nya tersimpan di surat (kolom *LINK G DRIVE*). Folder: `<folder Surat Masuk> / <bulan tanggal diterima> /` (hanya folder bulan, tanpa folder jenis; folder induk bawaan `FOLDER_MASUK_BAWAAN` di `lib/drive.js`, bisa diganti dengan `DRIVE_FOLDER_MASUK_ID`). Akun Google yang disambungkan harus punya akses *Editor* ke folder itu. Bila unggahan gagal, surat tetap tersimpan dan bisa diunggah ulang lewat tombol **✎**.
- **Alur disposisi:** cetak lembar disposisi, setelah ditandatangani **pindai lembarnya saja**, lalu klik **✎** pada baris surat: unggah scan-nya (nama file `Disposisi <indeks> - ...`, tersimpan di folder yang sama dengan suratnya), **centang siapa saja yang didisposisi**, isi keterangan disposisi, tanggal disposisi, dan tindak lanjut (tinjut). Nama yang dicentang berasal dari daftar *Atur daftar tujuan*; nama di luar daftar yang sudah tersimpan tetap tampil.
- **Ke Google Sheets:** bila Arsip sudah disambungkan ke spreadsheet (lihat bagian *Google Sheets*), surat masuk ikut ditulis ke tab **Surat Masuk Aplikasi** dengan kolom `* | KODE | TANGGAL DITERIMA | NOMOR SURAT | TANGGAL SURAT | PERIHAL | ASAL SURAT | DISPOSISI | KET DISPO | TANGGAL DISPO | LINK G DRIVE | TINJUT` (+ `LINK LEMBAR DISPO`). Kolom `*` = nomor urut indeks, KODE = indeks lengkap (mis. `1467/SEK.3/XII/2026`), dan baris dicari lewat KODE. Kolom baru di tabel `surat_masuk` (link, link_dispo, disposisi, ket_dispo, tgl_dispo, tinjut) dibuat otomatis (`lib/masuk.js`).
- Tabel `surat_masuk` dan `pengaturan` dibuat otomatis saat menu dipakai. Library Python `pypdf` ada di `requirements.txt`.

## Google Drive (upload surat)
Di form **Ubah** ada tombol **Upload**: file surat (nama dan jenis file bebas, tanpa batas ukuran dari aplikasi) disimpan ke Drive Anda dan kolom **Link surat** terisi otomatis. Susunan folder dibuat sendiri bila belum ada:

```
<folder induk>/01 Januari .. 12 Desember/Nota Dinas & Surat Dinas | Surat Keputusan | Surat Perintah/<nomor surat> - <nama file>
```
Bulan mengikuti **tanggal surat**. Nota Dinas dan Surat Dinas satu folder. Nama bulan diatur di `BULAN_FOLDER` pada `lib/drive.js`.

Penyiapan (sekali saja):
1. Di Google Drive buat satu folder induk (mis. *Surat Keluar*), buka, lalu salin **link**-nya. Itu nilai `DRIVE_FOLDER_ID` (link utuh atau ID-nya saja boleh).
2. Di <https://console.cloud.google.com> buat project, aktifkan **Google Drive API**, lalu *OAuth consent screen* (tipe External, tambahkan email Anda sebagai test user, lalu **Publish app** supaya token tidak kedaluwarsa tiap 7 hari; peringatan "belum diverifikasi" boleh diabaikan untuk pemakaian pribadi).
3. *Credentials* > *Create credentials* > *OAuth client ID* > tipe **Desktop app**. Catat Client ID dan Client Secret.
4. Di komputer: `node scripts/drive_token.mjs <CLIENT_ID> <CLIENT_SECRET>`, buka alamat yang tampil, setujui, lalu salin `GOOGLE_REFRESH_TOKEN` yang tercetak.
5. Isi keempat variabel di Vercel, lalu Redeploy.

**Lampiran:** di form yang sama ada bagian **Lampiran**; pilih beberapa file sekaligus lalu **Upload lampiran**. Lampiran disimpan di folder yang **sama** dengan suratnya (bulan / jenis naskah, tanpa subfolder) dan **namanya tetap seperti file aslinya**. Daftar (nama + link, maksimal 30 per surat) tersimpan di kolom `lampiran` tabel `surat` (dibuat otomatis), tampil sebagai 📎 jumlah di tabel Arsip, dan ikut di kolom LAMPIRAN pada backup. Tombol ✕ hanya melepas dari daftar; file di Drive tidak dihapus.

**Surat turunan:** nota dinas kita yang ditandatangani Kepala Biro sering diikuti surat lanjutan yang ditandatangani Sekjen/Menteri (belum bernomor, belum tentu jadi ditandatangani). Klik **＋** di baris surat induk (atau **＋ Surat turunan** di form Ubah). Surat turunan tampil menjorok **tepat di bawah induknya** (bukan menurut tanggal), jadi tidak terpisah apa pun hasilnya: status Menunggu TTD / Ditandatangani / Terkirim / Ditolak / Batal diubah di barisnya sendiri, dan **nomor dari Sekjen/Menteri diisi belakangan** lewat Ubah (nomor berawalan SEK.3- ditolak, nomor kembar ditolak). Jenis, kode, dan tanggal surat mengikuti induk, sehingga file-nya masuk folder Drive yang sama. Lampiran (mis. Lampiran Pusat, Lampiran Kanwil) diupload pada surat turunan itu. Pencarian ikut mencocokkan surat turunan. Bila induk dihapus, turunannya tidak ikut terhapus, hanya terlepas (tampil di filter *tanpa nomor*). Surat turunan yang belum bernomor belum dihitung di Dashboard; setelah bernomor ia dihitung seperti nomor luar. Backup punya kolom SURAT INDUK.

Catatan: isi file dikirim langsung dari browser ke Google Drive (server hanya menyiapkan folder dan izin), jadi tidak kena batas 4,5 MB Vercel. Batasnya hanya sisa ruang Drive dan kestabilan koneksi.

## Google Sheets (arsip ikut tersimpan di spreadsheet)
Tombol **🔗 Google Sheets** di menu **Arsip** menghubungkan arsip ke satu Google Spreadsheet. Sinkronnya **satu arah (aplikasi -> Sheets)**: setiap surat yang dibuat (termasuk surat turunan), diubah, atau dihapus otomatis ikut diperbarui di spreadsheet. Aplikasi tetap sumber data.
- Yang ditulis hanya tab **Arsip Aplikasi** dan **Surat Masuk Aplikasi** (dibuat otomatis); tab lain di spreadsheet itu tidak disentuh. Jangan mengedit tab itu langsung, karena akan ditimpa. Kolom sama dengan Backup (.xlsx); kolom **NO** berisi ID baris di aplikasi (dipakai mencari baris yang diubah/dihapus), tanggal bertipe tanggal asli (dd/mm/yyyy).
- Tombol **Sinkronkan sekarang** menulis ulang seluruh tab dari database (pemulihan bila ada yang meleset atau spreadsheet baru diganti). Bila sinkron otomatis gagal, surat tetap tersimpan; alasannya tampil di dialog.
- Hanya admin yang menyambungkan/memutus/mengganti spreadsheet; pemakai menu Arsip bisa melihat status dan menyinkronkan.

Penyiapan (sekali saja):
1. Di Google Cloud project yang sama dengan Drive, aktifkan juga **Google Sheets API**.
2. **Buat ulang `GOOGLE_REFRESH_TOKEN`**: token lama hanya punya izin Drive. Jalankan `node scripts/drive_token.mjs <CLIENT_ID> <CLIENT_SECRET>` (kini meminta izin Drive + Spreadsheet), setujui, ganti nilainya di Vercel, lalu Redeploy.
3. Buat spreadsheet kosong di Google Sheets dengan akun Google yang sama, buka aplikasi > Arsip > **Google Sheets**, tempel link-nya, klik **Sambungkan**. Seluruh arsip langsung ditulis.
Lokasi kode: `lib/sheets.js` (Google Sheets API + pemanggil), `api/sheets.js`, kaitan di `api/surat.js`. Tautan disimpan di tabel `pengaturan` (kunci `google_sheet`), dibuat otomatis tanpa migrasi.

## Login & logout
- Halaman login biasa (bukan popup) dengan **username + password**; kolomnya memakai `autocomplete=username/current-password`, jadi pengelola password browser bisa menyimpan dan mengisi otomatis. Username juga bisa diingat di perangkat (kotak centang). Satu akun bersama (`APP_USERNAME` + `APP_PASSWORD`). Pesan galat sama untuk username/password salah. Logo di `public/logo.png` (transparan), ilustrasi di `public/login-ilustrasi.svg`. Pasangan yang benar membuat server memberi cookie sesi `HttpOnly` bertanda tangan, berlaku 7 hari, jadi di HP tidak perlu mengetik ulang tiap buka. Password tidak disimpan di browser.
- **Hak akses**: akun `APP_USERNAME` + `APP_PASSWORD` tetap ada dan menjadi **admin utama** (tidak ada di tabel, tidak bisa dikunci). Pegawai lain klik **Ajukan akses** di halaman masuk (nama, username, password minimal 8 karakter); statusnya *Menunggu* dan belum bisa masuk. Admin membuka menu **🔐 Hak Akses** (lencana kuning = jumlah permintaan baru), lalu **Setujui…** dan mencentang menu yang boleh dibuka (Dashboard, Arsip, Surat Masuk, Rapikan Word, Isi Srikandi, Referensi), atau menjadikannya admin. Admin juga bisa mengubah menu, menonaktifkan/mengaktifkan, mengatur ulang password, menolak, dan menghapus. Perubahan berlaku seketika: server membaca peran dan menu dari database di setiap permintaan, dan menonaktifkan atau mengatur ulang password langsung mengeluarkan pengguna itu. Menu yang tidak dicentang disembunyikan, dan API-nya menolak (403) bila diakali. Admin tidak bisa menonaktifkan, menghapus, atau menurunkan akunnya sendiri. Password disimpan sebagai hash scrypt. Tabel `pengguna` dibuat otomatis. Sesi lama (sebelum fitur ini) harus masuk ulang sekali.
  - Batasan: `api/rapikan.py` (Python, tanpa database) hanya memeriksa sesi yang sah, tidak per menu; ia hanya memproses file yang dikirim dan tidak membaca data arsip.
- **Navbar atas** di setiap menu berisi judul menu, tombol **ganti tema** (terang/gelap), dan menu **profil** (nama pengguna + **Keluar**). Keluar menghapus sesi di perangkat itu. Mengganti `APP_PASSWORD` (atau `SESSION_SECRET`) otomatis mengeluarkan semua perangkat.
- Sesi habis di tengah pemakaian: aplikasi kembali ke halaman login.

## Menu
- **Dashboard**: statistik, grafik, dan *Monitoring* (menunggu TTD, belum diunggah suratnya, belum diarsip).
- **Arsip**: daftar, cari/filter, ubah, hapus, **＋ Nomor Baru** (kanan atas), **Backup (.xlsx)**, dan **Google Sheets** (sinkron otomatis ke spreadsheet). Hapus dan Backup meminta persetujuan lewat popup; simpan, ubah, dan hapus menampilkan notifikasi *Berhasil tersimpan* / *Berhasil terupdate* / *Berhasil dihapus*. Di HP baris Arsip tampil sebagai kartu.
  - *Nomor Baru*: nomor otomatis Biro, atau **nomor dari pihak lain** (Sekjen/Menteri) yang diketik sendiri. Nomor luar tidak memakai counter, jadi tidak bisa bentrok dengan nomor Biro; format `SEK.3-` tidak boleh diketik manual.
  - Asal surat, penandatangan, tujuan, dan pengirim berupa dropdown dengan pilihan *Lainnya* (ketik sendiri). Penerima diketik (boleh banyak). Tanggal kirim dan terima terisi hari ini.
  - Hapus: bila yang dihapus adalah nomor **terakhir** pada kode klasifikasinya, nomornya dipakai lagi oleh surat berikutnya (mis. hapus `PR.01.07-09`, nomor berikutnya tetap 09). Nomor di tengah deret yang dihapus menjadi celah, supaya urutan nomor tetap sesuai urutan terbit.
- **Rapikan Word**: Nota Dinas, Surat Dinas (A4) dan Surat Keputusan (8,5 x 13 inci, baru ukuran kertas). Isi surat tidak diubah; hal yang janggal hanya diberi warna merah. Hasil tampil dulu di **pratinjau** (dirender browser memakai pustaka docx-preview dan JSZip dari CDN jsdelivr, dimuat saat pertama dipakai); file baru diunduh setelah tombol **Unduh .docx** ditekan. Bila pustaka gagal dimuat, file tetap bisa diunduh. Ada dua pilihan dalam satu menu:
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
