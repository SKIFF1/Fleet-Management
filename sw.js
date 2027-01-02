const CACHE = 'asset-register-v100';
const FILES = ['./', './style.css', './app.js', './fleet.js', './dayplan.js', './xlsx.core.min.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];

// A response that came through a redirect cannot be served to a page navigation.
// Rebuild it as a plain response so the installed app can launch from cache.
async function clean(res) {
  if (!res || !res.redirected) return res;
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(FILES.map(async f => {
      try { const r = await fetch(f, { cache: 'reload' }); if (r.ok) await c.put(f === './' ? './' : f, await clean(r)); } catch (err) { /* skip */ }
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Page loads: always answer with the cached app shell, refresh it in the background.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const cached = await c.match('./');
      const update = fetch('./').then(async r => { if (r.ok) await c.put('./', await clean(r)); return r; }).catch(() => null);
      if (cached) { e.waitUntil(update); return cached; }
      const r = await update;
      return r ? clean(r) : new Response('Offline. Open the app once with a connection to finish installing.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    })());
    return;
  }

  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if (hit) return hit;
    try {
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone());
      return r;
    } catch (err) {
      return new Response('', { status: 504 });
    }
  })());
});
