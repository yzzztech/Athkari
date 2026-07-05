/* أذكاري — Service Worker
   static: cache-first · APIs خارجية: network-first مع رجوع للكاش */

const CACHE = 'athkari-v3.0.2'; // ⚠️ حدّث الرقم مع كل نشر يغيّر الأصول

const ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'css/style.css',
  'js/data.js',
  'js/streak.js',
  'js/smart.js',
  'js/prayer-times.js',
  'js/cards.js',
  'js/home.js',
  'js/notify.js',
  'js/app.js',
  'assets/icon-192.png',
  'assets/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== CACHE + '-api').map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    // أصولنا: كاش أولاً
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
  } else {
    // خطوط Google و APIs: شبكة أولاً مع رجوع للكاش
    e.respondWith(
      fetch(e.request)
        .then(res => {
          // لا نكاشي ردود الخطأ (404/500) — الـ opaque مسموح (خطوط Google عبر <link> بدون CORS)
          if (res.ok || res.type === 'opaque') {
            const copy = res.clone();
            caches.open(CACHE + '-api').then(c => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request))
    );
  }
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(list => list.length ? list[0].focus() : clients.openWindow('./'))
  );
});
