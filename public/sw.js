// Other games share this address, so only our own old files are cleared.
// Everything big is kept after the first visit, so later rounds start fast and work offline.
const CACHE = 'shoot-or-die-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('shoot-or-die-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/relay')) return;
  const keep = async (r) => { if (r.ok) (await caches.open(CACHE)).put(e.request, r.clone()); return r; };
  // Pages come fresh when online; files with hashed or fixed names come from the cache.
  e.respondWith(e.request.mode === 'navigate'
    ? fetch(e.request).then(keep).catch(() => caches.match(e.request, { ignoreSearch: true }))
    : caches.match(e.request).then((hit) => hit ?? fetch(e.request).then(keep)));
});
