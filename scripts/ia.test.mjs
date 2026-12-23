// node --test scripts/ia.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { construire, ecrire, mesure, prixUnite, nomLisible, fcfa, ligne } from "./ia.mjs";

const exemple = JSON.parse(fs.readFileSync(new URL("../public/catalogue.exemple.json", import.meta.url), "utf8"));
const copie = () => JSON.parse(JSON.stringify(exemple));

test("prix au litre lu dans le nom, pas dans une unité fausse", () => {
  assert.deepEqual(mesure({ n: "SIROP GRENADINE 75CL", u: "L", q: 25 }), { unite: "L", qte: 0.75 });
  assert.equal(prixUnite({ n: "Sirop grenadine 75cl", p: 1500, u: "L", q: 25 }), "2 000 F le L");
  assert.equal(prixUnite({ n: "Eau 6 x 1,5 L", p: 1800 }), "200 F le L");
  assert.equal(prixUnite({ n: "Sucre 1 kg", p: 950 }), "");
  assert.equal(prixUnite({ n: "Bonbons", p: 100 }), "");
});

test("textes", () => {
  assert.equal(nomLisible("HUILE NIANI 5L"), "Huile niani 5 L");
  assert.equal(fcfa(1234567), "1 234 567 F");
  assert.equal(ligne({ nom: "Huile 5 L", n: "Huile 5 L", p: 8900, pn: 9900, f: "2026-12-31" }),
    "- Huile 5 L : 8 900 F (promo -10 %, au lieu de 9 900 F, jusqu'au 31 décembre 2026), soit 1 780 F le L");
});

test("fichiers produits, sans historique", () => {
  const f = construire(copie());
  for (const n of ["llms.txt", "ia/index.html", "ia/promos.md", "ia/paniers.md", "ia/prix.csv", "ia/rayons/epicerie-salee.md"]) assert.ok(f.has(n), n);
  const tout = [...f.values()].join("\n");
  assert.ok(!/historique|plus bas|depuis le/i.test(tout), "rien de l'historique");
  assert.match(f.get("llms.txt"), /^# Bon plan Auchan\.sn\n\n> /);
  assert.match(f.get("ia/promos.md"), /Huile d'arachide Niani Plus 5 L : 8 900 F \(promo -10 %/);
  assert.match(f.get("ia/paniers.md"), /Total : 30 050 F/);
  assert.match(f.get("ia/paniers.md"), /Avec les promos de cette semaine/);
  const csv = f.get("ia/prix.csv").trim().split("\n");
  assert.equal(csv.length, exemple.produits.length + 1);
  assert.match(csv[0], /^nom,prix,prix_normal,fin_promo/);
});

test("un long rayon est coupé par sous-rayon", () => {
  const c = copie();
  for (let i = 0; i < 350; i++) c.produits.push({ s: `biscuit-${i}`, n: `Biscuit ${i} 100 g`, p: 300 + i, r: 2, sr: (i % 2) + 1 });
  const f = construire(c);
  const idx = f.get("ia/rayons/epicerie-sucree.md");
  assert.match(idx, /coupé en une page par sous-rayon/);
  const sous = [...f.keys()].filter((k) => k.startsWith("ia/rayons/epicerie-sucree--"));
  assert.ok(sous.length >= 2);
  for (const k of sous) assert.ok(idx.includes(`/${k}`), k);
});

test("un long rayon sans sous-rayons reste sur une page", () => {
  const c = copie();
  c.produits = c.produits.filter((p) => p.r !== 3);
  for (let i = 0; i < 400; i++) c.produits.push({ s: `savon-${i}`, n: `Savon ${i} 100 g`, p: 300 + i, r: 3 });
  const f = construire(c);
  const page = f.get("ia/rayons/hygiene-beaute.md");
  assert.ok(!/coupé/.test(page) && !/## /.test(page));
  assert.equal((page.match(/^- Savon/gm) || []).length, 400);
});

test("noms dangereux neutralisés, produits invalides ignorés", () => {
  const c = copie();
  c.produits.push({ s: "piege-1", n: "<script>alert(1)</script> | x", p: 100, r: 0 });
  c.produits.push({ s: "../../etc", n: "Mauvais", p: 100, r: 0 });
  c.produits.push({ s: "sans-prix", n: "Sans prix", p: 0, r: 0 });
  c.rayons[0] = "<b>Rayon</b>";
  const f = construire(c);
  const tout = [...f.values()].join("\n");
  assert.ok(!tout.includes("<script>") && !tout.includes("<b>"));
  assert.ok(!tout.includes("Mauvais") && !tout.includes("Sans prix"));
  assert.throws(() => construire({ date: "x", produits: [] }));
});

test("écriture : le dossier ia est refait à neuf", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "ia-"));
  fs.mkdirSync(path.join(d, "ia/rayons"), { recursive: true });
  fs.writeFileSync(path.join(d, "ia/rayons/ancien.md"), "vieux");
  ecrire(d, construire(copie()));
  assert.ok(!fs.existsSync(path.join(d, "ia/rayons/ancien.md")));
  assert.ok(fs.existsSync(path.join(d, "llms.txt")) && fs.existsSync(path.join(d, "ia/index.html")));
  fs.rmSync(d, { recursive: true, force: true });
});

test("prix au kilo : rien quand le chiffre serait faux", () => {
  assert.equal(prixUnite({ n: "Ravioli aux 6 légumes 800 g", p: 2625 }), "3 281 F le kg");
  assert.equal(prixUnite({ n: "Huile Olive Extra 0.25 cl", p: 1990 }), "");
  assert.equal(prixUnite({ n: "Chips 24 x 30 g", p: 100 }), "");
  assert.equal(prixUnite({ n: "Bouillon 10 g*20", p: 1590 }), "7 950 F le kg");
});
