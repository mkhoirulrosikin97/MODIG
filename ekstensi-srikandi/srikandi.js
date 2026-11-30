// Berjalan di srikandi.arsip.go.id. Mengisi form hanya setelah tombol "Isi form" ditekan; tombol Simpan tidak pernah ditekan.
(() => {
  const jeda = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/[*\u00a0]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const KONTROL = 'textarea, select, input:not([type=hidden]):not([type=radio]):not([type=checkbox]):not([type=file]):not([type=button]):not([type=submit]), [role=combobox]';
  const OPSI = '[role=option], .select2-results__option, .multiselect__element, li[class*=option], div[class*=option]';
  const PENANDA = /memuat|loading|mencari|searching|tidak ada (data|hasil|opsi)|data tidak ditemukan|no (results|options)/i; // baris keterangan, bukan pilihan
  const terlihat = (el) => el.getClientRects().length > 0;
  const sesudah = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) && !a.contains(b);

  // Label dicari dari teksnya (tanpa tanda *); boleh beberapa ejaan. Kontrol pertama sesudahnya = isian label itu.
  function cariLabel(teks) {
    const semua = [...document.querySelectorAll('body *')].filter((el) => !['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName) && el.children.length <= 2);
    for (const t of [].concat(teks)) {
      const n = norm(t);
      let cocok = semua.filter((el) => norm(el.textContent) === n);
      if (!cocok.length && n.length >= 10) cocok = semua.filter((el) => { const x = norm(el.textContent); return x.includes(n) && x.length <= n.length + 12; }); // toleransi ikon/kata tambahan
      const dalam = cocok.filter((el) => !cocok.some((o) => o !== el && el.contains(o)))[0]; // yang paling dalam
      if (dalam) return dalam;
    }
    return null;
  }
  const kontrolSetelah = (label, selektor = KONTROL) => [...document.querySelectorAll(selektor)].find((el) => sesudah(label, el) && terlihat(el)) || null;

  function isiTeks(el, nilai) {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, nilai); // lewat setter asli supaya React/Vue ikut tahu
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const klik = (el) => { for (const t of ['mousedown', 'mouseup']) el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true })); el.click(); };

  // Pencocokan opsi: sama persis > memuat teks > kata-kata yang sama (nama di surat sering tidak persis seperti di Srikandi, mis. "HAM" vs "Hak Asasi Manusia").
  const STOP = new Set(['dan', 'yang', 'pada', 'untuk', 'dengan', 'dari', 'atau']);
  const token = (s) => norm(s).replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter((w) => w.length >= 3 && !STOP.has(w));
  function skor(opsi, target) {
    const o = norm(opsi), t = norm(target);
    if (o === t) return 3;
    if (o.includes(t)) return 2;
    const a = token(target), b = new Set(token(opsi));
    return a.length ? a.filter((w) => b.has(w)).length / a.length : 0;
  }
  const BATAS = 0.6;
  // Kata kunci pencarian, dari yang paling lengkap ke yang lebih pendek (kotak cari Srikandi biasanya mencocokkan sepotong nama).
  const kueri = (teks) => [...new Set([teks, teks.split(',')[0].trim(), teks.split(/\s+/).slice(0, 3).join(' '), ...token(teks).sort((a, b) => b.length - a.length).slice(0, 2)])].filter(Boolean);
  const pilihanTerlihat = () => [...document.querySelectorAll(OPSI)].filter((o) => terlihat(o) && o.getAttribute('aria-disabled') !== 'true' && !PENANDA.test(o.textContent));
  const terbaik = (daftar, teks) => daftar.map((o) => [skor(o.textContent, teks), o]).sort((x, y) => y[0] - x[0])[0] || [0, null];

  // Daftar pilihan sering dimuat dari server setelah mengetik: tunggu sampai jumlah pilihan berhenti berubah.
  async function tungguOpsi(maks = 2400) {
    let sebelumnya = -1;
    for (let t = 0; t < maks; t += 200) {
      await jeda(200);
      const n = pilihanTerlihat().length;
      if (n > 0 && n === sebelumnya) return;
      sebelumnya = n;
    }
  }

  async function pilih(el, teks) {
    if (el.tagName === 'SELECT' && !/select2/.test(el.className)) {
      const [s, o] = (([...el.options].map((x) => [skor(x.text, teks), x]).sort((a, b) => b[0] - a[0]))[0]) || [0, null];
      if (!o || s < BATAS) return 'opsi tidak ada';
      el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const buka = el.tagName === 'SELECT' ? (el.nextElementSibling?.querySelector('.select2-selection') || el.nextElementSibling || el) : el;
    klik(buka); buka.focus?.();
    await jeda(300);
    const ketik = document.activeElement?.tagName === 'INPUT' ? document.activeElement : (el.tagName === 'INPUT' ? el : null);
    let kandidat = [];
    for (const q of ketik ? kueri(teks) : ['']) {
      if (ketik) isiTeks(ketik, q);
      await tungguOpsi();
      for (let ulang = 0; ulang < 2; ulang++) {   // bila belum cocok, beri waktu sebentar lagi sebelum mencoba kata kunci lain
        const daftar = pilihanTerlihat();
        const [s, o] = terbaik(daftar, teks);
        if (o && s >= BATAS) { klik(o); await jeda(300); return true; }
        if (daftar.length) kandidat = daftar;
        if (!ulang) await jeda(700);
      }
    }
    if (ketik) isiTeks(ketik, '');
    document.activeElement?.blur?.();
    const mirip = kandidat.slice(0, 3).map((o) => norm(o.textContent)).join(' | ');
    return 'tidak ada yang cocok, pilih manual' + (mirip ? ` (opsi terdekat: ${mirip})` : '');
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

  // Urutan sama dengan urutan kolom di Srikandi. Beberapa ejaan label disediakan karena tampilan bisa berbeda.
  const L_TUJUAN = ['Tujuan Utama (Internal / Eksternal Srikandi)', 'Utama (Internal / Eksternal Srikandi)'];
  const L_TEMBUSAN = ['Tembusan (Internal / Eksternal Srikandi)'];
  const TUNGGAL = {
    unit: ['Dikirimkan melalui', 'pilih'], jenis: ['Jenis Naskah', 'pilih'], sifat: ['Sifat Naskah', 'pilih'], kode: ['Klasifikasi', 'pilih'],
    nomor: ['Nomor Naskah', 'teks'], hal: ['Hal', 'teks'], ringkas: ['Isi Ringkas', 'teks'], ttd: ['Penandatangan', 'pilih'],
  };

  async function isiForm(p, lapor) {
    const tunggal = async (kunci, nilai) => {
      const [nama, cara] = TUNGGAL[kunci];
      if (!nilai) { lapor(nama, 'dilewati (data kosong di MODIG)'); return; }
      const label = cariLabel(nama), el = label && kontrolSetelah(label);
      if (!el) { lapor(nama, 'kolom tidak ditemukan'); return; }
      try { lapor(nama, cara === 'teks' ? (isiTeks(el, nilai), true) : await pilih(el, nilai)); } catch (e) { lapor(nama, 'galat: ' + e.message); }
    };
    const banyak = async (label, nama, daftar) => {
      if (!(daftar || []).length) { lapor(nama, 'dilewati (data kosong di MODIG)'); return; }
      const lb = cariLabel(label), el = lb && kontrolSetelah(lb);
      for (const t of daftar) {
        if (!el) { lapor(`${nama}: ${t}`, 'kolom tidak ditemukan'); continue; }
        try { lapor(`${nama}: ${t}`, await pilih(el, t)); } catch (e) { lapor(`${nama}: ${t}`, 'galat: ' + e.message); }
      }
    };
    await tunggal('unit', p.unit_kerja);
    await jeda(1200);                                   // pilihan unit bisa memuat ulang isian lain
    await tunggal('jenis', p.jenis);
    await tunggal('sifat', p.sifat);
    await tunggal('kode', p.kode);
    await tunggal('nomor', p.nomor);
    await tunggal('hal', p.hal);
    await tunggal('ringkas', p.ringkas);
    if (p.file) { lapor('File naskah', await pasangFile(p.file)); await jeda(1000); } else lapor('File naskah', 'dilewati (tanpa file)');
    await banyak(L_TUJUAN, 'Tujuan utama', p.tujuan);
    await banyak('Verifikator', 'Verifikator', p.verifikator);
    await tunggal('ttd', p.penandatangan);
    await banyak(L_TEMBUSAN, 'Tembusan', p.tembusan);
  }

  function diagnosa() {
    const daftar = [...Object.values(TUNGGAL).map((x) => x[0]), 'Verifikator', L_TUJUAN, L_TEMBUSAN, 'File naskah'];
    return daftar.map((n) => {
      const nama = [].concat(n)[0], l = cariLabel(n), k = l && kontrolSetelah(l, nama === 'File naskah' ? 'input[type=file]' : KONTROL);
      return { label: nama, labelDitemukan: !!l, kontrol: k ? `${k.tagName} role=${k.getAttribute('role')} class="${k.className}"` : null, html: k ? k.outerHTML.slice(0, 220) : null };
    });
  }

  // ---------- panel ----------
  // Tombol kecil "MODIG" selalu tampil di Srikandi. Data datang dari MODIG lewat jembatan otomatis atau ditempel manual (tanpa izin clipboard).
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const gaya = 'position:fixed;z-index:2147483647;font:13px Arial,sans-serif;';
  const pil = document.createElement('button');
  pil.id = 'modig-pil'; pil.textContent = 'MODIG';
  pil.style.cssText = gaya + 'right:16px;bottom:16px;background:#123a6b;color:#fff;border:2px solid #fff;border-radius:22px;padding:9px 16px;font-weight:700;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.35)';
  const panel = document.createElement('div');
  panel.id = 'modig-panel';
  panel.style.cssText = gaya + 'right:16px;bottom:64px;width:340px;max-height:80vh;overflow:auto;background:#fff;color:#111;border:2px solid #123a6b;border-radius:12px;padding:12px;box-shadow:0 8px 30px rgba(0,0,0,.3);display:none';
  document.documentElement.append(panel, pil);
  const tombol = 'padding:7px 10px;border-radius:8px;border:1px solid #999;background:#fff;cursor:pointer';
  let paket = null;

  // Rencana isian: yang kosong ditandai supaya jelas sebelum menekan tombol (mis. penandatangan belum terdeteksi di MODIG).
  const rencana = (p) => [['Dikirimkan melalui', p.unit_kerja], ['Jenis / Sifat', [p.jenis, p.sifat].filter(Boolean).join(' / ')], ['Klasifikasi', p.kode], ['Tujuan utama', (p.tujuan || []).join('; ')],
    ['Verifikator', (p.verifikator || []).join(', ')], ['Penandatangan', p.penandatangan], ['Tembusan', (p.tembusan || []).join('; ')]]
    .map(([k, v]) => `<div style="font-size:11px;${v ? '' : 'color:#b45309'}"><b>${k}:</b> ${v ? esc(v) : '⚠ kosong, periksa di MODIG'}</div>`).join('');

  function render() {
    panel.innerHTML = `<b>MODIG → Srikandi</b>
      ${paket ? `<div style="margin:6px 0;font-size:12px"><b>${esc(paket.nomor)}</b><br>${esc(paket.hal)}</div>${rencana(paket)}
        <div style="margin-top:8px"><button id="modig-isi" style="${tombol};background:#123a6b;color:#fff;border-color:#123a6b">Isi form sekarang</button>
        <button id="modig-hapus" style="${tombol}" title="Buang data ini">✕</button></div>`
      : '<div style="margin:6px 0;font-size:12px;color:#555">Belum ada data. Di MODIG buka menu <b>Isi Srikandi</b>, unggah file, lalu klik Kirim atau Salin data.</div>'}
      <textarea id="modig-tempel" placeholder="Atau tempel data dari MODIG di sini (Ctrl+V)" style="display:block;width:100%;height:46px;margin-top:8px;font:11px monospace"></textarea>
      <ul id="modig-log" style="margin:8px 0 0;padding-left:18px;max-height:220px;overflow:auto"></ul>
      <button id="modig-diag" style="${tombol};margin-top:6px;font-size:11px">Diagnosa</button>
      <div style="font-size:11px;color:#666;margin-top:6px">Periksa isian, lalu tekan Simpan sendiri.</div>`;
    const log = panel.querySelector('#modig-log');
    panel.querySelector('#modig-tempel').oninput = (e) => {
      try {
        const p = JSON.parse(e.target.value);
        if (!p || (!p.nomor && !p.hal)) return;
        paket = p; chrome.storage.local.set({ paket: p }); render();
      } catch { /* belum utuh / bukan data MODIG */ }
    };
    panel.querySelector('#modig-diag').onclick = () => {
      const json = JSON.stringify(diagnosa(), null, 1);
      log.innerHTML = `<textarea style="width:100%;height:150px;font:11px monospace">${esc(json)}</textarea>`;
      navigator.clipboard?.writeText(json).catch(() => {});
    };
    if (!paket) return;
    panel.querySelector('#modig-hapus').onclick = () => chrome.storage.local.remove('paket', () => { paket = null; render(); });
    panel.querySelector('#modig-isi').onclick = async (e) => {
      e.target.disabled = true; log.innerHTML = '';
      await isiForm(paket, (nama, hasil) => { log.insertAdjacentHTML('beforeend', `<li style="color:${hasil === true ? '#15803d' : '#b45309'}">${hasil === true ? '✓' : '⚠'} ${esc(nama)}${hasil === true ? '' : ': ' + esc(hasil)}</li>`); });
      e.target.disabled = false;
    };
  }
  pil.onclick = () => { const buka = panel.style.display === 'none'; panel.style.display = buka ? 'block' : 'none'; if (buka) render(); };
  // Data baru dari jembatan MODIG (tab lain) langsung muncul tanpa muat ulang.
  chrome.storage.onChanged?.addListener((c) => { if (c.paket) { paket = c.paket.newValue || null; if (panel.style.display !== 'none') render(); } });
  chrome.storage.local.get('paket', (r) => { paket = r.paket || null; if (paket) { panel.style.display = 'block'; render(); } });
})();
