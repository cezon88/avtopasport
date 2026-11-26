const CACHE_NAME = 'avtopasport-shell-v4';
const APP_SHELL = [
  './',
  './index.html',
  './passport.html',
  './manifest.webmanifest',
  './src/css/main.css',
  './src/assets/icon-192.png',
  './src/assets/icon-512.png',
  './src/js/app.js',
  './src/js/config.js',
  './src/js/passport.js',
  './src/js/core/AppState.js',
  './src/js/core/EventBus.js',
  './src/js/models/Reminder.js',
  './src/js/models/ServiceRecord.js',
  './src/js/models/Vehicle.js',
  './src/js/services/AIScannerService.js',
  './src/js/services/NotificationService.js',
  './src/js/services/OBDService.js',
  './src/js/services/StorageRepository.js',
  './src/js/services/SupabaseRepository.js',
  './src/js/views/BaseView.js',
  './src/js/views/GarageView.js',
  './src/js/views/HistoryView.js',
  './src/js/views/ModalManager.js',
  './src/js/views/PassportView.js',
  './src/js/views/StatsView.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first strategiyası: brauzer keşini atlayaraq serverdən yenisini yoxlayır, offline olanda keşdən açır
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
