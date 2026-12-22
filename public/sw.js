// Service worker : l'application s'ouvre sans connexion.
// - fichiers de l'application : cache d'abord ;
// - prix.json : réseau d'abord, puis le dernier prix.json enregistré.
const VERSION = "v1";
const COQUILLE = `coquille-${VERSION}`;
const PRIX = "prix";
const FICHIERS = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "manifest.webmanifest",
  "prix.exemple.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(COQUILLE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== COQUILLE && k !== PRIX).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.endsWith("/prix.json")) {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const copie = r.clone();
            caches.open(PRIX).then((c) => c.put("prix.json", copie));
          }
          return r;
        })
        .catch(() => caches.open(PRIX).then((c) => c.match("prix.json")).then((r) => r || Response.error()))
    );
    return;
  }

  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
