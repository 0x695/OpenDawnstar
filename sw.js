// OpenDawnstar service worker. Cache-first over the precache list in
// sw-manifest.json (written by tools/make-precache.mjs). The cache name carries
// the version hash from that file, so a changed build gets a fresh cache.
const PREFIX = 'opendawnstar-';
const MANIFEST = 'sw-manifest.json';

function url(path) {
  return new URL(path, self.registration.scope);
}

async function readManifest() {
  const res = await fetch(new Request(url(MANIFEST), { cache: 'reload' }));
  if (!res.ok) throw new Error(`${MANIFEST} HTTP ${res.status}`);
  return res.json();
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const { version, files } = await readManifest();
    const cache = await caches.open(PREFIX + version);
    await cache.addAll(files.map((f) => new Request(url(f), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Only drop old caches once the new version is known; offline, keep them.
    let version = null;
    try {
      version = (await readManifest()).version;
    } catch {
      version = null;
    }
    if (version) {
      for (const key of await caches.keys()) {
        if (key.startsWith(PREFIX) && key !== PREFIX + version) await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});

async function openCache() {
  const key = (await caches.keys()).find((k) => k.startsWith(PREFIX));
  return key ? caches.open(key) : null;
}

async function cacheFirst(request) {
  const url_ = new URL(request.url);
  // A directory URL means its index page.
  const lookup = url_.pathname.endsWith('/')
    ? new Request(new URL('index.html', url_))
    : request;
  const cache = await openCache();
  const hit = cache && (await cache.match(lookup, { ignoreSearch: true }));
  if (hit) return hit;

  try {
    const res = await fetch(request);
    if (res.ok && cache) cache.put(request, res.clone());
    return res;
  } catch (err) {
    // Offline and not cached: send a page request to the game's start page.
    if (request.mode === 'navigate' && cache) {
      const fallback = await cache.match(new Request(url('index.html')), { ignoreSearch: true });
      if (fallback) return fallback;
    }
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(cacheFirst(event.request));
});
