// OpenDawnstar service worker. Cache-first over the precache list in
// sw-manifest.json. tools/make-precache.mjs writes that list and stamps VERSION
// below: browsers only reinstall a worker whose own bytes changed, so without
// the stamp a new build would never reach returning players.
const VERSION = 'd6d25f0f641b';
const PREFIX = 'opendawnstar-';
const CACHE = PREFIX + VERSION;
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
    // Mid-deploy the list can belong to another build. Failing keeps the old
    // worker, and the browser tries again on a later visit.
    if (version !== VERSION) throw new Error(`${MANIFEST} is ${version}, worker is ${VERSION}`);
    const cache = await caches.open(CACHE);
    await cache.addAll(files.map((f) => new Request(url(f), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Activation follows a complete install, so the older caches can go.
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function cacheFirst(request) {
  const url_ = new URL(request.url);
  // A directory URL means its index page.
  const lookup = url_.pathname.endsWith('/')
    ? new Request(new URL('index.html', url_))
    : request;
  const cache = await caches.open(CACHE);
  const hit = await cache.match(lookup, { ignoreSearch: true });
  if (hit) return hit;

  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (err) {
    // Offline and not cached: send a page request to the game's start page.
    if (request.mode === 'navigate') {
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
