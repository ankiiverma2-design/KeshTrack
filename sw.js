/* KeshTrack service worker — offline app shell + best-effort reminders. */
const CACHE = 'keshtrack-shell-v3';
const RUNTIME_CACHE = 'keshtrack-ml-v1';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/storage.js',
  './js/analysis.js',
  './js/quality.js',
  './js/ml.js',
  './js/report.js',
  './js/sync.js',
  './js/app.js',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('keshtrack-') && ![CACHE, RUNTIME_CACHE].includes(key))
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const isMlAsset = url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'storage.googleapis.com';

  if (isMlAsset) {
    event.respondWith(cacheFirst(event.request, RUNTIME_CACHE));
    return;
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(cacheFirst(event.request, CACHE));
  }
});

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') {
    const cache = await caches.open(cacheName);
    cache.put(request, response.clone());
  }
  return response;
}

/* Reminder state is mirrored to IndexedDB because service workers cannot
   access localStorage. Periodic Sync is best-effort and browser-controlled. */
const DB_NAME = 'keshtrack-sw';
const DB_STORE = 'settings';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function writeReminder(value) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(value, 'reminder');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function readReminder() {
  const db = await openDb();
  const value = await new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).get('reminder');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}

async function checkReminder() {
  const reminder = await readReminder();
  if (!reminder || !reminder.enabled || !reminder.nextDueAt) return;
  const alreadyNotified = reminder.lastNotifiedAt && reminder.lastNotifiedAt >= reminder.nextDueAt;
  if (Date.now() < reminder.nextDueAt || alreadyNotified) return;

  await self.registration.showNotification('Time for your KeshTrack check-in', {
    body: 'Take a consistent hair photo and see how your score is changing.',
    icon: './icons/icon-192.png',
    badge: './icons/favicon-32.png',
    tag: 'monthly-check-in',
    renotify: false,
    data: { url: './index.html?view=capture' },
    actions: [{ action: 'checkin', title: 'Start check-in' }],
  });
  reminder.lastNotifiedAt = Date.now();
  await writeReminder(reminder);
}

self.addEventListener('message', (event) => {
  const message = event.data || {};
  if (message.type === 'SCHEDULE_REMINDER') {
    event.waitUntil(writeReminder(message.reminder));
  } else if (message.type === 'CHECK_REMINDER') {
    event.waitUntil(checkReminder());
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'keshtrack-monthly-checkin') event.waitUntil(checkReminder());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './index.html?view=capture', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({ type: 'OPEN_CAPTURE' });
          return;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
