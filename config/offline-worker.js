/* global release, inventory */
const cachePrefix = 'husshuss-app-shell-v1-'
const cacheName = cachePrefix + release
const approved = new Map(inventory)

async function fetchAsset(path) {
  const response = await fetch(new URL(path, self.location.origin), {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    integrity: approved.get(path),
  })
  if (!response.ok) throw new Error('Could not download the application shell.')
  return response
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    try {
      // A missing file, partial deployment, or wrong release body cancels installation.
      for (const path of approved.keys()) await cache.put(path, await fetchAsset(path))
    } catch (error) {
      await caches.delete(cacheName)
      throw error
    }
    // Let the previous release keep serving every open window.
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(cachePrefix) && /^[a-f0-9]{64}$/.test(name.slice(cachePrefix.length))
        && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (event.data !== 'offline-shell-status' || !port) return
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName)
      const paths = new Set((await cache.keys()).map((request) => new URL(request.url).pathname))
      port.postMessage([...approved.keys()].every((path) => paths.has(path)))
    } catch {
      port.postMessage(false)
    }
  })())
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || url.search) return
  const path = url.pathname
  if (!approved.has(path)) return

  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    // Never substitute current network HTML or assets from another release.
    return await cache.match(path) ?? await fetchAsset(path)
  })())
})
