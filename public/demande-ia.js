// « Demande à ton IA » : questions toutes faites, puis ChatGPT ou Perplexity s'ouvrent avec le message
// déjà écrit ; pour Claude, Meta AI ou une autre IA, le message est copié.
// Utilisé par l'appli (volet) et par la page /ia/. Rien n'est envoyé par Bon plan : c'est l'IA qui lit /ia/.
(function () {
  "use strict";
  // Sur un brouillon (adresse « xxx--bonplan-auchan.netlify.app »), l'IA lit les pages du brouillon.
  const PROD = "https://bonplan-auchan.netlify.app";
  const SITE = /^https:\/\/([a-z0-9-]+--)?bonplan-auchan\.netlify\.app$/.test(location.origin) ? location.origin : PROD;
  const QUESTIONS = [
    { id: "fete", titre: "Menu de fête pour 7 personnes", texte: "Propose-moi un menu de fête pour 7 personnes (entrée, plat, dessert et boissons), avec la liste des courses." },
    { id: "gouter", titre: "Goûter pas cher pour les enfants", texte: "Propose-moi 5 idées de goûters pas chers pour les enfants, avec ce qu'il faut acheter." },
    { id: "mois", titre: "Panier du mois à moins de 50 000 F", texte: "Fais-moi la liste des courses du mois pour une famille, pour moins de 50 000 F au total." },
  ];

  const MAX_LIGNES_PANIER = 40; // garde le lien vers ChatGPT d'une taille raisonnable

  // `panier` (facultatif) : { titre, lignes: [{ q, nom, prixTexte }], total, nb }, joint quand la case est cochée.
  function message(demande, panier) {
    const d = String(demande || "").replace(/\s+/g, " ").trim().slice(0, 600) || QUESTIONS[0].texte;
    let texte = `Lis les prix Auchan Sénégal de cette semaine sur ${SITE}/ia/ et ouvre les pages des rayons dont tu as besoin.\n\n` +
      `Ma demande : ${d}\n\n`;
    if (panier && panier.lignes && panier.lignes.length) {
      const vues = panier.lignes.slice(0, MAX_LIGNES_PANIER);
      const net = (t) => String(t).replace(/\s+/g, " ").trim().slice(0, 120);
      texte += `Voici ${net(panier.titre)} dans Bon plan, aux prix de cette semaine. Tiens-en compte pour répondre :\n` +
        vues.map((l) => `- ${Number(l.q) || 1} × ${net(l.nom)} : ${net(l.prixTexte)}`).join("\n") +
        (panier.lignes.length > vues.length ? `\n- et ${panier.lignes.length - vues.length} autres produits` : "") +
        `\nTotal : ${net(panier.total)}\n\n`;
    }
    return texte + `Pour chaque produit, donne son nom exact et son prix en F CFA, puis le total. Utilise seulement les prix de ces pages, sans en inventer.`;
  }

  function liens(msg) {
    const q = encodeURIComponent(msg);
    return { chatgpt: `https://chatgpt.com/?q=${q}`, perplexity: `https://www.perplexity.ai/?q=${q}` };
  }

  async function copier(texte) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(texte); return true; }
    } catch { /* on essaie l'autre façon */ }
    const zone = document.createElement("textarea");
    zone.value = texte;
    zone.setAttribute("readonly", "");
    zone.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(zone);
    zone.select();
    zone.setSelectionRange(0, texte.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    zone.remove();
    return ok;
  }

  const el = (tag, attrs = {}, texte) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (texte != null) e.textContent = texte;
    return e;
  };

  // Construit le bloc dans `conteneur`. `annoncer(texte)` affiche un message court (toast).
  // `options.panier()` (dans l'appli) donne le panier à joindre ; relu à chaque ouverture.
  function monter(conteneur, annoncer, options = {}) {
    if (!conteneur) return;
    if (conteneur.dataset.monte) { if (conteneur.majIA) conteneur.majIA(); return; }
    conteneur.dataset.monte = "1";
    const lirePanier = typeof options.panier === "function" ? options.panier : () => null;
    let panier = null;
    const puces = el("div", { class: "puces ia-questions", role: "group", "aria-label": "Questions toutes faites" });
    const champ = el("textarea", { id: `${conteneur.id}-demande`, class: "ia-demande", rows: "3", maxlength: "600", placeholder: "Écris ta question ici", "aria-label": "Ta demande" });
    const etiquette = el("label", { class: "etiquette", for: champ.id }, "Ta demande");
    const gpt = el("a", { class: "bouton large ia-chatgpt", target: "_blank", rel: "noopener noreferrer" }, "Ouvrir ChatGPT");
    const perp = el("a", { class: "bouton-discret large ia-perplexity", target: "_blank", rel: "noopener noreferrer" }, "Ouvrir Perplexity");
    const copie = el("button", { type: "button", class: "bouton-discret large ia-copier" }, "Copier pour Claude, Meta AI ou autre");
    const casePanier = el("input", { type: "checkbox", id: `${conteneur.id}-panier` });
    const textePanier = el("span");
    const blocPanier = el("label", { class: "ia-panier", for: casePanier.id });
    blocPanier.append(casePanier, textePanier);
    blocPanier.hidden = true;
    const actions = el("div", { class: "ia-actions" });
    actions.append(gpt, perp, copie);

    const boutons = [];
    const choisir = (id) => {
      for (const b of boutons) b.setAttribute("aria-pressed", String(b.dataset.id === id));
      const q = QUESTIONS.find((x) => x.id === id);
      champ.value = q ? q.texte : "";
      majLiens();
      if (!q) champ.focus();
    };
    for (const q of [...QUESTIONS, { id: "libre", titre: "Ma question" }]) {
      const b = el("button", { type: "button", class: "puce", "data-id": q.id, "aria-pressed": "false" }, q.titre);
      b.addEventListener("click", () => choisir(q.id));
      boutons.push(b);
      puces.append(b);
    }
    const messageActuel = () => message(champ.value, casePanier.checked && panier ? panier : null);
    function majLiens() {
      const l = liens(messageActuel());
      gpt.href = l.chatgpt;
      perp.href = l.perplexity;
    }
    champ.addEventListener("input", () => {
      const q = QUESTIONS.find((x) => x.texte === champ.value);
      for (const b of boutons) b.setAttribute("aria-pressed", String(b.dataset.id === (q ? q.id : "libre")));
      majLiens();
    });
    copie.addEventListener("click", async () => {
      const ok = await copier(messageActuel());
      if (annoncer) annoncer(ok ? "Message copié. Ouvre Claude, Meta AI ou ton IA, puis colle-le." : "La copie n'a pas marché. Appuie longtemps sur ta demande pour la copier.");
    });
    casePanier.addEventListener("change", majLiens);
    // Relit le panier : il a pu changer depuis la dernière ouverture.
    conteneur.majIA = () => {
      panier = lirePanier();
      blocPanier.hidden = !panier;
      if (!panier) casePanier.checked = false;
      else textePanier.textContent = `Joindre ${panier.titre} (${panier.nb} produit${panier.nb > 1 ? "s" : ""}, ${panier.total})`;
      majLiens();
    };
    conteneur.append(puces, etiquette, champ, blocPanier, actions);
    choisir(QUESTIONS[0].id);
    conteneur.majIA();
  }

  window.DemandeIA = { SITE, QUESTIONS, message, liens, copier, monter };

  // Page /ia/ : le bloc se monte tout seul.
  const surPage = () => {
    const c = document.getElementById("demande-ia");
    if (!c) return;
    let minuteur;
    monter(c, (texte) => {
      const t = document.getElementById("toast");
      if (!t) return;
      t.textContent = texte;
      t.hidden = false;
      clearTimeout(minuteur);
      minuteur = setTimeout(() => { t.hidden = true; }, 6000);
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", surPage);
  else surPage();
})();
