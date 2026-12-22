// Service worker : l'application s'ouvre sans connexion.
// - fichiers de l'application : cache d'abord ;
// - catalogue.json et historique.json : réseau d'abord, puis la dernière copie enregistrée.
const VERSION = "v4";
const COQUILLE = `coquille-${VERSION}`;
const DONNEES = "donnees";
const FICHIERS = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "manifest.webmanifest",
  "catalogue.exemple.json",
  "historique.exemple.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
];
const FRAIS = ["catalogue.json", "historique.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(COQUILLE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== COQUILLE && k !== DONNEES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;

  const nom = url.pathname.split("/").pop();
  if (FRAIS.includes(nom)) {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const copie = r.clone();
            caches.open(DONNEES).then((c) => c.put(nom, copie));
          }
          return r;
        })
        .catch(() => caches.open(DONNEES).then((c) => c.match(nom)).then((r) => r || Response.error()))
    );
    return;
  }

  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
