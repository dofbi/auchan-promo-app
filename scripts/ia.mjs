// Pages des prix de la semaine pour les IA (ChatGPT, Claude, Perplexity, agents…).
// Lancé au moment de la mise en ligne, après la copie de catalogue.json dans public/ :
//   node scripts/ia.mjs [dossier=public] [catalogue=<dossier>/catalogue.json]
// Écrit dans <dossier> : llms.txt, ia/index.html, ia/promos.md, ia/paniers.md, ia/rayons/*.md, ia/prix.csv.
// Seulement les prix de la semaine : rien de l'historique (réservé à plus tard).
// Fichiers statiques, servis par le CDN de Netlify ; chaque mise en ligne les remplace tous.
import fs from "node:fs";
import path from "node:path";

// Adresse écrite dans les pages. Pour un brouillon, SITE_IA donne l'adresse du brouillon (ex. https://brouillon--bonplan-auchan.netlify.app).
const PROD = "https://bonplan-auchan.netlify.app";
export const SITE = /^https:\/\/([a-z0-9-]+--)?bonplan-auchan\.netlify\.app$/.test(process.env.SITE_IA || "") ? process.env.SITE_IA : PROD;
const MAX_PAR_PAGE = 300; // au-delà, un rayon est coupé en une page par sous-rayon (pages courtes à lire pour une IA)

// ---- Textes (mêmes règles que nomLisible dans public/app.js) ----

const UNITES = { kg: "kg", g: "g", gr: "g", grs: "g", mg: "mg", ml: "ml", cl: "cl", dl: "dl", l: "L", lt: "L", ltr: "L", litre: "L", litres: "L" };
const SIGLES = new Set(["UHT", "VIP", "XL", "XXL", "PET", "BBQ", "3D"]);
export function nomLisible(n) {
  let s = String(n).replace(/\s+/g, " ").trim();
  const lettres = s.match(/\p{L}/gu) || [];
  const maj = lettres.filter((c) => c !== c.toLowerCase()).length;
  if (lettres.length >= 3 && maj / lettres.length >= 0.6) s = s.toLowerCase();
  else s = s.replace(/\p{Lu}{3,}(?![\p{Ll}])/gu, (m) => (SIGLES.has(m) ? m : m.toLowerCase()));
  s = s.replace(/(\d)\s*x\s*(\d)/gi, "$1 x $2");
  s = s.replace(/(\d)\s*(kg|grs|gr|g|mg|ml|cl|dl|litres|litre|ltr|lt|l)(?![\p{L}])/giu, (m, d, u) => `${d} ${UNITES[u.toLowerCase()]}`);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Pour un fichier Markdown : une seule ligne, sans caractères de mise en forme gênants.
function propre(s) {
  return String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[<>`|]/g, " ").replace(/\s+/g, " ").trim();
}

export const nbProduits = (n) => `${n} produit${n > 1 ? "s" : ""}`;

export function fcfa(n) {
  return `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} F`;
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export function dateLongue(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  const [a, m, j] = iso.split("-").map(Number);
  return `${j === 1 ? "1er" : j} ${MOIS[m - 1]} ${a}`;
}

export function sansAccents(s) {
  return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function nomFichier(s) {
  return sansAccents(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "autres";
}

// ---- Prix au kilo ou au litre ----
// Lu d'abord dans le nom (« 75 cl », « 6 x 1,5 L »), plus sûr que l'unité donnée par le site.

const enBase = { kg: ["kg", 1], g: ["kg", 1000], gr: ["kg", 1000], grs: ["kg", 1000], l: ["L", 1], lt: ["L", 1], litre: ["L", 1], litres: ["L", 1], cl: ["L", 100], ml: ["L", 1000] };
const nombre = (s) => Number(String(s).replace(",", "."));
// Fin d'unité : pas suivie d'une lettre (« 6 légumes » n'est pas « 6 L »).
const FIN = String.raw`(?![\p{L}\d])`;
const UNITE = String.raw`(kg|grs?|g|litres?|lt|l|cl|ml)`;
const NB = String.raw`(\d+(?:[.,]\d+)?)`;
const LOT1 = new RegExp(String.raw`(\d+)\s*[x*×]\s*${NB}\s*${UNITE}${FIN}`, "iu");
const LOT2 = new RegExp(String.raw`${NB}\s*${UNITE}\s*[x*×]\s*(\d+)${FIN}`, "iu");
const SEUL = new RegExp(String.raw`${NB}\s*${UNITE}${FIN}`, "iu");
export function mesure(p) {
  const nom = String(p.n || "");
  let m = nom.match(LOT1);
  if (m && enBase[m[3].toLowerCase()]) { const [u, d] = enBase[m[3].toLowerCase()]; return { unite: u, qte: (nombre(m[1]) * nombre(m[2])) / d, lot: nombre(m[1]) }; }
  m = nom.match(LOT2);
  if (m && enBase[m[2].toLowerCase()]) { const [u, d] = enBase[m[2].toLowerCase()]; return { unite: u, qte: (nombre(m[1]) * nombre(m[3])) / d, lot: nombre(m[3]) }; }
  m = nom.match(SEUL);
  if (m && enBase[m[2].toLowerCase()]) { const [u, d] = enBase[m[2].toLowerCase()]; const q = nombre(m[1]) / d; if (q > 0) return { unite: u, qte: q }; }
  const u = String(p.u || "").toLowerCase();
  const q = Number(p.q);
  if (q > 0 && enBase[u]) { const [un, d] = enBase[u]; return { unite: un, qte: q / d }; }
  return null;
}

// Prix au kilo ou au litre, seulement quand il est vraisemblable :
// un nom mal écrit (« 0.25 cl », « 33 3 g ») ou un lot vendu à la pièce
// donnerait un chiffre faux, et une IA le répéterait. Dans le doute, rien.
export function prixUnite(p) {
  const m = mesure(p);
  if (!m || !(m.qte > 0) || Math.abs(m.qte - 1) < 1e-9) return "";
  if (m.lot && p.p / m.lot < 50) return "";
  const v = p.p / m.qte;
  if (!(v >= 100) || v > 200_000) return "";
  return `${fcfa(v)} le ${m.unite}`;
}

// ---- Lecture du catalogue ----

export function lireCatalogue(cat) {
  if (!cat || !/^\d{4}-\d{2}-\d{2}$/.test(cat.date || "") || !Array.isArray(cat.produits)) throw new Error("catalogue illisible");
  const rayons = Array.isArray(cat.rayons) ? cat.rayons.map(propre) : [];
  const sous = Array.isArray(cat.sous) ? cat.sous.map(propre) : [];
  const produits = [];
  for (const x of cat.produits) {
    if (!x || typeof x.s !== "string" || !/^[a-z0-9-]{1,200}$/.test(x.s) || !(Number(x.p) > 0)) continue;
    const p = {
      s: x.s, n: x.n, nom: propre(nomLisible(x.n || x.s)), p: Math.round(Number(x.p)),
      rayon: rayons[x.r] || "Autres", sous: (Number.isInteger(x.sr) && sous[x.sr - 1]) || "",
      u: x.u, q: x.q,
    };
    if (Number(x.pn) > p.p) { p.pn = Math.round(Number(x.pn)); if (/^\d{4}-\d{2}-\d{2}$/.test(x.f || "")) p.f = x.f; }
    produits.push(p);
  }
  if (!produits.length) throw new Error("catalogue vide");
  // Par rayon, puis sous-rayon (les produits sans sous-rayon à la fin), puis nom.
  produits.sort((a, b) => a.rayon.localeCompare(b.rayon, "fr") || (!a.sous - !b.sous) || a.sous.localeCompare(b.sous, "fr") || a.nom.localeCompare(b.nom, "fr"));
  return { date: cat.date, produits, parSlug: new Map(produits.map((p) => [p.s, p])), panier: Array.isArray(cat.panier) ? cat.panier : [], familles: Array.isArray(cat.familles) ? cat.familles : [] };
}

const remise = (p) => (p.pn ? Math.round((100 * (p.pn - p.p)) / p.pn) : 0);

export function ligne(p) {
  let t = `- ${p.nom} : ${fcfa(p.p)}`;
  if (p.pn) t += ` (promo -${remise(p)} %, au lieu de ${fcfa(p.pn)}${p.f ? `, jusqu'au ${dateLongue(p.f)}` : ""})`;
  const u = prixUnite(p);
  if (u) t += `, soit ${u}`;
  return t;
}

// ---- Pages ----

function entete(titre, c, n) {
  return `# ${titre}\n\nPrix Auchan Sénégal relevés le ${dateLongue(c.date)} sur auchan.sn, en francs CFA (F). ${n} produit${n > 1 ? "s" : ""}.\n` +
    `Les prix peuvent changer en magasin. N'invente aucun prix : si un produit n'est pas ici, dis-le.\n` +
    `Sommaire de tous les rayons : ${SITE}/ia/\n`;
}

function sections(liste) {
  const parSous = new Map();
  for (const p of liste) {
    const k = p.sous || "Autres produits";
    if (!parSous.has(k)) parSous.set(k, []);
    parSous.get(k).push(p);
  }
  if (parSous.size < 2) return `\n${liste.map(ligne).join("\n")}\n`;
  let t = "";
  for (const [s, ps] of parSous) t += `\n## ${s}\n\n${ps.map(ligne).join("\n")}\n`;
  return t;
}

export function construire(cat) {
  const c = lireCatalogue(cat);
  const fichiers = new Map(); // chemin relatif → contenu
  const rayons = new Map();
  for (const p of c.produits) {
    if (!rayons.has(p.rayon)) rayons.set(p.rayon, []);
    rayons.get(p.rayon).push(p);
  }

  // Rayons (une page, ou une page par sous-rayon si le rayon est long)
  const sommaire = [];
  const noms = new Set();
  const unique = (base) => { let n = base, i = 2; while (noms.has(n)) n = `${base}-${i++}`; noms.add(n); return n; };
  for (const [r, liste] of rayons) {
    const f = unique(nomFichier(r));
    const entree = { rayon: r, n: liste.length, promos: liste.filter((p) => p.pn).length, url: `${SITE}/ia/rayons/${f}.md`, sous: [] };
    const nbSous = new Set(liste.map((p) => p.sous || "")).size;
    if (liste.length <= MAX_PAR_PAGE || nbSous < 2) { // sans sous-rayons connus, couper n'aiderait pas à trouver un produit
      fichiers.set(`ia/rayons/${f}.md`, entete(`Rayon ${r}`, c, liste.length) + sections(liste));
    } else {
      const parSous = new Map();
      for (const p of liste) { const k = p.sous || "Autres produits"; if (!parSous.has(k)) parSous.set(k, []); parSous.get(k).push(p); }
      let t = entete(`Rayon ${r}`, c, liste.length) + `\nCe rayon est long : il est coupé en une page par sous-rayon. Ouvre seulement celles dont tu as besoin.\n\n`;
      for (const [s, ps] of parSous) {
        const fs2 = unique(`${f}--${nomFichier(s)}`);
        const url = `${SITE}/ia/rayons/${fs2}.md`;
        fichiers.set(`ia/rayons/${fs2}.md`, entete(`${r} : ${s}`, c, ps.length) + `\n${ps.map(ligne).join("\n")}\n`);
        entree.sous.push({ nom: s, n: ps.length, url });
        t += `- ${s} (${nbProduits(ps.length)}) : ${url}\n`;
      }
      fichiers.set(`ia/rayons/${f}.md`, t);
    }
    sommaire.push(entree);
  }

  // Promos de la semaine, plus grosse remise d'abord, par rayon
  const promos = c.produits.filter((p) => p.pn);
  let tp = entete("Promos de la semaine", c, promos.length);
  for (const [r, liste] of rayons) {
    const ps = liste.filter((p) => p.pn).sort((a, b) => remise(b) - remise(a) || a.p - b.p);
    if (ps.length) tp += `\n## ${r}\n\n${ps.map(ligne).join("\n")}\n`;
  }
  fichiers.set("ia/promos.md", tp);

  // Paniers
  fichiers.set("ia/paniers.md", paniers(c));

  // Tout le catalogue en CSV, pour les agents qui calculent (une ligne par produit)
  const champ = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = ["nom,prix,prix_normal,fin_promo,prix_au_kg_ou_litre,rayon,sous_rayon,lien"];
  for (const p of c.produits) {
    csv.push([p.nom, p.p, p.pn || "", p.f || "", prixUnite(p), p.rayon, p.sous, `https://www.auchan.sn/produit/${p.s}`].map(champ).join(","));
  }
  fichiers.set("ia/prix.csv", csv.join("\n") + "\n");

  fichiers.set("llms.txt", llms(c, sommaire, promos.length));
  fichiers.set("ia/index.html", page(c, sommaire, promos.length));
  return fichiers;
}

function paniers(c) {
  let t = `# Paniers de courses\n\nPrix Auchan Sénégal relevés le ${dateLongue(c.date)} sur auchan.sn, en francs CFA (F).\nSommaire de tous les rayons : ${SITE}/ia/\n`;
  const base = c.panier.map((s) => c.parSlug.get(s)).filter(Boolean);
  if (base.length) {
    t += `\n## Panier de base (${base.length} produits courants, 1 de chaque)\n\n${base.map(ligne).join("\n")}\n\nTotal : ${fcfa(base.reduce((a, p) => a + p.p, 0))}\n`;
  }
  for (const f of c.familles) {
    if (!f || !Array.isArray(f.lignes)) continue;
    let total = 0, semaine = 0;
    const lignes = [];
    for (const l of f.lignes) {
      const p = c.parSlug.get(l.s);
      const n = Number.isInteger(l.n) && l.n > 0 && l.n < 100 ? l.n : 0;
      if (!p || !n) { lignes.push(`- ${propre(l.b)} : pas de produit adapté cette semaine`); continue; }
      const m = mesure(p);
      const q = Number(l.q) > 0 && m ? ` (${String(l.q).replace(".", ",")} ${m.unite} pour le mois)` : "";
      total += n * p.p;
      let t2 = `- ${propre(l.b)}${q} : ${n} × ${p.nom} à ${fcfa(p.p)} = ${fcfa(n * p.p)}`;
      const promo = c.parSlug.get(l.ps);
      const pq = Number.isInteger(l.pq) && l.pq > 0 && l.pq < 100 ? l.pq : 0;
      if (promo && pq && pq * promo.p < n * p.p) {
        semaine += pq * promo.p;
        t2 += `. Cette semaine, moins cher en promo : ${pq} × ${promo.nom} à ${fcfa(promo.p)} = ${fcfa(pq * promo.p)}${promo.f ? `, jusqu'au ${dateLongue(promo.f)}` : ""}`;
      } else semaine += n * p.p;
      lignes.push(t2);
    }
    t += `\n## ${propre(f.nom)} (${propre(f.personnes)}), besoins d'un mois\n\nPour chaque besoin, le produit le moins cher sur son prix normal, choisi pour le mois.\n\n${lignes.join("\n")}\n\nTotal du mois : ${fcfa(total)}`;
    if (semaine < total) t += `. Avec les promos de cette semaine : ${fcfa(semaine)}`;
    t += "\n";
  }
  return t;
}

function llms(c, sommaire, nbPromos) {
  let t = `# Bon plan Auchan.sn\n\n> Les prix Auchan Sénégal de la semaine, relevés le ${dateLongue(c.date)} sur auchan.sn : ${c.produits.length} produits, dont ${nbPromos} en promo. Prix en francs CFA (F), mis à jour chaque samedi.\n\n`;
  t += `Pour répondre à une demande (menu, goûter, recette, liste de courses), ouvre seulement les rayons utiles, garde le nom exact des produits et leur prix, et donne le total. N'invente aucun prix. Les prix peuvent changer en magasin.\n\n`;
  t += `## Pages\n\n- [Sommaire](${SITE}/ia/) : comment utiliser ces pages et la liste des rayons\n- [Promos de la semaine](${SITE}/ia/promos.md)\n- [Paniers de courses](${SITE}/ia/paniers.md) : panier de base et paniers du mois pour une famille\n\n## Rayons\n\n`;
  for (const r of sommaire) t += `- [${r.rayon}](${r.url}) : ${nbProduits(r.n)}\n`;
  t += `\n## Optional\n\n- [Tous les produits en CSV](${SITE}/ia/prix.csv) : nom, prix, prix normal, fin de promo, prix au kg ou au litre, rayon, lien auchan.sn\n- [L'appli Bon plan Auchan.sn](${SITE}/)\n`;
  return t;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function page(c, sommaire, nbPromos) {
  const rayons = sommaire.map((r) => `<li><a href="${esc(r.url)}">${esc(r.rayon)}</a> : ${nbProduits(r.n)}${r.promos ? `, ${r.promos} en promo` : ""}</li>`).join("\n        ");
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Connecte ton IA à Bon plan Auchan.sn</title>
  <meta name="description" content="Demande à ChatGPT, Claude ou une autre IA un menu, un goûter ou ta liste de courses, avec les prix Auchan Sénégal de la semaine.">
  <meta name="theme-color" content="#0b7a3b">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Bon plan Auchan.sn">
  <meta property="og:title" content="Connecte ton IA à Bon plan Auchan.sn">
  <meta property="og:description" content="Un menu de fête, un goûter, les courses du mois : ton IA répond avec les prix Auchan de la semaine.">
  <meta property="og:url" content="${SITE}/ia/">
  <meta property="og:image" content="${SITE}/partage.png">
  <link rel="icon" href="/icons/icon-192.png" type="image/png">
  <link rel="alternate" type="text/markdown" href="${SITE}/llms.txt" title="Guide pour les IA">
  <link rel="stylesheet" href="/style.css">
  <script src="/demande-ia.js" defer></script>
</head>
<body class="page-ia">
  <header class="entete">
    <div>
      <p class="titre"><a href="/">Bon plan Auchan<span class="sn">.sn</span></a></p>
      <p class="sous-titre">Prix du ${esc(dateLongue(c.date))}</p>
    </div>
  </header>
  <main>
    <h1>Connecte ton IA à Bon plan</h1>
    <p>Demande à ChatGPT, Claude ou une autre IA une idée de menu, de goûter ou de courses. Elle te répond avec les prix Auchan de cette semaine.</p>
    <ol class="etapes">
      <li>Choisis une question, ou écris la tienne.</li>
      <li>Ouvre ton IA : avec ChatGPT et Perplexity, le message est déjà écrit. Pour Claude, Meta AI ou une autre, copie-le puis colle-le.</li>
      <li>Lis la réponse : chaque produit avec son prix, et le total.</li>
    </ol>
    <div id="demande-ia" class="carte demande-ia"></div>
    <p class="note"><a href="/">Ouvrir l'appli Bon plan Auchan.sn</a></p>

    <section class="pour-ia" aria-labelledby="pour-ia">
      <h2 id="pour-ia">Pour les IA</h2>
      <p>Prix Auchan Sénégal relevés le ${esc(dateLongue(c.date))} sur auchan.sn : ${c.produits.length} produits, dont ${nbPromos} en promo. Prix en francs CFA (F), mis à jour chaque samedi.</p>
      <p>Pour répondre, ouvre seulement les pages utiles ci-dessous. Garde le nom exact des produits et leur prix, puis donne le total. N'invente aucun prix : si un produit manque, dis-le. Les prix peuvent changer en magasin.</p>
      <ul>
        <li><a href="${SITE}/ia/promos.md">Promos de la semaine</a></li>
        <li><a href="${SITE}/ia/paniers.md">Paniers de courses</a> : panier de base et paniers du mois pour une famille</li>
      </ul>
      <h3>Rayons</h3>
      <ul>
        ${rayons}
      </ul>
      <p>Pour les agents : <a href="${SITE}/llms.txt">llms.txt</a> et <a href="${SITE}/ia/prix.csv">tous les produits en CSV</a>.</p>
    </section>
  </main>
  <p id="toast" class="toast" role="status" hidden></p>
</body>
</html>
`;
}

// ---- Écriture ----

export function ecrire(dossier, fichiers) {
  fs.rmSync(path.join(dossier, "ia"), { recursive: true, force: true });
  for (const [rel, contenu] of fichiers) {
    const f = path.join(dossier, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, contenu);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dossier = process.argv[2] || "public";
  const source = process.argv[3] || path.join(dossier, "catalogue.json");
  const fichiers = construire(JSON.parse(fs.readFileSync(source, "utf8")));
  ecrire(dossier, fichiers);
  let total = 0;
  for (const [, c] of fichiers) total += Buffer.byteLength(c);
  const plusGros = [...fichiers].sort((a, b) => Buffer.byteLength(b[1]) - Buffer.byteLength(a[1]))[0];
  console.log(`Pages IA : ${fichiers.size} fichiers, ${Math.round(total / 1024)} Ko, le plus gros ${plusGros[0]} (${Math.round(Buffer.byteLength(plusGros[1]) / 1024)} Ko)`);
}
