# AGENTS.md : Bon plan Auchan.sn

Ce dépôt contient l'appli web Bon plan Auchan.sn (https://bonplan-auchan.netlify.app) : les prix et promos
d'Auchan Sénégal, relevés chaque samedi sur auchan.sn.

## Répondre à une question sur les prix (menu, goûter, recette, courses)

Tu n'as pas besoin du code. Lis les prix de la semaine en ligne :

1. https://bonplan-auchan.netlify.app/llms.txt : le guide et la liste des pages.
2. Ouvre seulement les pages utiles :
   - les rayons : https://bonplan-auchan.netlify.app/ia/rayons/<rayon>.md (liste dans llms.txt) ;
   - les promos : https://bonplan-auchan.netlify.app/ia/promos.md ;
   - les paniers de courses : https://bonplan-auchan.netlify.app/ia/paniers.md ;
   - tout le catalogue en CSV, pour calculer : https://bonplan-auchan.netlify.app/ia/prix.csv.
3. Garde le nom exact des produits et leur prix en francs CFA (F), donne le total, et n'invente aucun prix.
   Les prix peuvent changer en magasin.

Ces pages ne donnent que les prix de la semaine, pas l'historique.
Le skill `skills/bon-plan-auchan/SKILL.md` dit la même chose pour les agents qui chargent des skills.

## Travailler sur le code

- `public/` : l'appli (HTML, CSS et JavaScript sans framework), servie telle quelle par Netlify.
- `public/demande-ia.js` : le bloc « Demande à ton IA », partagé par l'appli et la page `/ia/`.
- `scripts/ia.mjs` : écrit `llms.txt` et `ia/` à partir de `catalogue.json`, au moment de la mise en ligne.
  Tests : `node --test scripts/ia.test.mjs`.
- `netlify/functions/` : les alertes de prix.
- Les données (`catalogue.json`, `historique.json`) viennent du relevé du samedi, dans un dépôt privé.
  En local, l'appli lit `catalogue.exemple.json`.
- Essayer en local : `cd public && python3 -m http.server 8000`.
- Après un changement de fichier de l'appli, monter `VERSION` dans `public/sw.js`.
