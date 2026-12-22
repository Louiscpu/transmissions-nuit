// Garde uniquement les fichiers du programme pour marcher sans réseau. Aucune transmission ne passe ici.
const CACHE = 'transmissions-v6';
const FICHIERS = ['./', 'index.html', 'app.css', 'app.js', 'tri.js', 'phrases.js', 'coffre.js', 'pdf.js', 'dictee.js', 'envoi.js', 'manifest.webmanifest', 'icone-180.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('transmissions-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
self.addEventListener('message', e => { if (e.data === 'installer') self.skipWaiting(); });
