const CACHE_NAME = 'finite-fea-v7';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './backgrounds/alpine-backdrop.jpg',
  './backgrounds/harbor-backdrop.jpg',
  './textures/cliff-rock.jpg',
  './textures/concrete.jpg',
  './textures/pine-1.png',
  './textures/pine-2.png',
  './sprites/car-body.png',
  './sprites/car-wheel.png',
  './sprites/pickup-body.png',
  './sprites/pickup-wheel.png',
  './sprites/ambulance-body.png',
  './sprites/ambulance-wheel.png',
  './sprites/bus-body.png',
  './sprites/bus-wheel.png',
  './sprites/fire-truck-body.png',
  './sprites/fire-truck-wheel.png',
  './sprites/dump-truck-body.png',
  './sprites/dump-truck-wheel.png',
  './sprites/mixer-body.png',
  './sprites/mixer-wheel.png',
  './sprites/semi-body.png',
  './sprites/semi-wheel.png',
  './sprites/crane-body.png',
  './sprites/crane-wheel.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then((res) => res || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
