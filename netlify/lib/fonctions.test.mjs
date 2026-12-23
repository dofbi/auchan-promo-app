import { test, mock } from "node:test";
import assert from "node:assert/strict";
const D = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const donnees = new Map(); const envois = [];
const store = {
  get: async (k, o) => donnees.has(k) ? (o && o.type === "json" ? JSON.parse(donnees.get(k)) : donnees.get(k)) : null,
  setJSON: async (k, v) => donnees.set(k, JSON.stringify(v)),
  delete: async (k) => donnees.delete(k),
  list: async ({ prefix }) => ({ blobs: [...donnees.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
};
mock.module("@netlify/blobs", { namedExports: { getStore: () => store } });
let refus = null;
mock.module("web-push", { namedExports: { sendNotification: async (s, corps) => { if (refus && s.endpoint.includes(refus)) { const e = new Error("gone"); e.statusCode = 410; throw e; } envois.push([s.endpoint, JSON.parse(corps)]); } } });
process.env.VAPID_PUBLIC_KEY = "PUB"; process.env.VAPID_PRIVATE_KEY = "PRIV"; process.env.URL = "https://bonplan-auchan.netlify.app";
const { default: alertes } = await import(D + "/functions/alertes.mjs");
const { default: envoi } = await import(D + "/functions/envoi-alertes.mjs");
const site = "https://bonplan-auchan.netlify.app";
const req = (method, corps, origin = site) => new Request(site + "/api/alertes", { method, headers: origin ? { origin } : {}, body: corps ? JSON.stringify(corps) : undefined });
const abo = (id) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/" + id, keys: { p256dh: "BNc", auth: "tB" } });

test("clé publique", async () => { assert.deepEqual(await (await alertes(req("GET", null, null))).json(), { cle: "PUB" }); });
test("origine refusée", async () => { assert.equal((await alertes(req("POST", { abonnement: abo("a") }, "https://autre.com"))).status, 403); });
test("inscription + bienvenue une seule fois", async () => {
  const r1 = await (await alertes(req("POST", { abonnement: abo("a"), favoris: ["riz", "huile"], seuils: { huile: 6000 } }))).json();
  const r2 = await (await alertes(req("POST", { abonnement: abo("a"), favoris: ["riz", "huile"], seuils: { huile: 6000 } }))).json();
  assert.equal(r1.nouveau, true); assert.equal(r2.nouveau, false);
  assert.equal(envois.length, 1); assert.equal(envois[0][1].titre, "Alertes de prix activées");
  await alertes(req("POST", { abonnement: abo("b"), favoris: ["sucre"] }));
  envois.length = 0;
});
test("envoi après relevé, puis rien au second passage, abonné disparu retiré", async () => {
  let cat = { date: "2026-12-19", produits: [{ s: "riz", n: "Riz 25 kg", p: 15500 }, { s: "huile", n: "Huile 5 L", p: 6200 }, { s: "sucre", n: "Sucre", p: 700 }] };
  globalThis.fetch = async () => new Response(JSON.stringify(cat));
  await envoi(); assert.equal(envois.length, 0, "premier relevé sans seuil franchi");
  cat = { date: "2026-12-26", produits: [{ s: "riz", n: "Riz 25 kg", p: 14500 }, { s: "huile", n: "Huile 5 L", p: 5990 }, { s: "sucre", n: "Sucre", p: 650 }] };
  refus = "/b";
  await envoi();
  assert.equal(envois.length, 1); assert.equal(envois[0][1].titre, "2 de vos favoris sont moins chers");
  assert.equal([...donnees.keys()].filter((k) => k.startsWith("abonnes/")).length, 1, "b retiré");
  await envoi(); assert.equal(envois.length, 1, "pas de doublon");
});
test("désinscription", async () => {
  await alertes(req("DELETE", { abonnement: { endpoint: abo("a").endpoint } }));
  assert.equal([...donnees.keys()].filter((k) => k.startsWith("abonnes/")).length, 0);
});
