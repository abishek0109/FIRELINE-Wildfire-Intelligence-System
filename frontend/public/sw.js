/* FIRELINE Offline-First Service Worker (v5-hybrid)
 * Caches app shell & static assets for dead-zone field operations.
 * Caches optional online map tiles opportunistically without failing offline.
 */
const SHELL_CACHE = 'fireline-shell-v5';
const TILE_CACHE = 'fireline-tiles-v5';
const MAX_CACHED_TILES = 300;

const BASE_URL = self.registration.scope;
const INDEX_URL = new URL('./index.html', BASE_URL).href;
const SHELL_ASSETS = [
  BASE_URL,
  INDEX_URL,
  new URL('./manifest.json', BASE_URL).href,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== TILE_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

async function trimTileCache() {
  const cache = await caches.open(TILE_CACHE);
  const keys = await cache.keys();
  if (keys.length > MAX_CACHED_TILES) {
    const excess = keys.length - MAX_CACHED_TILES;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept API or WebSocket calls — those are managed by SyncEngine + IndexedDB
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/')) {
    return;
  }

  // Optional online map tiles: cache-first with network fallback
  if (url.hostname.includes('basemaps.cartocdn.com') || url.hostname.includes('tile.openstreetmap.org')) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const fresh = await fetch(req);
          if (fresh.ok) {
            cache.put(req, fresh.clone());
            trimTileCache();
          }
          return fresh;
        } catch {
          return cached || new Response('', { status: 503, statusText: 'Tile unavailable offline' });
        }
      })
    );
    return;
  }

  // Same-origin app shell & assets: network-first for HTML, cache-first for hashed bundles
  if (url.origin === self.location.origin && url.href.startsWith(BASE_URL)) {
    if (req.mode === 'navigate' || url.pathname.endsWith('.html')) {
      event.respondWith(
        fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => caches.match(INDEX_URL))
      );
      return;
    }

    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok && (url.pathname.includes('/assets/') || url.pathname.endsWith('.json'))) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        });
      })
    );
  }
});
