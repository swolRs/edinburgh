/* Keeps the app itself on the phone so it opens with no signal. Map data is saved separately by app.js. */
const SHELL = 'edinburgh-app-1';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'maplibre-gl.js', 'maplibre-gl.css', 'font-400.woff2', 'font-600.woff2', 'font-700.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  ...['Regular', 'Bold', 'Italic'].flatMap((f) => ['0-255', '256-511', '8192-8447'].map((r) => `glyph-Noto_Sans_${f}-${r}.pbf`))];
self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('edinburgh-app-') && n !== SHELL).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(SHELL).then(async (c) => {
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }
    catch { return (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? c.match('./') : Response.error()); }
  }));
});
