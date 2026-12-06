const C = 'orbital-v8';
const FILES = ['./', 'index.html', 'css/style.css', 'js/game.js', 'js/data.js', 'js/sim.js', 'js/render.js', 'icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k))))); self.clients.claim(); });
// network first, and always ask the server (never the browser's HTTP cache), so new versions show up straight away
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const url = new URL(e.request.url); url.search = '';
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(url.href, cp)); } return r; }).catch(() => caches.match(url.href).then(m => m || caches.match('./'))));
});
