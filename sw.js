// Katzenparadies — Service Worker.
// Sorgt dafür, dass die App auch ohne Netz startet. Katzen und Fotos liegen
// ohnehin in IndexedDB, hier geht es nur um die App-Dateien selbst.

const CACHE = 'katzenparadies-v1';

const DATEIEN = [
  './',
  'index.html',
  'styles.css',
  'js/app.js',
  'js/db.js',
  'js/geo.js',
  'js/media.js',
  'js/karte.js',
  'js/abzeichen.js',
  'js/sicherung.js',
  'js/video.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-180.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(DATEIEN))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(namen => Promise.all(namen.filter(n => n !== CACHE).map(n => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const anfrage = event.request;
  if (anfrage.method !== 'GET') return;

  const url = new URL(anfrage.url);
  // Kartenkacheln und Straßennamen kommen von außen — die nie aus dem Cache bedienen.
  if (url.origin !== self.location.origin) return;

  // Zuerst das Netz, dann der Cache.
  //
  // Andersherum (Cache zuerst) wäre die App einen Tick schneller — aber jede
  // Verbesserung käme erst beim übernächsten Start an, und genau das hat beim
  // Bauen schon eine Stunde gekostet: Der Browser zeigte hartnäckig die alte
  // Fassung. Offline greift weiterhin der Cache, das ist der Zweck.
  event.respondWith(
    fetch(anfrage)
      .then(antwort => {
        if (antwort && antwort.ok) {
          const kopie = antwort.clone();
          caches.open(CACHE).then(cache => cache.put(anfrage, kopie));
        }
        return antwort;
      })
      .catch(() => caches.match(anfrage).then(treffer => treffer || caches.match('index.html'))),
  );
});
