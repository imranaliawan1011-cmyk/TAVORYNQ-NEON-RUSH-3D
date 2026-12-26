const CACHE = 'neon-rush-v1';

const ASSETS = [
  './', './index.html', './manifest.json',
  './styles/main.css', './styles/menu.css', './styles/hud.css', './styles/mobile.css',
  './src/main.js', './src/renderer.js', './src/tracks.js', './src/world.js',
  './src/vehicle.js', './src/physics.js', './src/controls.js', './src/camera.js',
  './src/ai.js', './src/garage.js', './src/audio.js', './src/ui.js', './src/storage.js',
  'https://unpkg.com/three@0.160.0/build/three.module.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone));
        }
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
