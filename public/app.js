// Bon plan Auchan : promos, favoris, panier et recherche, même sans connexion.
// Les données viennent de catalogue.json et historique.json, écrits chaque semaine par le relevé.
// Tout le texte passe par textContent ; les liens ne vont que vers www.auchan.sn et WhatsApp (Inviter un proche).
"use strict";

const PAR_PAGE = 40;
const CLE_FAVORIS = "favoris";
const CLE_ANCIENS = "produits-suivis"; // version 1 : liste d'adresses
const CLE_PANIER = "panier";
const CLE_CHOIX = "choix-panier"; // mien, petite ou grande
const CLE_SEUILS = "seuils"; // prix sous lequel prévenir, par produit
const CLE_OFFRE = "offre-alertes"; // réponse à la proposition d'alertes
const CLE_ENVOYE = "alertes-envoye"; // ce qui a été envoyé au serveur, pour ne pas le renvoyer
const IMAGES = "https://s3.auchan.sn/";

const $ = (id) => document.getElementById(id);
const etat = {
  cat: null,
  hist: { dates: [], prix: {} },
  parSlug: new Map(),
  favoris: new Set(),
  seuils: {},
  panier: null, // null = panier de base
  choixPanier: "mien",
  vue: "promos",
  promos: { rayon: -1, n: PAR_PAGE },
  chercher: { rayon: -1, n: PAR_PAGE, texte: "", tranche: 0 },
  altOuvertes: new Set(),
  ficheOuverte: null,
  exemple: false,
};

// ---- Outils ----

function fcfa(n) {
  const s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (n < 0 ? "-" : "") + s + " F";
}

function dateLisible(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  const [a, m, j] = iso.split("-").map(Number);
  const mois = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  return `${j} ${mois[m - 1]} ${a}`;
}

function dateCourte(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  const [, m, j] = iso.split("-");
  return `${j}/${m}`;
}

function sansAccents(s) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function slugValide(s) {
  return typeof s === "string" && /^[a-z0-9-]{1,200}$/.test(s);
}

function remise(p) {
  return p.pn > p.p ? Math.round((100 * (p.pn - p.p)) / p.pn) : 0;
}

// Quantité en kg ou en litres, quand le site la donne.
// Prix « psychologique » : finit par 90 à 99 (990 F se lit « 900 et quelques », c'est presque 1 000 F).
function prixPsy(n) {
  return n >= 100 && n % 100 >= 90;
}
function arrondiHaut(n) {
  return Math.ceil(n / 100) * 100;
}

function mesure(p) {
  const u = String(p.u || "").toLowerCase();
  const q = Number(p.q);
  const parts = { kg: ["kg", 1], g: ["kg", 1000], l: ["L", 1], lt: ["L", 1], ml: ["L", 1000], cl: ["L", 100] }[u];
  if (!(q > 0) || !parts) return null;
  return { unite: parts[0], qte: q / parts[1] };
}

function prixUnitaire(p) {
  const m = mesure(p);
  if (!m || m.qte === 1) return "";
  return `${fcfa(p.p / m.qte)} le ${m.unite}`;
}

// ---- Produits du même type ----

const MOTS_VIDES = new Set(["avec", "sans", "pour", "pack", "sachet", "boite", "bouteille", "flacon", "auchan", "lot", "pot", "piece", "pieces", "format", "promo", "offre", "gratuit"]);
function motsDe(nom) {
  return new Set(sansAccents(nom).split(/[^a-z]+/).filter((m) => m.length >= 4 && !MOTS_VIDES.has(m)));
}

// Valeur à comparer : prix au kilo ou au litre si on la connaît, sinon prix de l'article.
function valeur(p) {
  const m = mesure(p);
  return m ? { cle: m.unite, v: p.p / m.qte } : { cle: "article", v: p.p };
}

// Produits du même sous-rayon (ou du même rayon avec un mot du nom en commun),
// moins chers au kilo, au litre ou à l'article. Les moins chers d'abord.
function alternatives(p, max = 3) {
  const ref = valeur(p);
  const out = [];
  for (const x of etat.cat.produits) {
    if (x.s === p.s) continue;
    const memeType = p.sr ? x.sr === p.sr : x.r === p.r;
    if (!memeType) continue;
    let commun = false;
    for (const m of x._mots) if (p._mots.has(m)) { commun = true; break; }
    if (!p.sr && !commun) continue;
    const v = valeur(x);
    if (v.cle !== ref.cle || v.v >= ref.v) continue;
    out.push({ x, v: v.v, commun });
  }
  out.sort((a, b) => (b.commun - a.commun) || a.v - b.v);
  return out.slice(0, max).map((o) => o.x);
}

function ligneAlternative(p, original, remplacer) {
  const li = document.createElement("li");
  li.className = "alt";
  const gauche = document.createElement("button");
  gauche.className = "ouvrir";
  const nom = document.createElement("span");
  nom.className = "nom";
  nom.textContent = p.n;
  const prix = document.createElement("span");
  prix.className = "alt-prix";
  const pu = prixUnitaire(p);
  const ecart = valeur(original).v - valeur(p).v;
  prix.textContent = `${fcfa(p.p)}${pu ? ` · ${pu}` : ""} · ${fcfa(ecart)} de moins ${mesure(p) ? `le ${mesure(p).unite}` : ""}`.trim();
  gauche.append(nom, prix);
  gauche.addEventListener("click", () => ouvrirFiche(p.s));
  li.append(gauche);
  if (remplacer) li.append(bouton("Remplacer", `Remplacer ${original.n} par ${p.n}`, remplacer));
  return li;
}

function remplacerDansPanier(ancien, nouveau) {
  const lignes = lignesPanier().map(([s, q]) => [s === ancien ? nouveau : s, q]);
  const p = {};
  for (const [s, q] of lignes) p[s] = (p[s] || 0) + q;
  etat.panier = p;
  ecrireStockage(CLE_PANIER, p);
  etat.altOuvertes.delete(ancien);
}

// Les photos d'Auchan pèsent souvent près de 1 Mo. On demande au CDN d'images de Netlify
// une version réduite (largeur en pixels, format WebP), gardée ensuite sur le téléphone
// par le service worker. Si la version réduite échoue, on prend l'originale.
function imageOriginale(p) {
  const base = etat.cat && etat.cat.image;
  if (!p.i || typeof base !== "string" || !base.startsWith(IMAGES)) return "";
  if (!/^[\w./-]+$/.test(p.i) || p.i.includes("..")) return "";
  return base + p.i;
}

function imageDe(p, largeur) {
  const o = imageOriginale(p);
  return o ? `/.netlify/images?url=${encodeURIComponent(o)}&w=${largeur}&fm=webp&q=70` : "";
}

function poserImage(img, p, largeur) {
  const src = imageDe(p, largeur);
  img.onerror = null;
  if (!src) { img.removeAttribute("src"); return false; }
  img.onerror = () => {
    img.onerror = null;
    const o = imageOriginale(p);
    if (o && img.src !== o) img.src = o;
  };
  img.src = src;
  return true;
}

function nomRayon(p) {
  const r = etat.cat.rayons || [];
  return r[p.r] || "";
}

function serie(slug) {
  const s = etat.hist.prix[slug];
  const dates = etat.hist.dates || [];
  const points = [];
  if (Array.isArray(s)) {
    s.forEach((v, i) => { if (v > 0 && dates[i]) points.push([dates[i], v]); });
  }
  const p = etat.parSlug.get(slug);
  if (p && (!points.length || points[points.length - 1][0] !== etat.cat.date)) points.push([etat.cat.date, p.p]);
  return points;
}

// ---- Stockage ----

function lireStockage(cle) {
  try { return JSON.parse(localStorage.getItem(cle)); } catch { return null; }
}
function ecrireStockage(cle, v) {
  try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage plein ou interdit */ }
}

function chargerPreferences() {
  const f = lireStockage(CLE_FAVORIS);
  if (Array.isArray(f)) f.filter(slugValide).forEach((s) => etat.favoris.add(s));
  const anciens = lireStockage(CLE_ANCIENS);
  if (Array.isArray(anciens)) {
    anciens.forEach((u) => {
      const m = /\/produit\/([a-z0-9-]+)/.exec(String(u));
      if (m) etat.favoris.add(m[1]);
    });
    try { localStorage.removeItem(CLE_ANCIENS); } catch { /* rien */ }
    ecrireStockage(CLE_FAVORIS, [...etat.favoris]);
  }
  const se = lireStockage(CLE_SEUILS);
  if (se && typeof se === "object" && !Array.isArray(se)) {
    for (const [s, v] of Object.entries(se)) if (slugValide(s) && Number.isInteger(v) && v > 0 && v <= 1e7) etat.seuils[s] = v;
  }
  const pan = lireStockage(CLE_PANIER);
  if (pan && typeof pan === "object" && !Array.isArray(pan)) {
    etat.panier = {};
    for (const [s, q] of Object.entries(pan)) {
      if (slugValide(s) && Number.isInteger(q) && q > 0 && q < 1000) etat.panier[s] = q;
    }
  }
}

function lireChoixPanier() {
  const c = lireStockage(CLE_CHOIX);
  if (typeof c === "string" && /^[a-z]{1,20}$/.test(c)) etat.choixPanier = c;
}

function lignesPanier() {
  if (etat.panier) return Object.entries(etat.panier);
  return (etat.cat.panier || []).map((s) => [s, 1]);
}

function changerPanier(slug, delta) {
  const p = Object.fromEntries(lignesPanier());
  p[slug] = (p[slug] || 0) + delta;
  if (p[slug] <= 0) delete p[slug];
  etat.panier = p;
  ecrireStockage(CLE_PANIER, p);
}

function basculerFavori(slug) {
  const ajout = !etat.favoris.has(slug);
  if (ajout) etat.favoris.add(slug);
  else { etat.favoris.delete(slug); delete etat.seuils[slug]; ecrireStockage(CLE_SEUILS, etat.seuils); }
  ecrireStockage(CLE_FAVORIS, [...etat.favoris]);
  synchroniserAlertes();
  if (ajout) proposerAlertes();
}

// ---- Dessin ----

function badge(texte, classe) {
  const b = document.createElement("span");
  b.className = `badge ${classe}`;
  b.textContent = texte;
  return b;
}

function badges(conteneur, p, alerte) {
  conteneur.replaceChildren();
  if (alerte && prixPsy(p.p)) {
    const b = badge(`≈ ${fcfa(arrondiHaut(p.p))}`, "psy");
    b.title = `${fcfa(p.p)}, c'est presque ${fcfa(arrondiHaut(p.p))}`;
    conteneur.append(b);
  }
  const r = remise(p);
  if (r > 0) conteneur.append(badge(`-${r} %`, "promo"));
  if (p.b) conteneur.append(badge("Plus bas prix", "bas"));
  if (p.v < 0) conteneur.append(badge(`↓ ${fcfa(-p.v)}`, "baisse"));
  if (p.v > 0) conteneur.append(badge(`↑ ${fcfa(p.v)}`, "hausse"));
}

const SVG = "http://www.w3.org/2000/svg";
function el(nom, attrs, texte) {
  const e = document.createElementNS(SVG, nom);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, String(v));
  if (texte != null) e.textContent = texte;
  return e;
}

// Courbe des prix : dates en abscisse, prix en ordonnée.
function courbe(points, { l = 320, h = 150, mini = false } = {}) {
  const svg = el("svg", { viewBox: `0 0 ${l} ${h}`, role: "img" });
  if (points.length < 2) return svg;
  const prix = points.map((p) => p[1]);
  const min = Math.min(...prix), max = Math.max(...prix);
  const bas = min === max ? min - 1 : min, haut = min === max ? max + 1 : max;
  const g = mini ? 2 : 48, d = mini ? 2 : 10, hautM = mini ? 3 : 12, basM = mini ? 3 : 22;
  const x = (i) => g + ((l - g - d) * i) / (points.length - 1);
  const y = (v) => hautM + ((h - hautM - basM) * (haut - v)) / (haut - bas);
  const trace = points.map((p, i) => `${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  if (!mini) {
    svg.append(el("line", { class: "axe", x1: g, x2: l - d, y1: y(max), y2: y(max) }));
    svg.append(el("text", { x: g - 4, y: y(max) + 4, "text-anchor": "end" }, fcfa(max).replace(" F", "")));
    if (min !== max) {
      svg.append(el("line", { class: "axe", x1: g, x2: l - d, y1: y(min), y2: y(min) }));
      svg.append(el("text", { x: g - 4, y: y(min) + 4, "text-anchor": "end" }, fcfa(min).replace(" F", "")));
    }
    svg.append(el("text", { x: g, y: h - 4 }, dateCourte(points[0][0])));
    svg.append(el("text", { x: l - d, y: h - 4, "text-anchor": "end" }, dateCourte(points[points.length - 1][0])));
  }
  svg.append(el("polyline", { class: "trait", points: trace }));
  if (!mini) points.forEach((p, i) => svg.append(el("circle", { class: "point", cx: x(i), cy: y(p[1]), r: 3 })));
  svg.setAttribute("aria-label", `Prix passé de ${fcfa(points[0][1])} à ${fcfa(points[points.length - 1][1])}`);
  return svg;
}

function bouton(texte, label, action) {
  const b = document.createElement("button");
  b.textContent = texte;
  b.setAttribute("aria-label", label);
  b.addEventListener("click", action);
  return b;
}

function ligneProduit(p, options = {}) {
  const li = $("modele-produit").content.firstElementChild.cloneNode(true);
  const img = li.querySelector(".vignette");
  if (!poserImage(img, p, 112)) img.classList.add("sans");
  li.querySelector(".nom").textContent = p.n;
  li.querySelector(".unite").textContent = prixUnitaire(p);
  badges(li.querySelector(".badges"), p, options.alerte);
  li.querySelector(".actuel").textContent = fcfa(p.p);
  li.querySelector(".barre").textContent = p.pn > p.p ? fcfa(p.pn) : "";
  li.querySelector(".ouvrir").addEventListener("click", () => ouvrirFiche(p.s));
  const etoile = li.querySelector(".etoile");
  const suivi = etat.favoris.has(p.s);
  etoile.textContent = suivi ? "★" : "☆";
  etoile.setAttribute("aria-pressed", String(suivi));
  etoile.setAttribute("aria-label", suivi ? `Ne plus suivre ${p.n}` : `Suivre ${p.n}`);
  etoile.addEventListener("click", () => { basculerFavori(p.s); dessiner(); });

  if (options.mini) {
    const pts = serie(p.s);
    if (pts.length > 1) {
      const m = document.createElement("div");
      m.className = "mini";
      m.append(courbe(pts, { l: 200, h: 28, mini: true }));
      li.append(m);
    }
  }
  if (options.paquets) {
    const q = document.createElement("div");
    q.className = "quantite";
    const tot = document.createElement("span");
    tot.className = "ligne-total";
    tot.textContent = `${options.paquets} × ${fcfa(p.p)} = ${fcfa(options.paquets * p.p)}`;
    q.append(tot);
    li.append(q);
  }
  if (options.quantite) {
    const q = document.createElement("div");
    q.className = "quantite";
    const tot = document.createElement("span");
    tot.className = "ligne-total";
    tot.textContent = options.quantite > 1 ? `${options.quantite} × ${fcfa(p.p)} = ${fcfa(options.quantite * p.p)}` : "";
    const out = document.createElement("output");
    out.textContent = String(options.quantite);
    q.append(
      tot,
      bouton("−", `Un ${p.n} de moins`, () => { changerPanier(p.s, -1); dessiner(); }),
      out,
      bouton("+", `Un ${p.n} de plus`, () => { changerPanier(p.s, 1); dessiner(); }),
    );
    li.append(q);
    const alts = alternatives(p);
    if (alts.length) {
      const ouvert = etat.altOuvertes.has(p.s);
      const voir = document.createElement("button");
      voir.className = "voir-alt";
      voir.textContent = ouvert ? "Masquer les produits moins chers" : `${alts.length === 1 ? "1 produit" : `${alts.length} produits`} du même type moins cher${alts.length > 1 ? "s" : ""}`;
      voir.setAttribute("aria-expanded", String(ouvert));
      voir.addEventListener("click", () => {
        if (ouvert) etat.altOuvertes.delete(p.s); else etat.altOuvertes.add(p.s);
        dessiner();
      });
      li.append(voir);
      if (ouvert) {
        const ul = document.createElement("ul");
        ul.className = "alt-liste";
        ul.append(...alts.map((a) => ligneAlternative(a, p, () => { remplacerDansPanier(p.s, a.s); dessiner(); })));
        li.append(ul);
      }
    }
  }
  return li;
}

function puces(conteneur, produits, choix, surChoix) {
  const compte = new Map();
  produits.forEach((p) => compte.set(p.r, (compte.get(p.r) || 0) + 1));
  const rayons = [...compte.keys()].sort((a, b) => nomRayon({ r: a }).localeCompare(nomRayon({ r: b }), "fr"));
  const liste = [[-1, `Tous (${produits.length})`], ...rayons.map((r) => [r, `${nomRayon({ r })} (${compte.get(r)})`])];
  conteneur.replaceChildren(...liste.map(([r, texte]) => {
    const b = document.createElement("button");
    b.className = "puce";
    b.textContent = texte;
    b.setAttribute("aria-pressed", String(r === choix));
    b.addEventListener("click", () => surChoix(r));
    return b;
  }));
}

function remplir(liste, produits, n, plus, options) {
  liste.replaceChildren(...produits.slice(0, n).map((p) => ligneProduit(p, options)));
  plus.hidden = produits.length <= n;
  plus.textContent = `Voir plus (${produits.length - n} de plus)`;
}

// ---- Vues ----

function vuePromos() {
  const promos = etat.cat.produits.filter((p) => p.pn > p.p).sort((a, b) => remise(b) - remise(a) || a.n.localeCompare(b.n, "fr"));
  const st = etat.promos;
  $("resume-promos").textContent = promos.length
    ? `${promos.length} produits en promo sur ${etat.cat.produits.length}, les plus grosses remises d'abord.`
    : "Aucune promo dans ce relevé.";
  puces($("puces-promos"), promos, st.rayon, (r) => { st.rayon = r; st.n = PAR_PAGE; dessiner(); });
  const vus = st.rayon < 0 ? promos : promos.filter((p) => p.r === st.rayon);
  remplir($("liste-promos"), vus, st.n, $("plus-promos"));
}

function vueFavoris() {
  chargerHistorique();
  const favs = [...etat.favoris].map((s) => etat.parSlug.get(s)).filter(Boolean).sort((a, b) => a.n.localeCompare(b.n, "fr"));
  $("vide-favoris").hidden = favs.length > 0;
  vueAlertes();
  $("liste-favoris").replaceChildren(...favs.map((p) => ligneProduit(p, { mini: true })));
}

function familles() {
  return Array.isArray(etat.cat.familles) ? etat.cat.familles.filter((f) => f && typeof f.id === "string" && Array.isArray(f.lignes)) : [];
}

function alertePrix(produits) {
  const psy = produits.filter((p) => prixPsy(p.p));
  const a = $("alerte-prix");
  a.hidden = psy.length === 0;
  if (!psy.length) return;
  const ex = psy.reduce((m, p) => (p.p > m.p ? p : m));
  a.textContent = `${psy.length === 1 ? "1 prix finit" : `${psy.length} prix finissent`} par 90 à 99 : ${fcfa(ex.p)} se lit « ${fcfa(Math.floor(ex.p / 100) * 100).replace(/ F$/, "")} et quelques », mais c'est presque ${fcfa(arrondiHaut(ex.p))}. Le badge ≈ donne le prix arrondi.`;
}

function segments() {
  const choix = [["mien", "Mon panier"], ...familles().map((f) => [f.id, f.nom])];
  if (!choix.some(([id]) => id === etat.choixPanier)) etat.choixPanier = "mien";
  const c = $("choix-panier");
  c.hidden = choix.length < 2;
  c.replaceChildren(...choix.map(([id, nom]) => {
    const b = document.createElement("button");
    b.className = "segment";
    b.textContent = nom;
    b.setAttribute("aria-pressed", String(id === etat.choixPanier));
    b.addEventListener("click", () => { etat.choixPanier = id; ecrireStockage(CLE_CHOIX, id); dessiner(); });
    return b;
  }));
}

function vuePanier() {
  segments();
  const f = familles().find((x) => x.id === etat.choixPanier);
  const mien = !f;
  $("ajouter-panier").hidden = !mien;
  $("note-panier").hidden = !mien;
  $("copier-famille").hidden = mien;
  $("note-famille").hidden = mien;
  $("avec-promos").hidden = true;
  if (f) return vueFamille(f);

  let total = 0, ecart = 0;
  const lignes = [], vus = [];
  for (const [s, q] of lignesPanier()) {
    const p = etat.parSlug.get(s);
    if (!p) continue;
    total += q * p.p;
    if (p.v) ecart += q * p.v;
    vus.push(p);
    lignes.push(ligneProduit(p, { quantite: q, alerte: true }));
  }
  $("titre-panier").textContent = "Mon panier";
  $("total").textContent = fcfa(total);
  const e = $("ecart");
  e.className = "sous-titre";
  const prec = etat.cat.precedent;
  if (prec && ecart !== 0) {
    e.textContent = `${ecart > 0 ? "+" : ""}${fcfa(ecart)} depuis le ${dateLisible(prec)}`;
    e.classList.add(ecart > 0 ? "hausse-txt" : "baisse-txt");
  } else if (prec) {
    e.textContent = `Même prix que le ${dateLisible(prec)}`;
  } else {
    e.textContent = `${lignes.length} produits, prix du ${dateLisible(etat.cat.date)}`;
  }
  alertePrix(vus);
  $("liste-panier").replaceChildren(...lignes);
  $("panier-base").hidden = !etat.panier;
}

// Lignes d'un panier famille : le choix du mois, et le moins cher de la semaine.
function lignesFamille(f) {
  return f.lignes.map((l) => {
    const p = slugValide(l.s) ? etat.parSlug.get(l.s) : null;
    const n = Number.isInteger(l.n) && l.n > 0 && l.n < 100 ? l.n : 0;
    const promo = slugValide(l.ps) ? etat.parSlug.get(l.ps) : null;
    const pq = Number.isInteger(l.pq) && l.pq > 0 && l.pq < 100 ? l.pq : 0;
    const ok = p && n;
    const promoOk = ok && promo && pq && pq * promo.p < n * p.p;
    return { besoin: String(l.b || ""), qte: Number(l.q) || 0, p: ok ? p : null, n, promo: promoOk ? promo : null, pq };
  });
}

function quantiteLisible(q, besoin) {
  const liquide = /huile|vinaigre|javel/i.test(besoin);
  if (q < 1) return `${Math.round(q * 1000)} ${liquide ? "ml" : "g"}`;
  return `${String(q).replace(".", ",")} ${liquide ? "L" : "kg"}`;
}

function vueFamille(f) {
  const lignes = lignesFamille(f);
  let total = 0, semaine = 0;
  const items = [], vus = [];
  for (const l of lignes) {
    const tete = document.createElement("li");
    tete.className = "besoin";
    tete.textContent = `${l.besoin} · ${quantiteLisible(l.qte, l.besoin)} pour le mois`;
    items.push(tete);
    if (!l.p) {
      const vide = document.createElement("li");
      vide.className = "note";
      vide.textContent = "Pas trouvé chez Auchan cette semaine.";
      items.push(vide);
      continue;
    }
    total += l.n * l.p.p;
    semaine += l.promo ? l.pq * l.promo.p : l.n * l.p.p;
    vus.push(l.p);
    const li = ligneProduit(l.p, { paquets: l.n, alerte: true });
    if (l.promo) {
      const ul = document.createElement("ul");
      ul.className = "alt-liste";
      const alt = document.createElement("li");
      alt.className = "alt";
      const btn = document.createElement("button");
      btn.className = "ouvrir";
      const t = document.createElement("span");
      t.className = "nom";
      t.textContent = `En promo cette semaine : ${l.promo.n}`;
      const d = document.createElement("span");
      d.className = "alt-prix";
      d.textContent = `${l.pq} × ${fcfa(l.promo.p)} = ${fcfa(l.pq * l.promo.p)}, soit ${fcfa(l.n * l.p.p - l.pq * l.promo.p)} de moins${l.promo.f ? ` jusqu'au ${dateLisible(l.promo.f)}` : ""}`;
      btn.append(t, d);
      btn.addEventListener("click", () => ouvrirFiche(l.promo.s));
      alt.append(btn);
      ul.append(alt);
      li.append(ul);
    }
    items.push(li);
  }
  $("titre-panier").textContent = `${f.nom}${f.personnes ? ` · ${f.personnes}` : ""}`;
  $("total").textContent = fcfa(total);
  const e = $("ecart");
  e.className = "sous-titre";
  e.textContent = `Pour un mois · produits choisis le ${dateLisible(f.choisi || etat.cat.date)}, prix du ${dateLisible(etat.cat.date)}`;
  const ap = $("avec-promos");
  if (semaine < total) {
    ap.textContent = `${fcfa(semaine)} avec les promos de la semaine, soit ${fcfa(total - semaine)} de moins`;
    ap.hidden = false;
  }
  alertePrix(vus);
  $("liste-panier").replaceChildren(...items);
  $("panier-base").hidden = true;
}

function copierFamille() {
  const f = familles().find((x) => x.id === etat.choixPanier);
  if (!f) return;
  if (etat.panier && Object.keys(etat.panier).length && !window.confirm(`Remplacer les produits de votre panier par ceux du panier « ${f.nom} » ?`)) return;
  const p = {};
  for (const l of lignesFamille(f)) {
    if (!l.p) continue;
    const [s, n] = l.promo ? [l.promo.s, l.pq] : [l.p.s, l.n];
    p[s] = (p[s] || 0) + n;
  }
  etat.panier = p;
  ecrireStockage(CLE_PANIER, p);
  etat.choixPanier = "mien";
  ecrireStockage(CLE_CHOIX, "mien");
  dessiner();
  window.scrollTo(0, 0);
}

// Tranches de prix : [libellé, prix minimum exclu, prix maximum inclus].
const TRANCHES = [
  ["Tous les prix", 0, Infinity],
  ["500 F ou moins", 0, 500],
  ["500 à 1 000 F", 500, 1000],
  ["1 000 à 2 000 F", 1000, 2000],
  ["2 000 à 5 000 F", 2000, 5000],
  ["Plus de 5 000 F", 5000, Infinity],
];

function vueChercher() {
  const st = etat.chercher;
  const mots = sansAccents(st.texte).split(/\s+/).filter(Boolean);
  let trouves = etat.cat.produits;
  if (mots.length) trouves = trouves.filter((p) => mots.every((m) => p._n.includes(m)));
  if (st.tranche > 0) {
    const [, bas, haut] = TRANCHES[st.tranche];
    trouves = trouves.filter((p) => p.p > bas && p.p <= haut).sort((a, b) => a.p - b.p || a.n.localeCompare(b.n, "fr"));
  }
  $("puces-prix").replaceChildren(...TRANCHES.map(([libelle], i) => {
    const b = document.createElement("button");
    b.className = "puce";
    b.textContent = libelle;
    b.setAttribute("aria-pressed", String(st.tranche === i));
    b.addEventListener("click", () => { st.tranche = i; st.rayon = -1; st.n = PAR_PAGE; dessiner(); });
    return b;
  }));
  puces($("puces-chercher"), trouves, st.rayon, (r) => { st.rayon = r; st.n = PAR_PAGE; dessiner(); });
  const vus = st.rayon < 0 ? trouves : trouves.filter((p) => p.r === st.rayon);
  $("resume-chercher").textContent = mots.length || st.rayon >= 0 || st.tranche > 0
    ? `${vus.length} produit${vus.length > 1 ? "s" : ""}${st.tranche > 0 ? `, du moins cher au plus cher` : ""}`
    : `${etat.cat.produits.length} produits suivis. Touchez un produit pour voir l'évolution de son prix.`;
  remplir($("liste-chercher"), vus, st.n, $("plus-chercher"));
}

function dessiner() {
  if (!etat.cat) return;
  document.querySelectorAll(".vue").forEach((v) => { v.hidden = v.dataset.vue !== etat.vue; });
  document.querySelectorAll(".onglets a").forEach((a) => {
    if (a.dataset.onglet === etat.vue) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  ({ promos: vuePromos, favoris: vueFavoris, panier: vuePanier, chercher: vueChercher })[etat.vue]();
  if (etat.ficheOuverte) remplirFiche(etat.ficheOuverte);
}

// ---- Fiche produit ----

function remplirFiche(slug) {
  const p = etat.parSlug.get(slug);
  if (!p) return;
  $("fiche-nom").textContent = p.n;
  const sous = p.sr ? etat.cat.sous[p.sr - 1] : "";
  $("fiche-rayon").textContent = [nomRayon(p), sous].filter(Boolean).join(" › ");
  const img = $("fiche-image");
  img.hidden = !poserImage(img, p, 200);
  $("fiche-prix").textContent = fcfa(p.p);
  $("fiche-barre").textContent = p.pn > p.p ? fcfa(p.pn) : "";
  badges($("fiche-badges"), p);
  const details = [];
  const pu = prixUnitaire(p);
  if (pu) details.push(pu);
  if (p.pn > p.p && p.f) details.push(`Promo jusqu'au ${dateLisible(p.f)}`);
  $("fiche-details").textContent = details.join(" · ");

  const pts = serie(slug);
  const zone = $("fiche-courbe");
  if (pts.length > 1) {
    zone.replaceChildren(courbe(pts));
    const prix = pts.map((x) => x[1]);
    $("fiche-legende").textContent = `${pts.length} relevés depuis le ${dateLisible(pts[0][0])} · plus bas ${fcfa(Math.min(...prix))} · plus haut ${fcfa(Math.max(...prix))}`;
  } else {
    zone.replaceChildren();
    $("fiche-legende").textContent = "La courbe des prix apparaîtra après le prochain relevé du samedi.";
  }
  const alts = alternatives(p, 5);
  $("fiche-alternatives").hidden = alts.length === 0;
  $("fiche-alt-liste").replaceChildren(...alts.map((a) => ligneAlternative(a, p, null)));
  $("fiche-suivre").textContent = etat.favoris.has(slug) ? "★ Suivi" : "☆ Suivre ce produit";
  $("fiche-seuil").hidden = !etat.favoris.has(slug);
  if (document.activeElement !== $("seuil-prix")) $("seuil-prix").value = etat.seuils[slug] || "";
  $("seuil-note").textContent = noteSeuil(slug);
  const q = Object.fromEntries(lignesPanier())[slug] || 0;
  $("fiche-panier").textContent = q ? `Dans le panier (${q}) · ajouter 1` : "Ajouter au panier";
  const lien = $("fiche-lien");
  lien.href = `https://www.auchan.sn/produit/${slug}`;
}

function ouvrirFiche(slug) {
  if (!etat.parSlug.has(slug)) return;
  const dejaOuverte = !!etat.ficheOuverte;
  etat.ficheOuverte = slug;
  chargerHistorique();
  remplirFiche(slug);
  $("fiche").hidden = false;
  $("voile").hidden = false;
  document.body.style.overflow = "hidden";
  if (!dejaOuverte) history.pushState({ fiche: true }, "");
  $("fermer").focus();
}

function fermerFiche(depuisHistorique) {
  if (!etat.ficheOuverte) return;
  etat.ficheOuverte = null;
  $("fiche").hidden = true;
  $("voile").hidden = true;
  document.body.style.overflow = "";
  if (!depuisHistorique && history.state && history.state.fiche) history.back();
}

// ---- Alertes de prix (notifications) ----
// L'appli demande la permission seulement après un premier favori, et seulement sur un geste de l'utilisateur.
// Le serveur garde l'adresse d'envoi du téléphone, les favoris et les seuils ; rien d'autre.

const alertes = {
  ios: /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
  actives: false,
  message: "",
};
const surEcranAccueil = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
const pushPossible = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && !(alertes.ios && !surEcranAccueil());

function octets(b64) {
  const t = (b64 + "===".slice((b64.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
}

async function abonnementActuel() {
  if (!pushPossible() || Notification.permission !== "granted") return null;
  try { return await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch { return null; }
}

function donneesAlertes() {
  const favoris = [...etat.favoris];
  const seuils = {};
  favoris.forEach((s) => { if (etat.seuils[s]) seuils[s] = etat.seuils[s]; });
  return { favoris, seuils };
}

async function envoyerAlertes(sub, forcer) {
  const d = donneesAlertes();
  const empreinte = JSON.stringify([sub.endpoint, d]);
  const avant = lireStockage(CLE_ENVOYE);
  if (!forcer && avant && avant.e === empreinte && Date.now() - avant.t < 7 * 864e5) return true;
  const r = await fetch("/api/alertes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ abonnement: sub.toJSON(), ...d }) });
  if (!r.ok) return false;
  ecrireStockage(CLE_ENVOYE, { e: empreinte, t: Date.now() });
  return true;
}

let synchro;
function synchroniserAlertes() {
  if (!alertes.actives) return;
  clearTimeout(synchro);
  synchro = setTimeout(async () => {
    const sub = await abonnementActuel();
    if (sub) envoyerAlertes(sub).catch(() => {});
  }, 1200);
}

async function activerAlertes() {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") { ecrireStockage(CLE_OFFRE, "non"); return "refus"; }
    const r = await fetch("/api/alertes", { cache: "no-store" });
    if (!r.ok) return "pas-pret";
    const { cle } = await r.json();
    if (typeof cle !== "string" || !cle) return "pas-pret";
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(cle) });
    if (!(await envoyerAlertes(sub, true))) return "pas-pret";
    alertes.actives = true;
    ecrireStockage(CLE_OFFRE, "oui");
    return "ok";
  } catch {
    return "pas-pret";
  }
}

async function arreterAlertes() {
  const sub = await abonnementActuel();
  if (sub) {
    fetch("/api/alertes", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ abonnement: { endpoint: sub.endpoint } }) }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  alertes.actives = false;
  ecrireStockage(CLE_OFFRE, "non");
  try { localStorage.removeItem(CLE_ENVOYE); } catch { /* rien */ }
}

const MESSAGES_ALERTES = {
  ok: "C'est fait : une notification de bienvenue arrive pour confirmer.",
  refus: "Les notifications sont refusées pour ce site. Vous pouvez les autoriser dans les réglages du navigateur.",
  "pas-pret": "Les alertes ne marchent pas pour l'instant. Réessayez un peu plus tard.",
};

function proposerAlertes() {
  const choix = lireStockage(CLE_OFFRE);
  if (alertes.actives || choix === "oui" || choix === "non" || choix === "ios") return;
  if (typeof choix === "string" && choix.startsWith("plus-tard:") && Date.now() - Number(choix.slice(10)) < 14 * 864e5) return;
  const ios = !pushPossible();
  if (ios && !(alertes.ios && !surEcranAccueil())) return; // navigateur sans notifications : on ne propose rien
  if (!ios && Notification.permission === "denied") return;
  $("offre-texte").textContent = ios
    ? "Pour être prévenu quand le prix d'un favori baisse, ajoutez l'appli à l'écran d'accueil : touchez Partager, puis « Sur l'écran d'accueil »."
    : "Voulez-vous être prévenu quand le prix d'un de vos favoris baisse ? Une notification après le relevé du samedi, seulement s'il y a du nouveau.";
  $("offre-oui").textContent = ios ? "Compris" : "Oui, me prévenir";
  $("offre-oui").dataset.ios = ios ? "1" : "";
  $("offre-non").hidden = ios;
  $("offre-alertes").hidden = false;
}

function vueAlertes() {
  const boite = $("etat-alertes");
  const bouton = $("etat-alertes-bouton");
  let texte = "";
  let action = "";
  if (alertes.actives) {
    texte = "Alertes de prix activées : on vous prévient après le relevé du samedi si un favori baisse, ou passe sous le prix que vous avez fixé dans sa fiche.";
    action = "Arrêter les alertes";
  } else if (pushPossible()) {
    if (Notification.permission === "denied") texte = MESSAGES_ALERTES.refus;
    else { texte = "Être prévenu quand le prix d'un de vos favoris baisse ?"; action = "Activer les alertes"; }
  } else if (alertes.ios) {
    texte = "Pour recevoir les alertes de prix sur iPhone, ajoutez l'appli à l'écran d'accueil (Partager, puis « Sur l'écran d'accueil »), puis ouvrez-la depuis l'icône.";
  }
  if (alertes.message && alertes.message !== texte) texte = alertes.message + " " + texte;
  boite.hidden = !texte;
  $("etat-alertes-texte").textContent = texte.trim();
  bouton.hidden = !action;
  bouton.textContent = action;
}

function noteSeuil(slug) {
  const v = etat.seuils[slug];
  if (v) return alertes.actives ? `On vous prévient si le prix passe sous ${fcfa(v)}.` : "Activez les alertes dans l'onglet Favoris pour être prévenu.";
  return alertes.actives ? "Sans prix fixé, on vous prévient à chaque baisse." : "";
}

function changerSeuil() {
  const slug = etat.ficheOuverte;
  if (!slug) return;
  const v = Math.round(Number($("seuil-prix").value));
  if (Number.isFinite(v) && v > 0 && v <= 1e7) etat.seuils[slug] = v;
  else { delete etat.seuils[slug]; $("seuil-prix").value = ""; }
  ecrireStockage(CLE_SEUILS, etat.seuils);
  $("seuil-note").textContent = noteSeuil(slug);
  synchroniserAlertes();
}

// ---- Démarrage ----

function choisirVue() {
  const v = location.hash.replace("#", "");
  etat.vue = ["promos", "favoris", "panier", "chercher"].includes(v) ? v : "promos";
}

async function lireJSON(nom) {
  const r = await fetch(nom); // le serveur demande déjà de revérifier ces fichiers (_headers)
  if (!r.ok) throw new Error(`${nom} : ${r.status}`);
  return r.json();
}

function catalogueValide(c) {
  return c && typeof c.date === "string" && Array.isArray(c.produits) && Array.isArray(c.rayons);
}

function preparer(cat) {
  cat.produits = cat.produits.filter((p) => p && slugValide(p.s) && typeof p.n === "string" && Number.isFinite(p.p) && p.p > 0);
  const nbSous = Array.isArray(cat.sous) ? cat.sous.length : 0;
  cat.produits.forEach((p) => {
    p._n = sansAccents(p.n);
    p._mots = motsDe(p.n);
    if (!(Number.isInteger(p.sr) && p.sr >= 1 && p.sr <= nbSous)) delete p.sr;
    etat.parSlug.set(p.s, p);
  });
  etat.cat = cat;
}

async function demarrer() {
  chargerPreferences();
  lireChoixPanier();
  choisirVue();
  let cat = null;
  try { cat = await lireJSON("catalogue.json"); } catch { /* pas encore publié, ou hors ligne sans copie */ }
  if (!catalogueValide(cat)) {
    try { cat = await lireJSON("catalogue.exemple.json"); etat.exemple = true; } catch { cat = null; }
  }
  if (!catalogueValide(cat)) {
    $("date").textContent = "Pas de prix disponibles pour l'instant.";
    document.body.classList.remove("charge");
    return;
  }
  await new Promise((r) => setTimeout(r)); // couper le long travail en deux : lecture, puis affichage
  preparer(cat);
  $("date").textContent = `${cat.produits.length} produits · prix du ${dateLisible(cat.date)}`;
  const bandeau = $("bandeau");
  if (etat.exemple) { bandeau.textContent = "Données d'exemple : les vrais prix arrivent après le premier relevé."; bandeau.hidden = false; }
  else if (!navigator.onLine) { bandeau.textContent = `Hors connexion : prix du ${dateLisible(cat.date)}.`; bandeau.hidden = false; }
  dessiner();
  document.body.classList.remove("charge");

  // Ouverture depuis une notification : /?produit=…
  const produit = new URLSearchParams(location.search).get("produit");
  if (produit) {
    history.replaceState(null, "", location.pathname + location.hash);
    if (etat.parSlug.has(produit)) ouvrirFiche(produit);
  }
  abonnementActuel().then((sub) => {
    alertes.actives = !!sub;
    if (sub) envoyerAlertes(sub).catch(() => {});
    if (etat.vue === "favoris" || etat.ficheOuverte) dessiner();
  });

  // L'historique (courbes) n'est utile que pour les favoris et la fiche : on le lit quand le téléphone est libre.
  const plusTard = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  plusTard(() => chargerHistorique());
}

let historiqueEnCours = null;
function chargerHistorique() {
  if (!historiqueEnCours && etat.cat) {
    historiqueEnCours = lireJSON(etat.exemple ? "historique.exemple.json" : "historique.json")
      .then((h) => {
        if (h && Array.isArray(h.dates) && h.prix && typeof h.prix === "object") {
          etat.hist = h;
          if (etat.vue === "favoris" || etat.ficheOuverte) dessiner();
        }
      })
      .catch(() => { historiqueEnCours = null; /* les courbes attendront */ });
  }
  return historiqueEnCours;
}

window.addEventListener("hashchange", () => { choisirVue(); dessiner(); window.scrollTo(0, 0); });
window.addEventListener("popstate", () => { if (etat.ficheOuverte) fermerFiche(true); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fermerFiche(false); });
$("fermer").addEventListener("click", () => fermerFiche(false));
$("voile").addEventListener("click", () => fermerFiche(false));
$("fiche-suivre").addEventListener("click", () => { basculerFavori(etat.ficheOuverte); dessiner(); });
$("seuil-prix").addEventListener("change", changerSeuil);
$("offre-oui").addEventListener("click", async () => {
  $("offre-alertes").hidden = true;
  if ($("offre-oui").dataset.ios) { ecrireStockage(CLE_OFFRE, "ios"); return; }
  const res = await activerAlertes();
  alertes.message = MESSAGES_ALERTES[res] || "";
  dessiner();
});
$("offre-non").addEventListener("click", () => { $("offre-alertes").hidden = true; ecrireStockage(CLE_OFFRE, "plus-tard:" + Date.now()); });
$("etat-alertes-bouton").addEventListener("click", async () => {
  if (alertes.actives) { await arreterAlertes(); alertes.message = "Alertes arrêtées."; }
  else alertes.message = MESSAGES_ALERTES[await activerAlertes()] || "";
  dessiner();
});
$("fiche-panier").addEventListener("click", () => { changerPanier(etat.ficheOuverte, 1); dessiner(); });
$("plus-promos").addEventListener("click", () => { etat.promos.n += PAR_PAGE; dessiner(); });
$("plus-chercher").addEventListener("click", () => { etat.chercher.n += PAR_PAGE; dessiner(); });
$("ajouter-panier").addEventListener("click", () => { location.hash = "#chercher"; setTimeout(() => $("recherche").focus(), 50); });
$("panier-base").addEventListener("click", () => {
  etat.panier = null;
  try { localStorage.removeItem(CLE_PANIER); } catch { /* rien */ }
  dessiner();
});
$("copier-famille").addEventListener("click", copierFamille);
let attente;
$("recherche").addEventListener("input", (e) => {
  clearTimeout(attente);
  attente = setTimeout(() => { etat.chercher.texte = e.target.value; etat.chercher.n = PAR_PAGE; dessiner(); }, 150);
});

let invitation = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); invitation = e; $("installer").hidden = false; });
$("installer").addEventListener("click", async () => {
  if (!invitation) return;
  invitation.prompt();
  await invitation.userChoice;
  invitation = null;
  $("installer").hidden = true;
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

demarrer();
