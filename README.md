# Bon plan Auchan (PWA)

Application web installable sur le téléphone : les promos, l'évolution du prix de vos produits favoris
et le total de votre panier chez Auchan Sénégal. Mise à jour chaque samedi, consultable sans connexion.
En ligne : https://bonplan-auchan.netlify.app

## Écrans (mobile first, barre d'onglets en bas)
- **Promos** : tous les produits en promo, plus grosse remise d'abord, filtre par rayon.
- **Panier** : le panier de base (9 produits courants, 1 de chaque) ou le vôtre ; quantités modifiables,
  total et écart avec le relevé précédent. Pour chaque produit, les produits du même type moins chers
  (au kilo ou au litre quand on le connaît), avec un bouton Remplacer.
- **Paniers famille** : petite famille (4 à 5 personnes) et grande famille (10 à 12), les besoins d'un mois
  d'un foyer sénégalais ; produits choisis une fois par mois sur le prix normal, promos de la semaine signalées
  à côté, copie possible dans « Mon panier ».
- **Prix en 90 à 99** : dans les paniers, un badge ≈ donne le prix arrondi au-dessus (1 790 F ≈ 1 800 F).
- **Favoris** : les produits suivis (☆), avec une petite courbe de prix.
- **Chercher** : tout le catalogue (plus de 3 000 produits), recherche sans accents, filtre par rayon
  et par tranche de prix (500 F ou moins, 500 à 1 000 F, 1 000 à 2 000 F, 2 000 à 5 000 F, plus de 5 000 F),
  du moins cher au plus cher.
- **Fiche produit** : prix, prix normal, fin de promo, prix au kilo ou au litre, courbe des relevés,
  plus bas et plus haut prix, produits du même type moins chers, lien vers auchan.sn.

Favoris et panier restent sur le téléphone (localStorage), rien n'est envoyé.

## Photos
Les photos d'Auchan pèsent souvent près de 1 Mo. L'appli demande au CDN d'images de Netlify une version
réduite en WebP (`/.netlify/images`, autorisé dans `netlify.toml`), de quelques Ko. Le service worker garde
les 800 dernières sur le téléphone : chaque photo n'est téléchargée qu'une fois. Si la version réduite
échoue, l'appli affiche l'originale.

## Données
Le relevé (dépôt privé `auchan-promo`) publie chaque samedi `catalogue.json` et `historique.json` à côté de `public/`.
Pour mettre en ligne une nouvelle version de l'appli sans attendre samedi : dans `auchan-promo`, Actions,
« Run workflow » avec la case « appli seulement ».
Tant qu'il n'y en a pas, l'application montre `catalogue.exemple.json` avec un bandeau « Données d'exemple ».

## Demande à ton IA
- Dans Promos et Panier, une carte « Demande à ton IA » ouvre un volet : questions toutes faites (menu de fête,
  goûter, panier du mois) ou question libre ; ChatGPT et Perplexity s'ouvrent avec le message déjà écrit,
  pour Claude, Meta AI ou une autre IA le message est copié. Le bloc est dans `public/demande-ia.js`.
- La page `/ia/` (« Connecte ton IA à Bon plan ») est le lien à partager : le même bloc, et pour les IA la liste des pages.
- `scripts/ia.mjs` écrit à chaque mise en ligne, depuis `catalogue.json` : `llms.txt`, `ia/index.html`,
  `ia/promos.md`, `ia/paniers.md`, `ia/rayons/*.md` (un long rayon est coupé par sous-rayon) et `ia/prix.csv`.
  Seulement les prix de la semaine, rien de l'historique. Tests : `node --test scripts/ia.test.mjs`.
- Ce sont des fichiers statiques : le CDN de Netlify les garde jusqu'à la mise en ligne suivante,
  le navigateur ou l'IA une heure (`_headers`), compressés par Netlify.
- Pour les agents (Claude Code, opencode…) : `AGENTS.md` et `skills/bon-plan-auchan/SKILL.md`.

## Essayer en local
```
cd public && python3 -m http.server 8000
```
puis ouvrir http://localhost:8000.

## Fichiers
- `index.html`, `style.css`, `app.js` : l'application
- `sw.js` : hors connexion (changer `VERSION` à chaque modification de l'application)
- `manifest.webmanifest`, `icons/` : installation sur Android
- `_headers` : `catalogue.json`, `historique.json` et `sw.js` jamais gardés en cache par Netlify

## Aperçu de partage

`partage.png` (1200 × 630) est l'image qui s'affiche quand on partage le lien sur WhatsApp, Facebook ou X.
Le relevé la refait chaque samedi avec les chiffres de la semaine (nombre de promos, 3 plus grosses remises,
panier famille du mois) ; celle du dépôt n'est qu'une image de secours sans chiffres.

## Alertes de prix et invitation

- Après le premier favori, l'appli propose d'être prévenu quand un prix baisse. Dans la fiche d'un favori, on peut fixer un prix sous lequel être prévenu. L'onglet Favoris permet d'activer ou d'arrêter les alertes.
- Sur iPhone, les notifications ne marchent que si l'appli est ajoutée à l'écran d'accueil (iOS 16.4 ou plus) ; l'appli l'explique.
- Le serveur : `netlify/functions/alertes.mjs` (inscription) et `netlify/functions/envoi-alertes.mjs` (envoi après chaque relevé), règles dans `netlify/lib/alertes.mjs`.
- Tests : `node --test netlify/lib/alertes.test.mjs` et `node --experimental-test-module-mocks --test netlify/lib/fonctions.test.mjs`.
- « Inviter un proche » ouvre WhatsApp avec un message court et le lien du site.
