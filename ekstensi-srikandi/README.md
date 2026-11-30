# Ekstensi MODIG - Isi Form Srikandi

Mengisi form **Registrasi Naskah Keluar** di srikandi.arsip.go.id dari data MODIG, hanya saat Anda menekan tombol.
Ekstensi tidak pernah menekan Simpan atau Ambil Nomor.

## Pasang (Chrome)
1. Chrome → `chrome://extensions` → aktifkan **Developer mode** → **Load unpacked** → pilih folder ini.
2. Jembatan otomatis dari MODIG aktif untuk alamat `*.vercel.app`. Bila aplikasi memakai domain sendiri, tambahkan domainnya di `manifest.json`
   (bagian `matches` pertama), lalu klik tombol muat ulang pada kartu ekstensi. Untuk lebih aman, ganti `*.vercel.app` dengan domain aplikasi Anda saja.
3. Muat ulang halaman MODIG dan halaman Srikandi.

## Pakai
1. Di MODIG: menu **Isi Srikandi** → unggah .docx → periksa data → **Kirim ke Srikandi** (otomatis) atau **Salin data** (manual).
2. Di halaman Registrasi Naskah Keluar Srikandi ada tombol biru **MODIG** di kanan bawah (selalu tampil). Klik untuk membuka kotak.
   - Dikirim otomatis: data langsung muncul. Disalin manual: tempel (Ctrl+V) di kolom "tempel data".
3. Tekan **Isi form sekarang**, cek hasilnya (✓ berhasil, ⚠ perlu diisi manual), lalu tekan Simpan sendiri.

## Bila tombol MODIG tidak muncul
- Pastikan ekstensi aktif di `chrome://extensions` dan halaman Srikandi sudah dimuat ulang (F5) setelah ekstensi dipasang.

## Bila ada kolom yang gagal terisi
Tekan **Diagnosa** di kotak itu. Salin isinya dan kirim ke pembuat aplikasi supaya pengisi kolom disesuaikan dengan tampilan asli Srikandi.
Pengisi ini diuji pada halaman tiruan, belum pada Srikandi asli.

## Pencocokan nama di Srikandi
Nama pada surat tidak selalu persis sama dengan di Srikandi (mis. "HAM" vs "Hak Asasi Manusia"). Ekstensi mencoba beberapa kata kunci lalu memilih opsi dengan kata paling banyak yang sama.
Bila tidak ada yang cukup cocok, kolom dibiarkan kosong dan ditandai ⚠ beserta opsi terdekat, supaya tidak salah pilih.

## Kolom yang diisi (urutan sama dengan di Srikandi)
1. Dikirimkan melalui, 2. Jenis Naskah, 3. Sifat Naskah, 4. Klasifikasi, 5. Nomor Naskah, 6. Hal, 7. Isi Ringkas, 8. File naskah,
9. Tujuan Utama (Internal / Eksternal Srikandi), 10. Verifikator, 11. Penandatangan, 12. Tembusan (Internal / Eksternal Srikandi).
Tujuan, verifikator, dan tembusan boleh berisi beberapa orang; masing-masing dipilih satu per satu.

Aturan Dikirimkan melalui, verifikator, dan tembusan diatur di menu *Isi Srikandi* (fungsi `aturanSrikandi` di `public/index.html`) menurut penandatangan dan kode klasifikasi.
Kotak MODIG di Srikandi menampilkan rencana isian sebelum tombol ditekan; yang kosong ditandai ⚠ (biasanya karena penandatangan belum terdeteksi/dipilih di MODIG).
Daftar pilihan yang dimuat dari server ditunggu sampai selesai; baris "Memuat..." diabaikan.
