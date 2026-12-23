import { test } from "node:test";
import assert from "node:assert/strict";
import { lireAbonne, alertesPour, message, prixDuCatalogue, cleAbonne } from "./alertes.mjs";

const abo = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: { p256dh: "BNcR_Xyz-1", auth: "tBHI-2" } };

test("abonné valide, favoris et seuils nettoyés", () => {
  const a = lireAbonne({ abonnement: abo, favoris: ["riz-25kg", "riz-25kg", "../x", 3], seuils: { "riz-25kg": 15000, autre: 10, "huile": 1.5 } });
  assert.deepEqual(a.favoris, ["riz-25kg"]);
  assert.deepEqual(a.seuils, { "riz-25kg": 15000 });
});

test("adresses d'envoi refusées", () => {
  for (const e of ["http://fcm.googleapis.com/x", "https://exemple.com/x", "https://fcm.googleapis.com.evil.com/x", "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x"]) {
    assert.equal(lireAbonne({ abonnement: { ...abo, endpoint: e } }), null, e);
  }
  assert.ok(lireAbonne({ abonnement: { ...abo, endpoint: "https://web.push.apple.com/QGx" } }));
  assert.equal(lireAbonne({ abonnement: { ...abo, keys: { p256dh: "a b", auth: "x" } } }), null);
});

const prix = prixDuCatalogue({ produits: [
  { s: "riz", n: "Riz brisé 25 kg", p: 14500 },
  { s: "huile", n: "Huile 5 L", p: 5990 },
  { s: "sucre", n: "Sucre 1 kg", p: 690 },
] });

test("baisse, seuil franchi, rien d'autre", () => {
  const a = { favoris: ["riz", "huile", "sucre", "absent"], seuils: { huile: 6000, sucre: 700 } };
  const r = alertesPour(a, prix, { riz: 15500, huile: 6200, sucre: 690 });
  assert.deepEqual(r.map((x) => x.s), ["riz", "huile"]);
  assert.equal(r[0].avant, 15500);
  assert.equal(r[1].seuil, 6000); // 6200 -> 5990 : baisse de 3,4 % et seuil franchi
});

test("pas de nouvelle alerte si on était déjà sous le seuil", () => {
  const r = alertesPour({ favoris: ["sucre"], seuils: { sucre: 700 } }, prix, { sucre: 690 });
  assert.equal(r.length, 0);
});

test("petite baisse ignorée", () => {
  assert.equal(alertesPour({ favoris: ["riz"], seuils: {} }, prix, { riz: 14600 }).length, 0);
});

test("premier relevé : seulement les seuils", () => {
  const r = alertesPour({ favoris: ["riz", "sucre"], seuils: { sucre: 700 } }, prix, null);
  assert.deepEqual(r.map((x) => x.s), ["sucre"]);
});

test("messages", () => {
  const un = message([{ s: "riz", n: "Riz brisé 25 kg", p: 14500, avant: 15500 }]);
  assert.equal(un.titre, "Riz brisé 25 kg : 14 500 F");
  assert.equal(un.texte, "Le prix a baissé de 1 000 F, il était à 15 500 F.");
  assert.equal(un.url, "/?produit=riz");
  const plusieurs = message([1, 2, 3, 4].map((i) => ({ s: "p" + i, n: "Produit " + i, p: 1000 * i, avant: 2000 * i })));
  assert.equal(plusieurs.titre, "4 de vos favoris sont moins chers");
  assert.ok(plusieurs.texte.endsWith("…"));
  assert.equal(message([]), null);
});

test("clé d'abonné stable", async () => {
  assert.equal(await cleAbonne("x"), await cleAbonne("x"));
  assert.match(await cleAbonne("x"), /^abonnes\/[0-9a-f]{40}$/);
});
