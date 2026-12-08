// Custom service-worker code. @ducanh2912/next-pwa bundles this file into
// public/worker-<hash>.js at build time and importScripts() it from sw.js.
// Plain JS on purpose: the app's tsconfig uses DOM types, not WebWorker.

// Payload sent by lib/push.ts: { title, body, url, tag }
self.addEventListener('push', event => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'BookShelf'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icon-192x192.png',
      badge: '/favicon-32x32.png',
      tag: data.tag,
      data: { url: data.url || '/books' },
    }),
  )
})

// Tapping a notification focuses an open BookShelf window (navigating it to
// the target page) or opens a new one.
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/books', self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          await client.focus()
          if ('navigate' in client) await client.navigate(target).catch(() => {})
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})
