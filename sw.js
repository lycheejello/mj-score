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
  './js/scoring.js',
  './js/app.js',
  './js/install.js',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './data/scoring.csv',
  './data/scoring-en.csv'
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
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  const network = fetch(req, { cache: 'no-cache' }).then(res => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  });
  const timeout = new Promise((_, reject) => setTimeout(reject, NETWORK_TIMEOUT_MS));

  // Slow or offline: use the cached copy if there is one, else keep waiting
  e.respondWith(
    Promise.race([network, timeout]).catch(() =>
      caches.match(req).then(cached => cached || network)
    )
  );
});
