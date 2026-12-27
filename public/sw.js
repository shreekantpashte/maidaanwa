// A friendly page when there is no internet, and the scoring page, so a match can go on without signal. Bids and scores are never stored here.
const STORE = 'offline-2', SCORE = '/organiser/score/';                       // the scoring page fills the store 'score' by itself
self.addEventListener('install', (e) => { e.waitUntil(caches.open(STORE).then((c) => c.addAll(['/offline/', '/app-192.png']))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== STORE && x !== 'score').map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') return e.respondWith(u.pathname === SCORE ? score(e.request) : fetch(e.request).catch(() => caches.match('/offline/')));
  if (u.pathname.startsWith('/_astro/')) return e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));      // a new version has a new name
  if (/\.(webp|png)$/.test(u.pathname)) e.respondWith(fetch(e.request).catch(async () => (await caches.match(e.request)) || Response.error()));
});
/** The newest page, or the stored one when there is no answer in 4 seconds. */
async function score(req) {
  const old = await caches.match(SCORE), get = fetch(req);
  if (!old) return get.catch(() => caches.match('/offline/'));
  return Promise.race([get.catch(() => old), new Promise((ok) => setTimeout(ok, 4000, old))]);
}
