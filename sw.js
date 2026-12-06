const CACHE = 'drink-picker-shell-v1';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './data/drinks.js',
  './lib/picker.js',
  './favicon.svg',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
];

const shellURLs = new Set(
  SHELL.map((path) => new URL(path, self.registration.scope).href)
);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('drink-picker-shell-') && key !== CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const normalized = new URL(url.href);
  normalized.hash = '';
  normalized.search = '';

  const rootUrl = new URL('./', self.registration.scope).href;
  const indexUrl = new URL('./index.html', self.registration.scope).href;
  const isAppNavigation =
    event.request.mode === 'navigate' &&
    (normalized.href === rootUrl || normalized.href === indexUrl);

  if (!isAppNavigation && !shellURLs.has(normalized.href)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cacheKey = isAppNavigation ? indexUrl : normalized.href;
      try {
        const response = await fetch(event.request);
        if (response.ok) {
          const contentType = response.headers.get('content-type') || '';
          if (!isAppNavigation || contentType.includes('text/html')) {
            await cache.put(cacheKey, response.clone());
          }
          return response;
        }
        return (await cache.match(cacheKey)) || response;
      } catch {
        return (
          (await cache.match(cacheKey)) ||
          (isAppNavigation ? await cache.match(rootUrl) : null) ||
          Response.error()
        );
      }
    })()
  );
});
