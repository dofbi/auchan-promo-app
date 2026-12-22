"use strict";

const CLE_SUIVIS = "produits-suivis";
const cle = (p) => p.url || p.nom;
const norme = (t) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const fcfa = (n) => new Intl.NumberFormat("fr-FR").format(n).replace(/\u202f|\u00a0/g, " ") + " F";

let donnees = null;
let suivis = new Set(JSON.parse(localStorage.getItem(CLE_SUIVIS) || "[]"));

// prix.json est publié chaque semaine par le relevé. Sans lui (premier déploiement),
// on affiche le fichier d'exemple avec un bandeau.
async function charger() {
  try {
    const r = await fetch("prix.json", { cache: "no-cache" });
    if (r.ok) return { json: await r.json(), exemple: false };
  } catch (_) {
    // hors connexion : le service worker a déjà essayé son cache
  }
  const r = await fetch("prix.exemple.json");
  return { json: await r.json(), exemple: true };
}

function dateLongue(iso) {
  const d = new Date(iso + "T12:00:00");
  if (isNaN(d)) return iso;
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function badges(p) {
  const out = [];
  if (p.remise) out.push(["promo", `Promo -${p.remise} %`]);
  if (p.variation < 0) out.push(["baisse", `Baisse de ${fcfa(-p.variation)}`]);
  if (p.variation > 0) out.push(["hausse", `Hausse de ${fcfa(p.variation)}`]);
  if (p.plus_bas) out.push(["bas", "Plus bas prix relevé"]);
  if (p.promo_douteuse) out.push(["doute", "Ancien prix jamais vu"]);
  return out;
}

function ligne(p) {
  const li = document.getElementById("modele-produit").content.firstElementChild.cloneNode(true);
  const lien = li.querySelector(".nom");
  lien.textContent = p.nom;
  if (p.url && p.url.startsWith("https://www.auchan.sn/")) lien.href = p.url;
  li.querySelector(".actuel").textContent = fcfa(p.prix);
  li.querySelector(".barre").textContent = p.prix_barre ? fcfa(p.prix_barre) : "";
  const zone = li.querySelector(".badges");
  for (const [classe, texte] of badges(p)) {
    const b = document.createElement("span");
    b.className = "badge " + classe;
    b.textContent = texte;
    zone.append(b);
  }
  const etoile = li.querySelector(".etoile");
  const actif = suivis.has(cle(p));
  etoile.textContent = actif ? "★" : "☆";
  etoile.classList.toggle("active", actif);
  etoile.setAttribute("aria-pressed", String(actif));
  etoile.addEventListener("click", () => {
    suivis.has(cle(p)) ? suivis.delete(cle(p)) : suivis.add(cle(p));
    localStorage.setItem(CLE_SUIVIS, JSON.stringify([...suivis]));
    afficher();
  });
  return li;
}

function remplir(id, produits, vide) {
  const ul = document.getElementById(id);
  ul.replaceChildren();
  if (!produits.length) {
    const li = document.createElement("li");
    li.className = "vide";
    li.textContent = vide;
    ul.append(li);
    return;
  }
  produits.forEach((p) => ul.append(ligne(p)));
}

function afficher() {
  if (!donnees) return;
  const { panier, promos } = donnees;

  document.getElementById("date").textContent = "Prix du " + dateLongue(donnees.date);
  document.getElementById("total").textContent = fcfa(panier.total);
  const eco = document.getElementById("economie");
  eco.textContent =
    panier.economie > 0 ? `${fcfa(panier.economie)} de moins qu'au relevé précédent`
    : panier.economie < 0 ? `${fcfa(-panier.economie)} de plus qu'au relevé précédent`
    : `${panier.produits.length} produits`;

  remplir("panier", panier.produits, "Aucun prix relevé cette semaine.");

  const filtre = norme(document.getElementById("recherche").value.trim());
  remplir("promos", promos.filter((p) => norme(p.nom).includes(filtre)), "Aucune promo trouvée.");

  // Produits suivis : on les retrouve dans le panier ou les promos de cette semaine.
  const tous = new Map([...panier.produits, ...promos].map((p) => [cle(p), p]));
  const mes = [...suivis].map((u) => tous.get(u)).filter(Boolean);
  document.getElementById("mes-produits-bloc").hidden = mes.length === 0;
  document.getElementById("mon-total").textContent = mes.length ? fcfa(mes.reduce((s, p) => s + p.prix, 0)) : "";
  remplir("mes-produits", mes, "");
}

function bandeau(texte) {
  const b = document.getElementById("bandeau");
  b.textContent = texte;
  b.hidden = !texte;
}

function etatConnexion(exemple) {
  if (exemple) bandeau("Données d'exemple : le premier relevé n'est pas encore publié.");
  else if (!navigator.onLine) bandeau("Hors connexion : prix du dernier relevé enregistré.");
  else bandeau("");
}

async function demarrer() {
  try {
    const { json, exemple } = await charger();
    donnees = json;
    afficher();
    etatConnexion(exemple);
    window.addEventListener("online", () => etatConnexion(exemple));
    window.addEventListener("offline", () => etatConnexion(exemple));
  } catch (e) {
    document.getElementById("date").textContent = "Prix indisponibles";
    bandeau("Impossible de charger les prix. Ouvrez l'application une fois avec une connexion.");
  }
}

document.getElementById("recherche").addEventListener("input", afficher);

// Bouton « Installer » quand Android le propose.
let invite = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  invite = e;
  document.getElementById("installer").hidden = false;
});
document.getElementById("installer").addEventListener("click", async () => {
  if (!invite) return;
  invite.prompt();
  await invite.userChoice;
  invite = null;
  document.getElementById("installer").hidden = true;
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}
demarrer();
