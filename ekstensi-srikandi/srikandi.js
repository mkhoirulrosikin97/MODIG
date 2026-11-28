// Berjalan di srikandi.arsip.go.id. Mengisi form hanya setelah tombol "Isi form" ditekan; tombol Simpan tidak pernah ditekan.
(() => {
  const jeda = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/[*\u00a0]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const KONTROL = 'textarea, select, input:not([type=hidden]):not([type=radio]):not([type=checkbox]):not([type=file]):not([type=button]):not([type=submit]), [role=combobox]';
  const OPSI = '[role=option], .select2-results__option, .multiselect__element, li[class*=option], div[class*=option]';
  const terlihat = (el) => el.getClientRects().length > 0;
  const sesudah = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) && !a.contains(b);

  // Label dicari dari teksnya (tanpa tanda *), lalu kontrol pertama setelahnya = isian label itu.
  function cariLabel(teks) {
    const t = norm(teks);
    const cocok = [...document.querySelectorAll('body *')].filter((el) => !['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName) && el.children.length <= 2 && norm(el.textContent) === t);
    return cocok.filter((el) => !cocok.some((o) => o !== el && el.contains(o)))[0] || null; // yang paling dalam
  }
  const kontrolSetelah = (label, selektor = KONTROL) => [...document.querySelectorAll(selektor)].find((el) => sesudah(label, el) && terlihat(el)) || null;

  function isiTeks(el, nilai) {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, nilai); // lewat setter asli supaya React/Vue ikut tahu
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const klik = (el) => { for (const t of ['mousedown', 'mouseup']) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true })); el.click(); };

  async function pilih(el, teks) {
    if (el.tagName === 'SELECT' && !/select2/.test(el.className)) {
      const o = [...el.options].find((x) => norm(x.text) === norm(teks)) || [...el.options].find((x) => norm(x.text).includes(norm(teks)));
      if (!o) return 'opsi tidak ada';
      el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const buka = el.tagName === 'SELECT' ? (el.nextElementSibling?.querySelector('.select2-selection') || el.nextElementSibling || el) : el;
    klik(buka); buka.focus?.();
    await jeda(250);
    const ketik = document.activeElement?.tagName === 'INPUT' ? document.activeElement : (el.tagName === 'INPUT' ? el : null);
    if (ketik) isiTeks(ketik, teks);
    await jeda(900);
    const daftar = [...document.querySelectorAll(OPSI)].filter((o) => terlihat(o) && o.getAttribute('aria-disabled') !== 'true');
    const t = norm(teks);
    const o = daftar.find((x) => norm(x.textContent) === t) || daftar.find((x) => norm(x.textContent).includes(t));
    if (!o) { document.activeElement?.blur?.(); return 'opsi tidak ditemukan, pilih manual'; }
    klik(o);
    await jeda(250);
    return true;
  }

  async function pasangFile(f) {
    const bin = Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], f.nama, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const label = cariLabel('File naskah');
    const input = (label && kontrolSetelah(label, 'input[type=file]')) || document.querySelector('input[type=file]');
    if (!input) return 'kolom file tidak ditemukan';
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await jeda(800);
    if (/0 file selected/i.test(document.body.innerText)) { // cadangan: seolah file diseret ke area unggah
      const dz = document.querySelector('.dropzone, [class*=dropzone], [class*=Dropzone]') || input.parentElement;
      for (const t of ['dragenter', 'dragover', 'drop']) dz.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
      await jeda(800);
    }
    return /0 file selected/i.test(document.body.innerText) ? 'file belum terbaca, unggah manual' : true;
  }

  const LANGKAH = [
    ['Jenis Naskah', 'pilih', (p) => p.jenis],
    ['Sifat Naskah', 'pilih', (p) => p.sifat],
    ['Klasifikasi', 'pilih', (p) => p.kode],
    ['Nomor Naskah', 'teks', (p) => p.nomor],
    ['Hal', 'teks', (p) => p.hal],
    ['Isi Ringkas', 'teks', (p) => p.ringkas],
    ['Penandatangan', 'pilih', (p) => p.penandatangan],
  ];

  async function isiForm(p, lapor) {
    for (const [nama, cara, ambil] of LANGKAH) {
      const nilai = ambil(p);
      if (!nilai) { lapor(nama, 'dilewati (kosong)'); continue; }
      const label = cariLabel(nama), el = label && kontrolSetelah(label);
      if (!el) { lapor(nama, 'kolom tidak ditemukan'); continue; }
      try { lapor(nama, cara === 'teks' ? (isiTeks(el, nilai), true) : await pilih(el, nilai)); } catch (e) { lapor(nama, 'galat: ' + e.message); }
    }
    const label = cariLabel('Utama (Internal / Eksternal Srikandi)'), el = label && kontrolSetelah(label);
    for (const t of p.tujuan || []) {
      if (!el) { lapor('Tujuan: ' + t, 'kolom tidak ditemukan'); continue; }
      try { lapor('Tujuan: ' + t, await pilih(el, t)); } catch (e) { lapor('Tujuan: ' + t, 'galat: ' + e.message); }
    }
    if (p.file) lapor('File naskah', await pasangFile(p.file));
  }

  function diagnosa() {
    const nama = LANGKAH.map((l) => l[0]).concat(['Utama (Internal / Eksternal Srikandi)', 'File naskah']);
    return nama.map((n) => {
      const l = cariLabel(n), k = l && kontrolSetelah(l, n === 'File naskah' ? 'input[type=file]' : KONTROL);
      return { label: n, labelDitemukan: !!l, kontrol: k ? `${k.tagName} role=${k.getAttribute('role')} class="${k.className}"` : null, html: k ? k.outerHTML.slice(0, 220) : null };
    });
  }

  // ---------- panel ----------
  const panel = document.createElement('div');
  panel.id = 'modig-panel';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:320px;background:#fff;color:#111;border:2px solid #123a6b;border-radius:12px;padding:12px;font:13px Arial,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.3);display:none';
  document.documentElement.appendChild(panel);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function tampil(p) {
    panel.innerHTML = `<b>MODIG → Srikandi</b><div style="margin:6px 0;font-size:12px">${esc(p.nomor)}<br>${esc(p.hal)}</div>
      <button id="modig-isi" style="background:#123a6b;color:#fff;border:0;border-radius:8px;padding:8px 12px;cursor:pointer">Isi form sekarang</button>
      <button id="modig-diag" style="margin-left:4px;padding:8px;border-radius:8px;border:1px solid #999;background:#fff;cursor:pointer">Diagnosa</button>
      <button id="modig-tutup" style="float:right;padding:8px;border-radius:8px;border:1px solid #999;background:#fff;cursor:pointer" title="Hapus paket">✕</button>
      <ul id="modig-log" style="margin:8px 0 0;padding-left:18px;max-height:200px;overflow:auto"></ul>
      <div style="font-size:11px;color:#666;margin-top:6px">Periksa isian, lalu tekan Simpan sendiri.</div>`;
    const log = panel.querySelector('#modig-log');
    panel.querySelector('#modig-isi').onclick = async (e) => {
      e.target.disabled = true; log.innerHTML = '';
      await isiForm(p, (nama, hasil) => { log.insertAdjacentHTML('beforeend', `<li style="color:${hasil === true ? '#15803d' : '#b45309'}">${hasil === true ? '✓' : '⚠'} ${esc(nama)}${hasil === true ? '' : ': ' + esc(hasil)}</li>`); });
      e.target.disabled = false;
    };
    panel.querySelector('#modig-diag').onclick = () => {
      const json = JSON.stringify(diagnosa(), null, 1);
      log.innerHTML = `<textarea style="width:100%;height:150px;font:11px monospace">${esc(json)}</textarea>`;
      navigator.clipboard?.writeText(json).catch(() => {});
    };
    panel.querySelector('#modig-tutup').onclick = () => chrome.storage.local.remove('paket', () => (panel.style.display = 'none'));
    panel.style.display = 'block';
  }

  // Srikandi satu halaman (SPA): panel hanya tampil di halaman Registrasi Naskah Keluar.
  let paket = null, sudah = false;
  chrome.storage.local.get('paket', (r) => { paket = r.paket || null; });
  setInterval(() => {
    const disini = /registrasi-naskah-keluar/.test(location.pathname);
    if (disini && paket && !sudah) { tampil(paket); sudah = true; }
    if (!disini) { panel.style.display = 'none'; sudah = false; }
  }, 700);
})();
