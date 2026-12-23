// Toutes les deux heures : si un nouveau relevé est en ligne, on prévient les abonnés
// dont un favori a baissé ou est passé sous leur prix. Une notification par personne et par relevé.
import { getStore } from "@netlify/blobs";
import { sendNotification } from "web-push";
import { prixDuCatalogue, alertesPour, message } from "../lib/alertes.mjs";

const EN_MEME_TEMPS = 10;

export default async () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) { console.log("clés d'envoi absentes"); return; }
  const vapidDetails = { subject: process.env.VAPID_SUJET || "https://bonplan-auchan.netlify.app", publicKey, privateKey };

  const site = process.env.URL || "https://bonplan-auchan.netlify.app";
  const r = await fetch(`${site}/catalogue.json`, { headers: { "Cache-Control": "no-cache" } });
  if (!r.ok) { console.log("catalogue", r.status); return; }
  const cat = await r.json();
  if (typeof cat.date !== "string") return;

  const store = getStore({ name: "alertes", consistency: "strong" });
  const etat = await store.get("etat", { type: "json" });
  if (etat && etat.date === cat.date) return; // déjà fait pour ce relevé

  const prix = prixDuCatalogue(cat);
  // On note le relevé avant d'envoyer : en cas de coupure, mieux vaut une alerte perdue qu'un doublon.
  await store.setJSON("etat", { date: cat.date, prix: Object.fromEntries([...prix].map(([s, v]) => [s, v.p])) });
  const avant = etat && etat.prix ? etat.prix : null;

  const { blobs } = await store.list({ prefix: "abonnes/" });
  let envoyees = 0, retirees = 0, echecs = 0;
  for (let i = 0; i < blobs.length; i += EN_MEME_TEMPS) {
    await Promise.all(blobs.slice(i, i + EN_MEME_TEMPS).map(async ({ key }) => {
      const a = await store.get(key, { type: "json" });
      if (!a || !Array.isArray(a.favoris)) return;
      const m = message(alertesPour({ favoris: a.favoris, seuils: a.seuils || {} }, prix, avant));
      if (!m) return;
      try {
        await sendNotification({ endpoint: a.endpoint, keys: a.keys }, JSON.stringify(m), { vapidDetails, TTL: 2 * 24 * 3600 });
        envoyees++;
      } catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) { await store.delete(key); retirees++; }
        else echecs++;
      }
    }));
  }
  console.log(`relevé ${cat.date} : ${blobs.length} abonnés, ${envoyees} alertes, ${retirees} retirés, ${echecs} échecs`);
};

export const config = { schedule: "20 */2 * * *" };
