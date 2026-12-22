# Panier Auchan Sénégal (PWA)

Application web installable sur le téléphone : le prix du panier de base et les meilleures promos Auchan Sénégal, mis à jour chaque semaine, consultable sans connexion.

## Comment ça marche
- Ce dépôt ne contient que l'application (`public/`). Elle lit un fichier `prix.json`.
- `prix.json` est produit chaque samedi par le relevé (dépôt privé `auchan-promo`), qui publie `public/` + `prix.json` sur Netlify.
- Tant qu'aucun relevé n'est publié, l'application affiche `prix.exemple.json` avec un bandeau « Données d'exemple ».
- Hors connexion, le service worker sert l'application et le dernier `prix.json` reçu.
- ☆ permet de suivre des produits (gardés sur le téléphone) et d'afficher leur total.

## Essayer en local
```
cd public && python3 -m http.server 8000
```
puis ouvrir http://localhost:8000.

## Fichiers
- `index.html`, `style.css`, `app.js` : l'application
- `sw.js` : fonctionnement hors connexion (changer `VERSION` à chaque modification de l'application)
- `manifest.webmanifest`, `icons/` : installation sur Android
- `_headers` : `prix.json` et `sw.js` jamais gardés en cache par Netlify
