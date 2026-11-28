# Ekstensi MODIG - Isi Form Srikandi

Mengisi form **Registrasi Naskah Keluar** di srikandi.arsip.go.id dari menu *Isi Srikandi* di aplikasi, hanya saat Anda menekan tombol.
Ekstensi tidak pernah menekan Simpan atau Ambil Nomor.

## Pasang (Chrome)
1. Buka `manifest.json`, ganti `GANTI-DENGAN-DOMAIN-VERCEL-ANDA` dengan domain aplikasi, misalnya `https://surat-saya.vercel.app/*`.
2. Chrome → `chrome://extensions` → aktifkan **Developer mode** → **Load unpacked** → pilih folder ini.
3. Muat ulang halaman aplikasi.

## Pakai
1. Menu **Rapikan Word** (opsional) → menu **Isi Srikandi** → unggah .docx → periksa data → **Kirim ke Srikandi**.
2. Srikandi terbuka di tab baru (login dulu bila perlu). Di halaman Registrasi Naskah Keluar muncul kotak **MODIG → Srikandi** di kanan bawah.
3. Tekan **Isi form sekarang**, cek hasilnya (✓ berhasil, ⚠ perlu diisi manual), lalu tekan Simpan sendiri.

## Bila ada kolom yang gagal terisi
Tekan **Diagnosa** di kotak itu. Salin isinya dan kirim ke pembuat aplikasi supaya pengisi kolom disesuaikan dengan tampilan asli Srikandi.
Pengisi ini diuji pada halaman tiruan, belum pada Srikandi asli. Kolom *Dikirimkan melalui*, *Verifikator*, dan tujuan tembusan sengaja tidak diisi.
