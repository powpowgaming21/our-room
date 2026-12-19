// Service worker: opens the app instantly from cache (then refreshes it in the background),
// shows push notifications, and never caches anything private (live connection, photos, voice notes).
const CACHE = 'our-room-v25';
const STICKERS = ['love-you', 'miss-you', 'hug', 'kiss', 'heart-eyes', 'big-heart', 'good-morning', 'good-night', 'thinking-of-you', 'coffee', 'sorry', 'yay', 'hmph', 'call-me', 'counting-days', 'lol'];
const SHELL = ['/', '/tz.js', '/animals.js', '/chars.js', '/chars3d.js', '/app.js', '/style.css', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', ...STICKERS.map((k) => '/stickers/' + k + '.svg')];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const tell = (msg) => self.clients.matchAll({ type: 'window' }).then((cs) => cs.forEach((c) => c.postMessage(msg)));
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname === '/ws' || url.pathname === '/healthz' || url.pathname.startsWith('/api/')) return;
  const key = req.mode === 'navigate' ? '/' : url.pathname;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(key);
    const fresh = fetch(req.mode === 'navigate' ? '/' : req, { cache: 'no-cache' }).then((res) => {
      if (res.ok && res.status === 200) {
        const changed = cached && cached.headers.get('ETag') && res.headers.get('ETag') && cached.headers.get('ETag') !== res.headers.get('ETag');
        cache.put(key, res.clone());
        if (changed && SHELL.includes(key)) tell({ t: 'update' });
      }
      return res;
    });
    if (cached) { e.waitUntil(fresh.catch(() => {})); return cached; } // instant, even while the server is still waking up
    return fresh.catch(() => cache.match('/'));
  }));
});
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Our Room 💞', {
    body: d.body || '', tag: d.tag || 'our-room', renotify: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png',
    data: { url: d.url || '/' }, vibrate: [60, 40, 60],
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => new URL(x.url).origin === location.origin);
    if (c) { c.postMessage({ t: 'open', url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
