// App-shell cache so the register opens with no network. API calls are never cached.
const CACHE = 'saarthi-v1';
const SHELL = [
  './', './index.html', './styles.css', './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png',
  './config/app-config.js', './config/danger-rules.json', './config/lexicon.json',
  './js/app.js', './js/i18n.js', './js/roster.js', './js/tts.js', './js/recorder.js', './js/stt.js', './js/extract.js',
  './js/extract-local.js', './js/fuzzy.js', './js/numbers.js', './js/danger.js', './js/db.js', './js/vault.js', './js/sync.js', './js/export.js',
];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/') || url.origin !== location.origin) return;
  // Network first (so config edits show up), cache fallback when offline.
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
