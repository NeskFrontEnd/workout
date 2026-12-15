/* Service Worker для PWA «Персональний тренер» */
const CACHE_NAME = 'pt-pwa-2026121520073';

const CORE_ASSETS = [
  './',
  './index.html',
  './sessions.html',
  './workout.html',
  './plan.html',
  './progress.html',
  './achievements.html',
  './manifest.webmanifest',
  './assets/theme.css',
  './assets/tailwind-config.js',
  './assets/data-snapshot.js',
  './assets/pwa.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    // Зовнішні ресурси (шрифти / CDN): stale-while-revalidate
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const fetched = fetch(req).then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => cached);
        return cached || fetched;
      })
    );
    return;
  }

  // Локальні HTML / JS / CSS: завжди Network-First (свіжі дані після деплою + офлайн фолбек)
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, clone);
            // Також кешуємо без query string (?v=...), щоб офлайн-фолбек завжди спрацював
            if (url.search) {
              const cleanUrl = new URL(req.url);
              cleanUrl.search = '';
              cache.put(cleanUrl.toString(), res.clone());
            }
          });
        }
        return res;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const exact = await cache.match(req);
        if (exact) return exact;
        if (url.search) {
          const cleanUrl = new URL(req.url);
          cleanUrl.search = '';
          const clean = await cache.match(cleanUrl.toString());
          if (clean) return clean;
        }
        if (req.mode === 'navigate') {
          return cache.match('./index.html');
        }
        return new Response('Офлайн', { status: 503, statusText: 'Offline' });
      })
  );
});
