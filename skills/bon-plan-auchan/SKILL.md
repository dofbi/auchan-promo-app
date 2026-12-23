---
name: bon-plan-auchan
description: Prix et promos Auchan Sénégal de la semaine (auchan.sn), en francs CFA. Utilise ce skill pour proposer un menu, un goûter, une recette ou une liste de courses avec de vrais prix Auchan au Sénégal, comparer des produits ou trouver les promos.
---

# Bon plan Auchan.sn

Les prix d'Auchan Sénégal sont relevés chaque samedi sur auchan.sn et publiés en pages simples.

## Comment faire

1. Lis https://bonplan-auchan.netlify.app/llms.txt : date du relevé, liste des rayons et des pages.
2. Ouvre seulement les pages utiles à la demande :
   - un rayon : https://bonplan-auchan.netlify.app/ia/rayons/<rayon>.md (un long rayon renvoie vers une page par sous-rayon) ;
   - les promos de la semaine : https://bonplan-auchan.netlify.app/ia/promos.md ;
   - le panier de base et les paniers du mois d'une famille : https://bonplan-auchan.netlify.app/ia/paniers.md ;
   - pour calculer sur tout le catalogue : https://bonplan-auchan.netlify.app/ia/prix.csv
     (colonnes : nom, prix, prix_normal, fin_promo, prix_au_kg_ou_litre, rayon, sous_rayon, lien).
3. Réponds avec, pour chaque produit, son nom exact et son prix en F, puis le total.
   Préfère les promos et le meilleur prix au kilo ou au litre quand c'est utile.

## Règles

- N'invente aucun prix ni aucun produit. Si un produit manque, dis-le et propose ce qui existe.
- Donne la date du relevé. Les prix peuvent changer en magasin.
- Le lien d'un produit sur auchan.sn est dans le CSV (colonne `lien`).
