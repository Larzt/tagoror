// Only the app's own files, to open it without a connection. Anything else, and
// Google above all, goes to the network without passing through here.
const PREFIX = 'tagoror-app-';
const CACHE = PREFIX + 'f2e00f993188';
const ENTRY = 'assets/index-CjO7DwZK.js';
const FILES = ["assets/IBMPlexMono-Regular-CaE70L_R.ttf","assets/IBMPlexSans-Regular-Bl2SjS7V.ttf","assets/IBMPlexSans-SemiBold-B9auKknr.ttf","assets/index-BcdNYG5O.css","assets/index-CjO7DwZK.js","IBM-Plex-OFL.txt","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","tagoror.svg"];
const BASE = new URL('./', self.location).href;
const KNOWN = new Set(FILES.map((f) => BASE + f));

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // GitHub Pages may still serve the previous page for a while: with it this
      // version would not open offline, so it is left for the next try.
      const page = await fetch(BASE, { cache: 'reload' });
      if (!page.ok || !(await page.clone().text()).includes(ENTRY))
        throw new Error('La página aún no es la de esta versión');
      const cache = await caches.open(CACHE);
      await cache.addAll(FILES.map((f) => new Request(BASE + f, { cache: 'reload' })));
      await cache.put(BASE, page);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = request.url.split(/[?#]/)[0];
  const page = request.mode === 'navigate' && (url === BASE || url === BASE + 'index.html');
  if (!page && !KNOWN.has(url)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(page ? BASE : url)) ?? fetch(request);
    })(),
  );
});
