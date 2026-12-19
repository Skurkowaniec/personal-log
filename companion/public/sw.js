// Caches only the app itself so it opens offline. Journal data is never cached.
const CACHE = 'plc-v2';
const ROOT = new URL('./', self.location).href;
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll([ROOT, ROOT + 'manifest.webmanifest', ROOT + 'icon-192.png'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(ROOT, c)); return r; }).catch(() => caches.match(ROOT)));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })));
});
