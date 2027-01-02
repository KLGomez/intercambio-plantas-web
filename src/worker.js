self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('plantas-shell-') && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET') return
  const path = url.origin !== self.location.origin ? url.href :
    url.pathname === '/' ? '/index.html' : url.pathname
  if (!files.includes(path)) return
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(path)) ?? fetch(event.request)))
})
