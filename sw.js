// Service Worker: Jede App-Version liegt in einem eigenen Zwischenspeicher.
// Eine neue Version wird im Hintergrund vorbereitet, aber erst aktiv, wenn der Nutzer
// in der App auf „Jetzt aktualisieren“ klickt. So ändert sich nichts ungefragt.
//
// Neue Version veröffentlichen: VERSION hier, APP_VERSION in app/app.js und changelog.json anpassen.
const VERSION = "1.7.1";
const CACHE = "clipcards-app-" + VERSION;

// Dateien der App: kommen immer aus dem Speicher der aktiven Version
const APP_FILES = [
  "./app/",
  "./app/app.js",
  "./app/motion.css",
  "./app/motion.js",
  "./manifest.webmanifest",
  "./fonts/fonts.css",
  "./fonts/caveat-normal-latin-1.woff2",
  "./fonts/caveat-normal-latin-ext-0.woff2",
  "./fonts/fraunces-italic-latin-3.woff2",
  "./fonts/fraunces-italic-latin-ext-2.woff2",
  "./fonts/fraunces-normal-latin-5.woff2",
  "./fonts/fraunces-normal-latin-ext-4.woff2",
  "./fonts/inter-normal-latin-7.woff2",
  "./fonts/inter-normal-latin-ext-6.woff2",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];
const appPaths = new Set(APP_FILES.map((p) => new URL(p, self.location).pathname));

self.addEventListener("install", (e) => {
  // Frisch vom Server holen (nicht aus dem Browser-Cache), damit wirklich die neue Version gespeichert wird.
  // Kein skipWaiting: Die neue Version wartet, bis der Nutzer zustimmt.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP_FILES.map((p) => new Request(p, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      // Nur eigene alte Speicher löschen. Andere Apps auf xeminz.github.io (z. B. Stundo) nutzen denselben Browser-Speicher.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("clipcards-") && k !== CACHE && k !== "clipcards-site").map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
  if (e.data === "GET_VERSION") e.ports[0]?.postMessage(VERSION);
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;

  // App-Dateien: aus dem Speicher der aktiven Version (funktioniert auch offline)
  if (appPaths.has(url.pathname)) {
    e.respondWith(
      caches.open(CACHE)
        .then((c) => c.match(url.pathname).then((hit) => hit || fetch(e.request).then((res) => {
          if (res.ok) c.put(url.pathname, res.clone());
          return res;
        })))
    );
    return;
  }

  // Alles andere (Website, Impressum, changelog.json …): immer aktuell vom Netz, offline aus dem Speicher
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok && !url.pathname.endsWith("changelog.json")) {
        const copy = res.clone();
        caches.open("clipcards-site").then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.open("clipcards-site").then((c) => c.match(e.request, { ignoreSearch: true })))
  );
});
