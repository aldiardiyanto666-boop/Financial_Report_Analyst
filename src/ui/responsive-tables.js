// Tabel lebar menjadi kartu bertumpuk di layar HP (lihat style.css, "table.stack").
// Setiap sel diberi data-label dari judul kolomnya, jadi di HP tampil "P/E  7,61x" per baris tanpa geser ke samping.
// Berlaku untuk tabel di dalam .tablewrap yang punya judul kolom (thead) minimal 3 kolom, kecuali tabel Bandingkan
// (kolomnya saham, jadi tetap digeser ke samping dengan kolom pertama menempel).

export function labelTable(table) {
  if (table.classList.contains('cmp-table')) return;
  const heads = [...(table.tHead?.rows[0]?.cells || [])].map((th) => th.textContent.trim());
  if (heads.length < 3) return;
  table.classList.add('stack');
  for (const tr of table.tBodies[0]?.rows || []) {
    [...tr.cells].forEach((td, i) => {
      if (td.colSpan > 1) return;
      if (td.dataset.label == null) td.dataset.label = heads[i] || '';
    });
  }
}

export function labelTables(root = document) {
  for (const t of root.querySelectorAll('.tablewrap > table')) labelTable(t);
}

/** Beri label otomatis setiap kali isi halaman digambar ulang. */
export function watchTables(root = document.body) {
  let pending = false;
  const run = () => {
    pending = false;
    labelTables(root);
  };
  new MutationObserver(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(run);
  }).observe(root, { childList: true, subtree: true });
  labelTables(root);
}
