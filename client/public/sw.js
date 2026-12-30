const CACHE_NAME = 'RoyalBot-v5';
const STATIC_ASSETS = [];

// ── Install: cache static assets ─────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

// ── Activate: clean old caches ────────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// ── Fetch: network-first strategy ────────────────────────────
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET, navigation HTML, Vite hashed /assets/, API, dynamic manifest and brand icon requests
  if (event.request.method !== 'GET') return;
  if (
    event.request.mode === 'navigate' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/favicon.ico' ||
    url.pathname === '/pwa-icon.png' ||
    url.pathname === '/sw.js'
  ) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Cache successful responses for static content
        if (response.ok && !url.pathname.startsWith('/api')) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// ── Push Notifications ────────────────────────────────────────
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() || {};
  } catch (_) {
    data = { title: 'RoyalBot', body: event.data?.text() || '' };
  }

  const options = {
    body: data.body || '',
    icon: data.icon || '/api/brand/logo',
    badge: data.badge || '/api/brand/favicon',
    vibrate: [200, 100, 200],
    tag: data.tag || 'RoyalBot',
    data: data.data || {},
    actions: [
      { action: 'open', title: 'Ouvrir' },
      { action: 'dismiss', title: 'Ignorer' },
    ],
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'UltimateBot', options)
  );
});

// ── Notification click ────────────────────────────────────────
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') return;

  const urlToOpen = event.notification.data?.url || '/dashboard';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      const existing = windowClients.find((c) => c.url.includes(self.location.origin));
      if (existing) {
        existing.focus();
        return existing.navigate(urlToOpen);
      }
      return clients.openWindow(urlToOpen);
    })
  );
});

// ── Background sync ───────────────────────────────────────────
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-trades') {
    event.waitUntil(syncTrades());
  }
});

async function syncTrades() {
  // Background sync for offline trade data
  const cache = await caches.open(CACHE_NAME);
  const requests = await cache.keys();
  // Re-fetch trade data when back online
  const tradeRequests = requests.filter(r => r.url.includes('/api/trades'));
  await Promise.all(tradeRequests.map(r => fetch(r).then(res => cache.put(r, res)).catch(() => {})));
}
