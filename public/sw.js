// Service worker : l'application s'ouvre sans connexion.
// - fichiers de l'application : cache d'abord ;
// - catalogue.json et historique.json : réseau d'abord, puis la dernière copie enregistrée ;
// - photos réduites des produits : gardées sur le téléphone, téléchargées une seule fois.
const VERSION = "v13";
const COQUILLE = `coquille-${VERSION}`;
const DONNEES = "donnees";
const IMAGES = "images";
const MAX_IMAGES = 800; // environ 5 Ko chacune en WebP réduit
const FICHIERS = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "demande-ia.js",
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
      .then((cles) => Promise.all(cles.filter((k) => k !== COQUILLE && k !== DONNEES && k !== IMAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.pathname === "/.netlify/images") {
    e.respondWith(
      caches.open(IMAGES).then((c) =>
        c.match(e.request).then((trouvee) => {
          if (trouvee) return trouvee;
          return fetch(e.request).then((r) => {
            if (r.ok) {
              const copie = r.clone();
              e.waitUntil(c.put(e.request, copie).then(() => elaguer(c)).catch(() => {}));
            }
            return r;
          });
        })
      )
    );
    return;
  }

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

// Alertes de prix : afficher la notification, puis ouvrir l'appli sur le bon produit.
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = {}; }
  const titre = typeof m.titre === "string" && m.titre ? m.titre.slice(0, 120) : "Bon plan Auchan.sn";
  const texte = typeof m.texte === "string" ? m.texte.slice(0, 300) : "Les prix de la semaine sont là.";
  const url = typeof m.url === "string" && (m.url === "/" || /^\/[^/\\]/.test(m.url)) ? m.url : "/";
  e.waitUntil(self.registration.showNotification(titre, {
    body: texte, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "alerte-prix", data: { url },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const f of fenetres) {
      if (new URL(f.url).origin === self.location.origin && "navigate" in f) {
        await f.focus();
        return f.navigate(url);
      }
    }
    return self.clients.openWindow(url);
  })());
});

// Garde les MAX_IMAGES photos les plus récentes.
async function elaguer(c) {
  const cles = await c.keys();
  for (let i = 0; i < cles.length - MAX_IMAGES; i++) await c.delete(cles[i]);
}
