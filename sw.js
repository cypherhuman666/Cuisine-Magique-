// Service worker : coque de l'application précachée, puis « cache d'abord, mise à jour en arrière-plan ».
// Incrémenter VERSION à chaque publication pour renouveler le cache.
const VERSION = 'cm-v1';
const COQUE = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/app.js', 'js/data.js', 'js/db.js', 'js/demarrage.js', 'js/etat.js', 'js/moteur-sqljs.js', 'js/persistance.js',
  'js/ia-photo.js', 'js/reglages-ia.js', 'js/openfoodfacts.js', 'js/rules.js', 'js/ui.js', 'js/uuid.js', 'js/vue-cuisine.js', 'js/vue-inventaire.js', 'js/vue-profil.js', 'js/vue-recettes.js', 'js/vue-photo.js', 'js/vue-scan.js',
  'migrations/001_referentiels.sql', 'migrations/002_recettes.sql', 'migrations/003_inventaire.sql', 'migrations/004_cuisine.sql',
  'data/ingredients-base.json', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'vendor/sql-wasm.js', 'vendor/sql-wasm.wasm',
];

self.addEventListener('install', (e) => {
  // allSettled : l'absence de vendor/ (non copié) ne doit pas empêcher l'installation.
  e.waitUntil(caches.open(VERSION).then((c) => Promise.allSettled(COQUE.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const memeOrigine = url.origin === location.origin;
  const cdn = url.origin === 'https://cdn.jsdelivr.net';
  if (!memeOrigine && !cdn) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const trouve = await cache.match(req, { ignoreSearch: true });
    const reseau = fetch(req).then((r) => { if (r.ok) cache.put(req, r.clone()); return r; }).catch(() => null);
    if (trouve) { e.waitUntil(reseau); return trouve; }
    const r = await reseau;
    if (r) return r;
    if (req.mode === 'navigate') return (await cache.match('index.html')) ?? Response.error();
    return Response.error();
  })());
});
