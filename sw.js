importScripts('./js/version.js');
const CACHE = 'mj-score-' + APP_VERSION;
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/version.js',
  './js/tiles.js',
  './js/csv-parser.js',
  './js/hand-text.js',
  './js/arrange.js',
  './js/scoring.js',
  './js/app.js',
  './js/install.js',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './data/scoring.csv'
];

self.addEventListener('install', e => {
  // cache: 'reload' skips the HTTP cache, which may hold files up to 4h old
  const fresh = ASSETS.map(url => new Request(url, { cache: 'reload' }));
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(fresh)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network first, with the cache as the offline fallback.
//
// This used to be cache first, which pinned a phone to whatever build it first
// installed. A browser only replaces a service worker when sw.js itself changes,
// and the version lives in version.js, so this file stayed byte-identical across
// releases and iOS kept serving a months-old build. Going to the network first
// means a release reaches every phone on its next load, whether or not the
// worker updates.
//
// One page load must not mix two versions: a new index.html with an old app.js,
// or the reverse, can break every button. So only the page itself races the
// timeout. When the page comes from the cache, the rest of that load comes from
// the cache too. Otherwise the rest waits for the network, and falls back to
// the cache only when the network fails.
const NETWORK_TIMEOUT_MS = 3000;
const cachedLoads = new Set();  // ids of pages that were served from the cache

function fromNetwork(req, keep = () => true) {
  return fetch(req, { cache: 'no-cache' }).then(res => {
    if (res.ok && keep()) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // A page that arrives after the cached copy was served is not stored:
    // it would sit in the cache beside the older files that load used
    let servedCache = false;
    const network = fromNetwork(req, () => !servedCache);
    const timeout = new Promise((_, reject) => setTimeout(reject, NETWORK_TIMEOUT_MS));
    e.respondWith(
      Promise.race([network, timeout]).catch(() =>
        caches.match(req).then(cached => {
          if (!cached) return network;
          servedCache = true;
          if (e.resultingClientId) cachedLoads.add(e.resultingClientId);
          return cached;
        })
      )
    );
    return;
  }

  if (cachedLoads.has(e.clientId)) {
    e.respondWith(caches.match(req).then(cached => cached || fromNetwork(req)));
    return;
  }
  e.respondWith(
    fromNetwork(req).catch(() => caches.match(req).then(cached => cached || Response.error()))
  );
});
