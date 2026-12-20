// Loaded via workbox.importScripts inside the generated service worker.
// Safe user-confirmed update lifecycle:
//   - Wait for explicit SKIP_WAITING message before activating a newer worker.
//   - Never call client.navigate() automatically (prevents interrupting live assessments).
//   - Evict only legacy /audio/manifest.json entries cached inside olir-audio-* buckets
//     so Workbox's revisioned precache owns the manifest while MP3 clips, MediaPipe, and IndexedDB stay intact.
self.addEventListener('message', (event) => {
  if (event?.data?.type === 'SKIP_WAITING' && typeof self.skipWaiting === 'function') {
    self.skipWaiting()
  }
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (!self.caches) return
      const cacheNames = await self.caches.keys()
      for (const cacheName of cacheNames) {
        if (!cacheName.startsWith('olir-audio-')) continue
        const cache = await self.caches.open(cacheName)
        const requests = await cache.keys()
        for (const req of requests) {
          const url = typeof req === 'string' ? req : req.url
          if (/\/audio\/manifest\.json(?:\?|$)/.test(url)) {
            await cache.delete(req)
          }
        }
      }
    })(),
  )
})
