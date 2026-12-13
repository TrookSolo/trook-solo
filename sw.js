const CACHE='trook-turkey-pro-atlas-v16-5';
const scope = new URL(self.registration.scope);
const prefix = 'trook-path-' + scope.pathname + '-';
const key = prefix + CACHE;
const files = ['./', 'index.html', 'style.css', 'leaflet.js', 'leaflet.css', 'guide.css?v=16', 'turkey.css?v=16', 'data.js?v=16', 'guide.js?v=16', 'companion.js?v=16', 'routes.js?v=16', 'app.js?v=16', 'photos.js?v=16', 'photos-local.js?v=16', 'photos-local.json', 'app.webmanifest', 'icon192.png', 'icon512.png', 'mark.svg', 'directory.html', 'photo-credits.html', 'photo-review.html', 'sources.html'];
async function install() {
  const c = await caches.open(key);
  await c.addAll(files.map(p => new Request(new URL(p, scope), {
    cache: 'reload'
  })));
  const photos = Object.values(await (await c.match('photos-local.json')).json());
  // Never block the guide if the browser only has enough storage for part of the gallery.
  for (let i = 0; i < photos.length; i += 10) await Promise.allSettled(photos.slice(i, i + 10).map(p => c.add(p)));
  await self.skipWaiting()
}
self.addEventListener('install', e => e.waitUntil(install()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys())
    if (k.startsWith(prefix) && k !== key) await caches.delete(k);
  await self.clients.claim()
})()));
self.addEventListener('fetch', e => {
  let req = e.request,
    u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(key);
    const hit = await c.match(req, {
      ignoreSearch: req.mode === 'navigate'
    });
    if (hit) return hit;
    try {
      const r = await fetch(req);
      if (r.ok && u.pathname.includes('/photos/')) try {
        await c.put(req, r.clone())
      } catch {}
      return r
    } catch {
      return req.mode === 'navigate' ? (await c.match('index.html') || Response.error()) : Response.error()
    }
  })())
});
