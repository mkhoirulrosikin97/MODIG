// Berjalan di halaman aplikasi MODIG Anda: menerima paket dari menu "Isi Srikandi" dan menyimpannya di ekstensi.
window.addEventListener('message', (e) => {
  if (e.source !== window || !e.data) return;
  if (e.data.tipe === 'MODIG_PING') window.postMessage({ tipe: 'MODIG_EKSTENSI_ADA' }, location.origin);
  if (e.data.tipe === 'MODIG_KE_SRIKANDI') {
    chrome.storage.local.set({ paket: e.data.paket }, () => window.postMessage({ tipe: 'MODIG_TERSIMPAN' }, location.origin));
  }
});
window.postMessage({ tipe: 'MODIG_EKSTENSI_ADA' }, location.origin);
