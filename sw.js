// Service worker Finance Advisor: membuat halaman bisa di-install dan tetap terbuka tanpa internet.
// - Halaman (index.html): ambil dari jaringan dulu; bila offline, pakai salinan terakhir.
// - File ber-penanda versi (app.js?v=…, style.css?v=…, modul src/…?v=…): isinya tidak pernah berubah untuk
//   penanda yang sama (lihat scripts/cache-bust.js), jadi diambil dari cache dulu.
// - File lain tanpa penanda versi (manifest, ikon): jaringan dulu, cache bila offline, agar perubahan logo langsung terlihat.
// - pdf.js (vendor/): cache dulu, karena besar dan tidak pernah berubah.
// - Data harga/fundamental (raw.githubusercontent.com): jaringan dulu, cache bila offline.
// Laporan yang diunggah tidak lewat sini; disimpan di IndexedDB browser (src/ui/saved-files.js).
const SHELL = 'fa-shell-v3';
const DATA = 'fa-data-v1';
const STATIC = ['./', 'manifest.webmanifest', 'assets/logo.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png'];

/** URL ber-versi yang dirujuk index.html: style.css, app.js, dan isi import map. */
function versionedUrls(html) {
  return [...new Set([...html.matchAll(/["'](\.?\/?[\w./-]+\.(?:js|css)\?v=[0-9a-f]+)["']/g)].map((m) => new URL(m[1], self.registration.scope).href))];
}

async function cacheShell(html) {
  const cache = await caches.open(SHELL);
  const urls = versionedUrls(html);
  await Promise.all(urls.map((u) => cache.match(u).then((hit) => hit || cache.add(u).catch(() => {}))));
  // Buang versi lama yang tidak dirujuk lagi.
  const keep = new Set(urls);
  for (const req of await cache.keys()) if (/\?v=/.test(req.url) && !keep.has(req.url)) await cache.delete(req);
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await cache.addAll(STATIC);
      const res = await cache.match('./');
      if (res) await cacheShell(await res.text());
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== SHELL && k !== DATA) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);

  if (req.mode === 'navigate' && url.origin === scope.origin) {
    e.respondWith(
      (async () => {
        try {
          // no-cache: selalu tanya server (ETag), jangan pakai salinan cache HTTP browser yang bisa berumur ±10 menit.
          const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
          if (res.ok) {
            const copy = res.clone();
            e.waitUntil(
              (async () => {
                const cache = await caches.open(SHELL);
                await cache.put('./', copy.clone());
                await cacheShell(await copy.text());
              })(),
            );
          }
          return res;
        } catch {
          return (await caches.match('./', { ignoreSearch: true })) || Response.error();
        }
      })(),
    );
    return;
  }

  if (url.origin === scope.origin) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(SHELL);
        const fixed = url.searchParams.has('v') || url.pathname.includes('/vendor/');
        if (fixed) {
          const hit = await cache.match(req);
          if (hit) return hit;
          const res = await fetch(req);
          if (res.ok) e.waitUntil(cache.put(req, res.clone()));
          return res;
        }
        try {
          const res = await fetch(req, { cache: 'no-cache' });
          if (res.ok && (url.pathname.includes('/assets/') || url.pathname.endsWith('.webmanifest'))) e.waitUntil(cache.put(req, res.clone()));
          return res;
        } catch {
          return (await cache.match(req, { ignoreSearch: true })) || Response.error();
        }
      })(),
    );
    return;
  }

  if (url.hostname === 'raw.githubusercontent.com') {
    e.respondWith(
      (async () => {
        const cache = await caches.open(DATA);
        const key = url.origin + url.pathname; // tanpa ?t=… agar satu file = satu salinan
        try {
          const res = await fetch(req);
          if (res.ok) e.waitUntil(cache.put(key, res.clone()));
          return res;
        } catch {
          return (await cache.match(key)) || Response.error();
        }
      })(),
    );
  }
});
