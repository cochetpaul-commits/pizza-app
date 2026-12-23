import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MODULES_PARAMETRES, chercherReglages, modulesVisibles, parSection, sectionDe, sectionDeCle, lienSection, SECTIONS_PARAMETRES, type ModuleParametres } from "@/lib/parametres";

/** Même clé que le catalogue : sans accents, sans casse, sans ponctuation */
const cle = (texte: string) => texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const enOrdre = (noms: string[]) => noms.every((nom, i) => i === 0 || cle(noms[i - 1]).localeCompare(cle(nom), "fr") <= 0);
const adresseNue = (href: string) => href.split(/[?#]/)[0];

/**
 * Les seules pages qui portent plusieurs réglages distincts d'un même module sans adresse propre à chacun
 * (une fiche produit, un écran à deux blocs). Toute autre adresse en double est une erreur de recopie.
 */
const PAGES_A_PLUSIEURS_REGLAGES: Record<string, string[]> = {
  "base-produits": ["/ingredients"],
  carte: ["/carte?vue=articles"],
  commandes: ["/commandes"],
  equipe: ["/rh/equipe"],
  inventaire: ["/settings/stock"],
  "mon-compte": ["/settings/account"],
};

describe("catalogue des paramètres", () => {
  it("a des modules, tous avec au moins un réglage", () => {
    expect(MODULES_PARAMETRES.length).toBeGreaterThan(5);
    for (const m of MODULES_PARAMETRES) expect(m.reglages.length, m.nom).toBeGreaterThan(0);
  });

  it("range les modules en ordre alphabétique", () => {
    expect(enOrdre(MODULES_PARAMETRES.map((m) => m.nom))).toBe(true);
  });

  it("range les réglages de chaque module en ordre alphabétique", () => {
    for (const m of MODULES_PARAMETRES) expect(enOrdre(m.reglages.map((r) => r.intitule)), m.nom).toBe(true);
  });

  it("n'a pas deux modules du même nom ni du même identifiant", () => {
    expect(new Set(MODULES_PARAMETRES.map((m) => m.id)).size).toBe(MODULES_PARAMETRES.length);
    expect(new Set(MODULES_PARAMETRES.map((m) => cle(m.nom))).size).toBe(MODULES_PARAMETRES.length);
  });

  it("n'a pas deux fois le même réglage dans un module", () => {
    for (const m of MODULES_PARAMETRES) {
      const intitules = m.reglages.map((r) => cle(r.intitule));
      expect(new Set(intitules).size, m.nom).toBe(intitules.length);
    }
  });

  it("n'a aucune adresse en double dans un module, hors pages qui portent plusieurs réglages", () => {
    for (const m of MODULES_PARAMETRES) {
      const doubles = m.reglages.map((r) => r.href).filter((h, i, tous) => tous.indexOf(h) !== i);
      expect([...new Set(doubles)].sort(), m.nom).toEqual(PAGES_A_PLUSIEURS_REGLAGES[m.id] ?? []);
    }
  });

  it("donne à chaque réglage un intitulé, un détail et une adresse qui commence par /", () => {
    for (const m of MODULES_PARAMETRES) for (const r of m.reglages) {
      expect(r.intitule.trim(), m.nom).not.toBe("");
      expect(r.detail.trim(), r.intitule).not.toBe("");
      expect(r.href.startsWith("/"), r.intitule).toBe(true);
    }
  });

  it("ne vise que des pages qui existent sous src/app", () => {
    const app = join(process.cwd(), "src", "app");
    const absentes = MODULES_PARAMETRES.flatMap((m) => m.reglages)
      .map((r) => adresseNue(r.href))
      .filter((route) => !["page.tsx", "page.ts"].some((f) => existsSync(join(app, ...route.split("/").filter(Boolean), f))));
    expect([...new Set(absentes)]).toEqual([]);
  });
});

describe("chercherReglages", () => {
  const modules: ModuleParametres[] = [
    { id: "a", nom: "Équipe", detail: "", reglages: [
      { intitule: "Congés payés", detail: "La période de référence.", href: "/a" },
      { intitule: "Métiers", detail: "Les postes du planning.", href: "/b", motsCles: ["rôle"] },
    ] },
    { id: "b", nom: "Stock", detail: "", reglages: [{ intitule: "Doses", detail: "Les doses vendues.", href: "/c" }] },
  ];

  it("rend tout quand le texte est vide", () => {
    expect(chercherReglages(modules, "   ")).toBe(modules);
  });

  it("trouve sans les accents ni la casse", () => {
    const trouve = chercherReglages(modules, "CONGES payes");
    expect(trouve.map((m) => m.id)).toEqual(["a"]);
    expect(trouve[0].reglages.map((r) => r.href)).toEqual(["/a"]);
    expect(chercherReglages(modules, "métiers")[0].reglages.map((r) => r.href)).toEqual(["/b"]);
  });

  it("cherche aussi dans le détail et les mots-clés", () => {
    expect(chercherReglages(modules, "role")[0].reglages.map((r) => r.href)).toEqual(["/b"]);
    expect(chercherReglages(modules, "periode reference")[0].reglages.map((r) => r.href)).toEqual(["/a"]);
  });

  it("garde tout le module quand son nom correspond", () => {
    expect(chercherReglages(modules, "equipe")[0].reglages).toHaveLength(2);
  });

  it("ne rend rien quand rien ne correspond", () => {
    expect(chercherReglages(modules, "introuvable")).toEqual([]);
  });

  it("retrouve un réglage du vrai catalogue sans accent", () => {
    expect(chercherReglages(MODULES_PARAMETRES, "categories").length).toBeGreaterThan(0);
  });
});

describe("modulesVisibles", () => {
  const modules: ModuleParametres[] = [
    { id: "a", nom: "A", detail: "", reglages: [
      { intitule: "Un", detail: "", href: "/ouvert?reglage=x" },
      { intitule: "Deux", detail: "", href: "/ferme" },
    ] },
    { id: "b", nom: "B", detail: "", reglages: [{ intitule: "Trois", detail: "", href: "/ferme#bloc" }] },
  ];

  it("retire les réglages interdits et les modules vides", () => {
    const vus = modulesVisibles(modules, (href) => href === "/ouvert");
    expect(vus.map((m) => m.id)).toEqual(["a"]);
    expect(vus[0].reglages.map((r) => r.intitule)).toEqual(["Un"]);
  });

  it("interroge les droits sur l'adresse nue, sans ?… ni #…", () => {
    const demandes: string[] = [];
    modulesVisibles(modules, (href) => { demandes.push(href); return true; });
    expect(demandes).toEqual(["/ouvert", "/ferme", "/ferme"]);
  });

  it("rend une liste vide quand rien n'est permis", () => {
    expect(modulesVisibles(MODULES_PARAMETRES, () => false)).toEqual([]);
  });

  it("un réglage plus strict que sa page n'est montré qu'à qui peut s'en servir", () => {
    const voit = (role: "group_admin" | "manager" | "equipier", can: (p: string) => boolean, large = true, caisse = true) =>
      modulesVisibles(MODULES_PARAMETRES, () => true, { role, can, large, caisse }).flatMap((m) => m.reglages.map((r) => r.intitule));
    const tout = () => true, rien = () => false;
    expect(voit("equipier", tout)).not.toContain("Plans de salle");
    expect(voit("manager", tout)).toContain("Plans de salle");
    expect(voit("manager", tout)).not.toContain("Synchronisation avec la caisse Popina");
    expect(voit("group_admin", tout)).toContain("Synchronisation avec la caisse Popina");
    expect(voit("group_admin", tout, true, false)).not.toContain("Synchronisation avec la caisse Popina");
    expect(voit("group_admin", rien)).not.toContain("Coûts des fiches : tout recalculer");
    expect(voit("group_admin", tout, true)).toContain("Ordre des personnes dans la grille");
    expect(voit("group_admin", tout, false)).not.toContain("Ordre des personnes dans la grille");
    expect(voit("group_admin", tout, false)).toContain("Affichage du planning du jour");
  });

  it("chaque module a sa section du menu, et les sections suivent l'ordre du menu", () => {
    const groupes = parSection(MODULES_PARAMETRES);
    expect(groupes.map((g) => g.section)).toEqual([...SECTIONS_PARAMETRES]);
    expect(groupes.flatMap((g) => g.modules).length).toBe(MODULES_PARAMETRES.length);
    const de = (section: string) => groupes.find((g) => g.section === section)!.modules.map((m) => m.id);
    expect(de("Service")[0]).toBe("reservations");
    expect(de("Équipe")).toEqual(["equipe", "planning", "conges", "paie"]);
    // Un module ajouté sans rangement tomberait en Configuration sans qu'on le voie
    for (const m of MODULES_PARAMETRES) expect(["mon-compte", "notifications", "tablette", "etablissements"].includes(m.id) || sectionDe(m) !== "Configuration", m.id).toBe(true);
  });

  it("chaque section a son sous-menu, et la Carte est séparée des fiches techniques", () => {
    for (const section of SECTIONS_PARAMETRES) expect(sectionDeCle(lienSection(section).split("/").pop()!)).toBe(section);
    expect(sectionDeCle("inconnue")).toBeNull();
    const de = (id: string) => sectionDe(MODULES_PARAMETRES.find((m) => m.id === id)!);
    expect([de("carte"), de("fiches-techniques")]).toEqual(["Service", "Cuisine"]);
  });

  it("l'événementiel n'est proposé qu'à Piccola Mia, comme dans le menu", () => {
    const ids = (piccola: boolean) => modulesVisibles(MODULES_PARAMETRES, () => true, { role: "group_admin", can: () => true, large: true, caisse: !piccola, piccola }).map((m) => m.id);
    expect(ids(false)).not.toContain("evenementiel");
    expect(ids(true)).toContain("evenementiel");
  });
});
