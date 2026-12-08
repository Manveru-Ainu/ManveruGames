/* Manveru Games - service worker: permite jugar sin internet.
   Guarda este juego en el dispositivo la primera vez que se abre con conexión.
   Estrategia: la página usa la red primero (para recibir actualizaciones) y, si no hay
   internet, la copia guardada. Librerías y tipografías se sirven desde la copia guardada. */
const CACHE  = 'mg-hub-v1';            /* sube el número (v2, v3...) cuando cambies el juego */
const PAGES  = ['./', './index.html'];                 /* obligatorio: si no se puede guardar, no se instala */
const EXTRA  = ['./manifest.json', './icon-192.png', './icon-512.png'];                 /* opcional: librerías y recursos externos */
const FONTCSS = [];              /* hojas de Google Fonts (se guardan también sus archivos) */
const HOSTS  = ['fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com', 'cdnjs.cloudflare.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(PAGES);
    await Promise.all(EXTRA.map((u) => c.add(u).catch(() => {})));
    for (const u of FONTCSS) {
      try {
        const r = await fetch(u);
        const css = await r.clone().text();
        await c.put(u, r);
        const files = [...css.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]);
        await Promise.all(files.map((f) => c.add(f).catch(() => {})));
      } catch (_) { /* sin tipografías de Google: se usa la del sistema */ }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mg-hub-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function withTimeout(p, ms) {
  return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('timeout')), ms); p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); }); });
}

async function networkFirst(req) {
  const c = await caches.open(CACHE);
  try {
    const r = await withTimeout(fetch(req), 4000);
    if (r && r.ok) c.put(req, r.clone());
    return r;
  } catch (_) {
    return (await c.match(req, { ignoreSearch: true })) || (await c.match('./index.html')) || Response.error();
  }
}

async function staleWhileRevalidate(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req, { ignoreVary: true });
  const net = fetch(req).then((r) => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => null);
  return hit || (await net) || Response.error();
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return;
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !HOSTS.includes(url.hostname)) return;   /* Firebase y demás: red normal */
  e.respondWith(req.mode === 'navigate' ? networkFirst(req) : staleWhileRevalidate(req));
});
