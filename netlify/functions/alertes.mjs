// /api/alertes : la clé publique d'envoi (GET), l'inscription ou sa mise à jour (POST),
// l'arrêt des alertes (DELETE). On garde seulement l'adresse d'envoi du téléphone,
// ses favoris et ses seuils, dans Netlify Blobs. Pas de nom, pas de numéro.
import { getStore } from "@netlify/blobs";
import { sendNotification } from "web-push";
import { lireAbonne, cleAbonne } from "../lib/alertes.mjs";

const MAX_OCTETS = 20_000;

function json(corps, statut = 200) {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { subject: process.env.VAPID_SUJET || "https://bonplan-auchan.netlify.app", publicKey, privateKey };
}

async function lireCorps(req) {
  const t = await req.text();
  if (t.length > MAX_OCTETS) return null;
  try { return JSON.parse(t); } catch { return null; }
}

export default async (req) => {
  const v = vapid();
  if (req.method === "GET") return v ? json({ cle: v.publicKey }) : json({ erreur: "pas prêt" }, 503);

  // Seule l'appli elle-même peut inscrire ou désinscrire.
  const origine = req.headers.get("origin");
  if (!origine || origine !== new URL(req.url).origin) return json({ erreur: "origine" }, 403);
  if (!v) return json({ erreur: "pas prêt" }, 503);

  const corps = await lireCorps(req);
  const store = getStore({ name: "alertes", consistency: "strong" });

  if (req.method === "DELETE") {
    const endpoint = corps && corps.abonnement && corps.abonnement.endpoint;
    if (typeof endpoint !== "string" || endpoint.length > 1000) return json({ erreur: "abonnement" }, 400);
    await store.delete(await cleAbonne(endpoint));
    return json({ ok: true });
  }

  if (req.method !== "POST") return json({ erreur: "méthode" }, 405);
  const abonne = lireAbonne(corps);
  if (!abonne) return json({ erreur: "abonnement" }, 400);
  const cle = await cleAbonne(abonne.endpoint);
  const deja = await store.get(cle);
  await store.setJSON(cle, { ...abonne, maj: new Date().toISOString() });

  // Une seule notification de bienvenue, à la première inscription : elle montre que tout marche.
  if (!deja) {
    const corpsNotif = JSON.stringify({
      titre: "Alertes de prix activées",
      texte: "On vous prévient après le relevé du samedi si un de vos favoris baisse ou passe sous votre prix.",
      url: "/#favoris",
    });
    try {
      await sendNotification({ endpoint: abonne.endpoint, keys: abonne.keys }, corpsNotif, { vapidDetails: v, TTL: 3600 });
    } catch (e) {
      console.log("bienvenue non envoyée", e && e.statusCode);
    }
  }
  return json({ ok: true, nouveau: !deja });
};

export const config = { path: "/api/alertes" };
