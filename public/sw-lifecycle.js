// Runs before Workbox's cleanupOutdatedCaches() activate handler when imported via workbox.importScripts.
// Transitions existing tabs off a stale precached app shell on SW upgrades without reloading fresh installs.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (!self.caches || !self.clients) return
      const cacheNames = await self.caches.keys()
      const precacheNames = cacheNames.filter((name) => name.startsWith('workbox-precache'))
      let hadPriorPrecache = false

      for (const cacheName of precacheNames) {
        const cache = await self.caches.open(cacheName)
        const requests = await cache.keys()
        let indexCount = 0
        let bundleCount = 0

        for (const req of requests) {
          const url = typeof req === 'string' ? req : req.url
          if (/\/index\.html(?:\?|$)/.test(url)) {
            indexCount += 1
          } else if (/\/assets\/index-[A-Za-z0-9_-]+\.js(?:\?|$)/.test(url)) {
            bundleCount += 1
          }
        }

        if (indexCount > 1 || bundleCount > 1) {
          hadPriorPrecache = true
          break
        }
      }

      if (!hadPriorPrecache) return

      await self.clients.claim()
      const windowClients = await self.clients.matchAll({ type: 'window' })
      for (const client of windowClients) {
        try {
          if (typeof client.navigate === 'function') {
            await client.navigate(client.url)
          }
        } catch {
          // Ignore navigation errors for detached/restricted clients.
        }
      }
    })(),
  )
})
