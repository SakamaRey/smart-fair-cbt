// Menyimpan halaman aplikasi supaya bisa dibuka lagi saat sinyal putus.
// Hanya aktif di HTTPS atau localhost. Data /api tidak pernah disimpan di sini.
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';

const CACHE = `cbt-${version}`;
const url = (path) => new URL(path, self.registration.scope).href;
const FILES = [url('./'), ...[...immutable, ...assets].map((f) => url(f.path.replace(/^\//, '')))];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin || pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    // Wi-Fi yang macet tidak pernah "gagal", jadi diberi batas waktu.
    event.respondWith(fetch(request, { signal: AbortSignal.timeout(4000) }).catch(() => caches.match(url('./'))));
  } else {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
  }
});
