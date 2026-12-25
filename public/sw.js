// Only one job: a friendly page when there is no internet. Nothing else is stored, so bids, scores and new versions are never old.
const STORE = 'offline-1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(STORE).then((c) => c.addAll(['/offline/', '/app-192.png']))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== STORE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline/'))); });
