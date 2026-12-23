// Règles des alertes de prix, partagées par les deux fonctions Netlify.
// Pas d'accès réseau ici : tout se teste sur l'ordinateur (voir alertes.test.mjs).

export const SLUG = /^[a-z0-9-]{1,120}$/;
const MAX_FAVORIS = 300;
const MAX_PRIX = 10_000_000;
// Services d'envoi des navigateurs. On n'envoie à aucune autre adresse.
const SERVICES = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
];
const BAISSE_MIN = 0.02; // une baisse de moins de 2 % ne vaut pas une notification

function serviceConnu(endpoint) {
  let u;
  try { u = new URL(endpoint); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  return SERVICES.some((h) => (h.startsWith(".") ? u.hostname.endsWith(h) : u.hostname === h));
}

const base64url = (s, max) => typeof s === "string" && s.length > 0 && s.length <= max && /^[A-Za-z0-9_-]+=*$/.test(s);

// Vérifie ce que l'appli envoie. Renvoie un abonné propre, ou null.
export function lireAbonne(corps) {
  if (!corps || typeof corps !== "object") return null;
  const a = corps.abonnement;
  if (!a || typeof a.endpoint !== "string" || a.endpoint.length > 1000 || !serviceConnu(a.endpoint)) return null;
  const k = a.keys || {};
  if (!base64url(k.p256dh, 200) || !base64url(k.auth, 100)) return null;
  const favoris = Array.isArray(corps.favoris) ? [...new Set(corps.favoris.filter((s) => typeof s === "string" && SLUG.test(s)))].slice(0, MAX_FAVORIS) : [];
  const seuils = {};
  if (corps.seuils && typeof corps.seuils === "object" && !Array.isArray(corps.seuils)) {
    for (const s of favoris) {
      const v = corps.seuils[s];
      if (Number.isInteger(v) && v > 0 && v <= MAX_PRIX) seuils[s] = v;
    }
  }
  return { endpoint: a.endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, favoris, seuils };
}

// Nom de rangement d'un abonné : une empreinte de son adresse d'envoi.
export async function cleAbonne(endpoint) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return "abonnes/" + Buffer.from(h).toString("hex").slice(0, 40);
}

// Prix du relevé : slug -> { n, p }
export function prixDuCatalogue(cat) {
  const m = new Map();
  if (!cat || !Array.isArray(cat.produits)) return m;
  for (const p of cat.produits) {
    if (p && typeof p.s === "string" && SLUG.test(p.s) && Number.isFinite(p.p) && p.p > 0) m.set(p.s, { n: String(p.n || p.s), p: p.p });
  }
  return m;
}

// Les favoris qui méritent une alerte : baisse depuis le relevé d'avant, ou passage sous le seuil.
export function alertesPour(abonne, prix, avant) {
  const res = [];
  for (const s of abonne.favoris) {
    const ici = prix.get(s);
    if (!ici) continue;
    const ancien = avant ? avant[s] : undefined;
    const seuil = abonne.seuils[s];
    const baisse = Number.isFinite(ancien) && ici.p <= ancien * (1 - BAISSE_MIN);
    const sousSeuil = Number.isFinite(seuil) && ici.p <= seuil && !(Number.isFinite(ancien) && ancien <= seuil);
    if (baisse || sousSeuil) res.push({ s, n: ici.n, p: ici.p, avant: baisse ? ancien : undefined, seuil: sousSeuil ? seuil : undefined });
  }
  // les plus grosses baisses d'abord
  return res.sort((a, b) => ((b.avant || b.p) - b.p) - ((a.avant || a.p) - a.p));
}

export function fcfa(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " F";
}

function court(nom, max = 40) {
  const t = nom.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

// Une seule notification par relevé, même si plusieurs favoris ont bougé.
export function message(alertes) {
  if (alertes.length === 0) return null;
  if (alertes.length === 1) {
    const a = alertes[0];
    const texte = a.avant
      ? `Le prix a baissé de ${fcfa(a.avant - a.p)}, il était à ${fcfa(a.avant)}.`
      : `Il est passé sous votre prix de ${fcfa(a.seuil)}.`;
    return { titre: `${court(a.n)} : ${fcfa(a.p)}`, texte, url: `/?produit=${a.s}` };
  }
  const liste = alertes.slice(0, 3).map((a) => `${court(a.n, 28)} ${fcfa(a.p)}`).join(", ");
  return {
    titre: `${alertes.length} de vos favoris sont moins chers`,
    texte: liste + (alertes.length > 3 ? "…" : "."),
    url: "/#favoris",
  };
}
