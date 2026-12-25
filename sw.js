/* أذكاري — Service Worker
   static: cache-first · APIs خارجية: network-first مع رجوع للكاش */

const CACHE = 'athkari-v3.5.0'; // ⚠️ حدّث الرقم مع كل نشر يغيّر الأصول

const API_CACHE = 'athkari-api'; // ثابت الاسم: ما فتحه المستخدم من المصحف يبقى بعد التحديثات

const ASSETS = [
  './',
  'manifest.json',
  'css/fonts.css',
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
  'assets/icon-maskable-512.png',
  'assets/fonts/naskh-400.woff2',
  'assets/fonts/naskh-600.woff2',
  'assets/fonts/naskh-700.woff2',
  'assets/fonts/plex-400.woff2',
  'assets/fonts/plex-500.woff2',
  'assets/fonts/plex-600.woff2',
  'assets/fonts/plex-latin-400.woff2',
  'assets/fonts/plex-latin-500.woff2',
  'assets/fonts/plex-latin-600.woff2',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ASSETS.map(async u => {
        // ?v= يتجاوز كاش Cloudflare: قد يقدّم ملفاً قديماً لحظات بعد النشر فيُثبَّت مع النسخة الجديدة
        const res = await fetch(`${u}?v=${CACHE}`, { cache: 'reload' });
        if (!res.ok || res.redirected) throw new Error(`تعذّر تحميل ${u}`);
        await c.put(u, res);
      })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== API_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    // أصولنا: كاش أولاً (وفتح الصفحة برابط فيه ?utm=... يعمل بلا إنترنت أيضاً)
    e.respondWith(
      caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' }).then(hit => hit || fetch(e.request).catch(async err => {
        // /index.html يحوّله الخادم إلى / — بلا إنترنت نقدّم الصفحة الرئيسية
        if (e.request.mode === 'navigate') return caches.match('./');
        throw err;
      }))
    );
  } else {
    // APIs (المصحف وأوقات الصلاة): شبكة أولاً مع رجوع للكاش
    e.respondWith(
      fetch(e.request)
        .then(res => {
          if (res.ok) { // لا نكاشي ردود الخطأ
            const copy = res.clone();
            caches.open(API_CACHE).then(c => c.put(e.request, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(e.request)) || Response.error())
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
