// Cache only the public app shell. Never cache imports, URL parameters or arbitrary requests.
const scope = self.registration.scope;
const key = 'fold-studio:' + scope + ':';
const version = key + 'b4d61714801b7ec73b';
const files = ['index.html', 'manifest.webmanifest', 'fold-192.png', 'fold-512.png'];
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const store = await caches.open(version);
      await store.addAll(
        files.map((name) => new Request(new URL(name, scope), { cache: 'reload', credentials: 'omit' })),
      );
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(key) && name !== version) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const url = new URL(request.url);
  const path = url.pathname.slice(new URL(scope).pathname.length) || 'index.html';
  if (!files.includes(path)) return;
  event.respondWith(
    (async () => {
      const cached = async () => (await caches.open(version)).match(new URL(path, scope).href);
      try {
        const response = await fetch(request);
        if (response.ok || response.status < 500) return response;
        return (await cached()) || response;
      } catch {
        return (await cached()) || Response.error();
      }
    })(),
  );
});
