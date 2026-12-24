import { describe, expect, it } from "vitest";
import {
  ID_ALLERGIES, ID_VIP, categorieFixePerdue, etiquettesDe, BORNES_CATALOGUE, CATALOGUE_DEPART, COULEUR_TEINTE, ERREUR_ETIQUETTE_RESERVEE, ID_AUTRES, TEINTES, catalogueVisible, categorieDe, cleEtiquette, couleurEtiquette, etiquetteVisible, etiquettesEquipier,
  etiquettesVisibles, lireCatalogue, rangerEtiquettes, renommerSurFiche, suivreRenommages, teinteEtiquette, validerCatalogue, validerRenommage, type CatalogueEtiquettes,
} from "@/lib/reservationsEtiquettes";
import {
  brouillonDe, brouillonInchange, categorieDuBrouillon, etiquettesMasquees, etiquettesOntChange, integrerSaisie, memeCategorie, nomReprisTropTot, reposerBrouillon,
} from "@/lib/reservationsEtiquettes";
import { validerFicheClient } from "@/lib/reservationsEchanges";

/** Le catalogue des étiquettes du fichier clients (26/12/2026) */
const cat = (id: string, nom: string, etiquettes: string[], plus: Partial<CatalogueEtiquettes["categories"][number]> = {}) => ({ id, nom, couleur: "bleu" as const, reservee: false, etiquettes, ...plus });
const PETIT: CatalogueEtiquettes = { categories: [cat("alerte", "Avertissement", ["Liste noire"], { couleur: "rouge", reservee: true }), cat("clients", "Clients", ["Malouin", "Rapide"])] };

describe("catalogue de départ", () => {
  it("tient debout : il passe son propre contrôle sans rien perdre", () => {
    expect(validerCatalogue(CATALOGUE_DEPART)).toEqual({ catalogue: CATALOGUE_DEPART });
    expect(lireCatalogue(JSON.parse(JSON.stringify(CATALOGUE_DEPART)))).toEqual(CATALOGUE_DEPART);
  });
  it("porte les cinq catégories relevées, une seule réservée : les allergies se voient par toute l'équipe", () => {
    expect(CATALOGUE_DEPART.categories.map((c) => c.nom)).toEqual(["Avertissement", "Allergies et restrictions alimentaires", "VIP ou relation", "Clients", "État"]);
    expect(CATALOGUE_DEPART.categories.filter((c) => c.reservee).map((c) => c.id)).toEqual(["avertissement"]);
  });
  it("range les quatorze allergènes réglementaires et les restrictions dans la catégorie des allergies", () => {
    const allergies = CATALOGUE_DEPART.categories.find((c) => c.id === "allergies")!.etiquettes;
    expect(allergies.slice(0, 14)).toEqual(["Gluten", "Crustacés", "Œufs", "Poisson", "Arachides", "Soja", "Lait", "Fruits à coque", "Céleri", "Moutarde", "Sésame", "Sulfites", "Lupin", "Mollusques"]);
    expect(allergies.slice(14)).toEqual(["Végétarien", "Vegan", "Sans porc", "Sans alcool", "Grossesse", "Diabétique"]);
  });
  it("n'a que des couleurs de la palette fermée, huit teintes", () => {
    expect(TEINTES).toHaveLength(8);
    for (const c of CATALOGUE_DEPART.categories) expect(TEINTES).toContain(c.couleur);
    for (const t of TEINTES) expect(COULEUR_TEINTE[t]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(new Set(Object.values(COULEUR_TEINTE)).size).toBe(8);
  });
});

describe("VIP et Allergies ne se suppriment pas", () => {
  const sans = (id: string): CatalogueEtiquettes => ({ categories: CATALOGUE_DEPART.categories.filter((c) => c.id !== id) });
  it("repère leur suppression, pas celle des autres ni un nouveau nom", () => {
    expect(categorieFixePerdue(CATALOGUE_DEPART, sans(ID_VIP))?.id).toBe(ID_VIP);
    expect(categorieFixePerdue(CATALOGUE_DEPART, sans(ID_ALLERGIES))?.id).toBe(ID_ALLERGIES);
    expect(categorieFixePerdue(CATALOGUE_DEPART, sans("etat"))).toBeNull();
    expect(categorieFixePerdue(CATALOGUE_DEPART, { categories: CATALOGUE_DEPART.categories.map((c) => ({ ...c, nom: `${c.nom} bis` })) })).toBeNull();
  });
  it("laisse enregistrer un catalogue qui ne les avait déjà plus", () => {
    expect(categorieFixePerdue(sans(ID_VIP), sans(ID_VIP))).toBeNull();
  });
});

describe("validerCatalogue", () => {
  const refuse = (catalogue: unknown) => "erreur" in validerCatalogue(catalogue);
  it("accepte un catalogue vide et nettoie les espaces sans rien couper", () => {
    expect(validerCatalogue({ categories: [] })).toEqual({ catalogue: { categories: [] } });
    expect(validerCatalogue({ categories: [cat("a", "  Mes   clients ", [" Très  gentil "])] })).toEqual({ catalogue: { categories: [cat("a", "Mes clients", ["Très gentil"])] } });
  });
  it("refuse un nom d'étiquette en double sur tout le catalogue, sans casse ni accents, et dit où", () => {
    expect(validerCatalogue({ categories: [cat("a", "A", ["Végétarien"]), cat("b", "B", ["vegetarien"])] })).toEqual({ erreur: "L'étiquette « vegetarien » est déjà dans la catégorie « A »." });
    expect(validerCatalogue({ categories: [cat("a", "A", ["VIP", "vip"])] })).toEqual({ erreur: "L'étiquette « vip » est deux fois dans la catégorie « A »." });
  });
  it("refuse deux catégories du même nom, un nom vide, le nom « Autres » et un identifiant en double", () => {
    expect(refuse({ categories: [cat("a", "Clients", []), cat("b", "clients", [])] })).toBe(true);
    expect(refuse({ categories: [cat("a", "  ", [])] })).toBe(true);
    expect(refuse({ categories: [cat("a", "autres", [])] })).toBe(true);
    expect(refuse({ categories: [cat("a", "A", []), cat("a", "B", [])] })).toBe(true);
    expect(refuse({ categories: [cat(ID_AUTRES, "A", [])] })).toBe(true);
  });
  it("tient les bornes : 12 catégories, 120 étiquettes par catégorie, 40 caractères", () => {
    const douze = Array.from({ length: BORNES_CATALOGUE.categories }, (_, i) => cat(`c${i}`, `Catégorie ${i}`, []));
    expect(refuse({ categories: douze })).toBe(false);
    expect(refuse({ categories: [...douze, cat("de-trop", "De trop", [])] })).toBe(true);
    const noms = (n: number) => Array.from({ length: n }, (_, i) => `e${i}`);
    expect(refuse({ categories: [cat("a", "A", noms(120))] })).toBe(false);
    expect(refuse({ categories: [cat("a", "A", noms(121))] })).toBe(true);
    expect(refuse({ categories: [cat("a", "A", ["x".repeat(40)])] })).toBe(false);
    expect(refuse({ categories: [cat("a", "A", ["x".repeat(41)])] })).toBe(true);
    expect(refuse({ categories: [cat("a", "x".repeat(41), [])] })).toBe(true);
  });
  it("refuse une couleur libre, une case « réservée » illisible, une étiquette vide ou qui n'est pas du texte", () => {
    expect(refuse({ categories: [{ ...cat("a", "A", []), couleur: "#ff0000" }] })).toBe(true);
    expect(refuse({ categories: [{ ...cat("a", "A", []), couleur: "rose" }] })).toBe(true);
    expect(refuse({ categories: [{ ...cat("a", "A", []), reservee: "oui" }] })).toBe(true);
    expect(refuse({ categories: [cat("a", "A", [" "])] })).toBe(true);
    expect(refuse({ categories: [{ ...cat("a", "A", []), etiquettes: [3] }] })).toBe(true);
    for (const brut of [null, "x", [], { categories: "x" }, { categories: [null] }]) expect(refuse(brut)).toBe(true);
  });
});

describe("lireCatalogue", () => {
  it("rend le catalogue de départ tant que rien n'est enregistré, et un catalogue vide s'il a été vidé", () => {
    expect(lireCatalogue(null)).toBe(CATALOGUE_DEPART);
    expect(lireCatalogue(undefined)).toBe(CATALOGUE_DEPART);
    expect(lireCatalogue({ categories: [] })).toEqual({ categories: [] });
  });
  it("écarte ce qui est illisible, et tient une catégorie douteuse pour réservée", () => {
    const lu = lireCatalogue({ categories: [null, { nom: "" }, { id: "a", nom: "A", couleur: "fuchsia", etiquettes: ["X", "x", 3, "Y"] }, { id: "a", nom: "B", couleur: "vert", reservee: false, etiquettes: ["X", "Z"] }] });
    expect(lu.categories).toEqual([
      { id: "a", nom: "A", couleur: "gris", reservee: true, etiquettes: ["X", "Y"] },
      { id: "a-b", nom: "B", couleur: "vert", reservee: false, etiquettes: ["Z"] },
    ]);
  });
});

describe("catégorie et couleur d'une étiquette", () => {
  it("rattache par le nom, sans casse ni accents", () => {
    expect(categorieDe(CATALOGUE_DEPART, "vegetarien")?.id).toBe("allergies");
    expect(categorieDe(CATALOGUE_DEPART, "  LISTE NOIRE ")?.id).toBe("avertissement");
    expect(categorieDe(CATALOGUE_DEPART, "oeufs")?.id).toBe("allergies");
    expect(categorieDe(CATALOGUE_DEPART, "Anniversaire")).toBeNull();
    expect(categorieDe(CATALOGUE_DEPART, "")).toBeNull();
    expect(cleEtiquette(" Très Gentils ")).toBe("tres gentils");
  });
  it("donne la couleur de la catégorie, gris hors catalogue", () => {
    expect(teinteEtiquette(PETIT, "liste noire")).toBe("rouge");
    expect(couleurEtiquette(PETIT, "Malouin")).toBe(COULEUR_TEINTE.bleu);
    expect(teinteEtiquette(PETIT, "Anniversaire")).toBe("gris");
  });
  it("range les étiquettes d'une fiche par catégorie, dans l'ordre du catalogue, le reste dans « Autres »", () => {
    const range = rangerEtiquettes(PETIT, ["Anniversaire", "rapide", "LISTE NOIRE", "Malouin", "malouin", "Terrasse"]);
    expect(range.map((r) => [r.categorie.id, r.etiquettes])).toEqual([["alerte", ["LISTE NOIRE"]], ["clients", ["Malouin", "rapide"]], [ID_AUTRES, ["Anniversaire", "Terrasse"]]]);
    expect(range[0].couleur).toBe(COULEUR_TEINTE.rouge);
    expect(range[2].categorie).toMatchObject({ nom: "Autres", couleur: "gris", reservee: true });
    expect(rangerEtiquettes(PETIT, [])).toEqual([]);
  });
});

describe("ce qu'un équipier voit", () => {
  it("le catalogue sans les catégories réservées ; entier pour un manager", () => {
    expect(catalogueVisible(PETIT, true)).toBe(PETIT);
    expect(catalogueVisible(PETIT, false).categories.map((c) => c.id)).toEqual(["clients"]);
    expect(JSON.stringify(catalogueVisible(CATALOGUE_DEPART, false))).not.toMatch(/Liste noire|No-show|Avertissement/);
  });
  it("les allergies du catalogue de départ : un équipier les voit, les pose et les retire ; l'avertissement reste caché", () => {
    expect(catalogueVisible(CATALOGUE_DEPART, false).categories.map((c) => c.id)).toEqual(["allergies", "vip", "clients", "etat"]);
    expect(etiquettesVisibles(CATALOGUE_DEPART, ["Liste noire", "Gluten", "fruits à coque"], false)).toEqual(["Gluten", "fruits à coque"]);
    expect(etiquettesEquipier(CATALOGUE_DEPART, ["Liste noire", "Gluten"], ["Lait"], 20)).toEqual({ etiquettes: ["Liste noire", "Lait"] });
    // Une allergie seule ne fait plus dire que des informations sont réservées
    expect(etiquettesMasquees(CATALOGUE_DEPART, ["Gluten"], false)).toBe(false);
  });
  it("VIP puis allergies, à voir d'un coup d'œil, avec leur teinte", () => {
    expect(etiquettesDe(CATALOGUE_DEPART, ["Malouin", "gluten", "VIP 2", "Liste noire"], [ID_VIP, ID_ALLERGIES])).toEqual([{ nom: "VIP 2", couleur: "violet" }, { nom: "gluten", couleur: "ocre" }]);
  });
  it("jamais une étiquette d'une catégorie réservée, ni une étiquette hors catalogue", () => {
    const fiche = ["Liste noire", "Malouin", "Anniversaire", "liste NOIRE", "rapide", 3, null];
    expect(etiquettesVisibles(PETIT, fiche, false)).toEqual(["Malouin", "rapide"]);
    expect(etiquettesVisibles(PETIT, fiche, true)).toEqual(["Liste noire", "Malouin", "Anniversaire", "liste NOIRE", "rapide"]);
    expect(etiquettesVisibles(PETIT, null, false)).toEqual([]);
    expect(etiquetteVisible(PETIT, "Anniversaire", false)).toBe(false);
    expect(etiquetteVisible(PETIT, "Anniversaire", true)).toBe(true);
  });
  it("une étiquette retirée du catalogue ne devient pas visible pour autant (elle passe dans « Autres »)", () => {
    const sans: CatalogueEtiquettes = { categories: [cat("alerte", "Avertissement", [], { reservee: true }), PETIT.categories[1]] };
    expect(etiquettesVisibles(sans, ["Liste noire", "Malouin"], false)).toEqual(["Malouin"]);
  });
});

describe("un équipier enregistre une fiche", () => {
  const enBase = ["Liste noire", "Malouin", "Anniversaire"];
  it("n'efface ni les étiquettes réservées ni celles hors catalogue, et garde l'ordre de la fiche", () => {
    expect(etiquettesEquipier(PETIT, enBase, ["Malouin", "Rapide"], 20)).toEqual({ etiquettes: ["Liste noire", "Malouin", "Anniversaire", "Rapide"] });
    expect(etiquettesEquipier(PETIT, enBase, [], 20)).toEqual({ etiquettes: ["Liste noire", "Anniversaire"] });
    expect(etiquettesEquipier(PETIT, enBase, ["malouin"], 20)).toEqual({ etiquettes: enBase });
    expect(etiquettesEquipier(PETIT, null, ["Rapide"], 20)).toEqual({ etiquettes: ["Rapide"] });
  });
  it("ne pose ni une étiquette réservée ni une étiquette libre", () => {
    expect(etiquettesEquipier(PETIT, enBase, ["Liste noire"], 20)).toEqual({ erreur: ERREUR_ETIQUETTE_RESERVEE, interdit: true });
    expect(etiquettesEquipier(PETIT, enBase, ["Malouin", "Inventée"], 20)).toMatchObject({ interdit: true });
  });
  it("ne dépasse pas la limite de la fiche à cause de ce qu'il ne voit pas", () => {
    expect(etiquettesEquipier(PETIT, enBase, ["Malouin", "Rapide"], 3)).toHaveProperty("erreur");
    expect(etiquettesEquipier(PETIT, enBase, ["Malouin"], 3)).toHaveProperty("etiquettes");
  });
});

describe("validerFicheClient et les étiquettes", () => {
  it("accepte toujours une étiquette libre, hors catalogue", () => {
    expect(validerFicheClient({ etiquettes: ["Fête des 40 ans", "Malouin"] }, { manager: true })).toEqual({ valeurs: { etiquettes: ["Fête des 40 ans", "Malouin"] } });
  });
  it("laisse passer les étiquettes d'un équipier seulement quand la route applique le catalogue ; « bloqué » reste réservé", () => {
    expect(validerFicheClient({ etiquettes: ["Malouin"] }, { manager: false })).toMatchObject({ interdit: true });
    expect(validerFicheClient({ etiquettes: ["Malouin"] }, { manager: false, etiquettesParCatalogue: true })).toEqual({ valeurs: { etiquettes: ["Malouin"] } });
    expect(validerFicheClient({ bloque: true }, { manager: false, etiquettesParCatalogue: true })).toMatchObject({ interdit: true });
  });
});

describe("renommer une étiquette sur les fiches", () => {
  const apres: CatalogueEtiquettes = { categories: [cat("clients", "Clients", ["Saint-Malo", "Rapide"])] };
  it("exige le nouveau nom dans le catalogue enregistré, et l'ancien hors du catalogue", () => {
    expect(validerRenommage(apres, " Malouin ", "Saint-Malo")).toEqual({ ancien: "Malouin", nouveau: "Saint-Malo" });
    expect(validerRenommage(apres, "Malouin", "Inconnue")).toHaveProperty("erreur");
    expect(validerRenommage(apres, "Rapide", "Saint-Malo")).toHaveProperty("erreur");
    expect(validerRenommage(apres, "Saint-Malo", "Saint-Malo")).toHaveProperty("erreur");
    expect(validerRenommage(apres, "", "Saint-Malo")).toHaveProperty("erreur");
    expect(validerRenommage(apres, 3, "Saint-Malo")).toHaveProperty("erreur");
    expect(validerRenommage(apres, "x".repeat(41), "Saint-Malo")).toHaveProperty("erreur");
  });
  it("accepte un simple changement d'écriture", () => {
    expect(validerRenommage(apres, "saint-malo", "Saint-Malo")).toEqual({ ancien: "saint-malo", nouveau: "Saint-Malo" });
  });
  it("remplace à sa place, sans casse ni accents, et sans doublon", () => {
    expect(renommerSurFiche(["VIP 1", "malouin", "Rapide"], "Malouin", "Saint-Malo")).toEqual(["VIP 1", "Saint-Malo", "Rapide"]);
    expect(renommerSurFiche(["Malouin", "Rapide", "Saint-Malo"], "Malouin", "Saint-Malo")).toEqual(["Saint-Malo", "Rapide"]);
    expect(renommerSurFiche(["saint-malo"], "saint-malo", "Saint-Malo")).toEqual(["Saint-Malo"]);
  });
  it("ne touche pas une fiche qui ne la porte pas, ou qui porte déjà le nouveau nom", () => {
    expect(renommerSurFiche(["VIP 1", "Rapide"], "Malouin", "Saint-Malo")).toBeNull();
    expect(renommerSurFiche(["Saint-Malo"], "saint-malo", "Saint-Malo")).toBeNull();
    expect(renommerSurFiche(null, "Malouin", "Saint-Malo")).toBeNull();
  });
});

describe("propositions de renommage restées sans réponse", () => {
  const q = (ancien: string, nouveau: string, etat = "question") => ({ ancien, nouveau, etat });
  it("restent proposées après un autre enregistrement, au même rang", () => {
    expect(suivreRenommages([q("A", "B")], [])).toEqual([q("A", "B")]);
    expect(suivreRenommages([q("A", "B", "cours")], [q("C", "D")])).toEqual([q("A", "B", "cours"), q("C", "D")]);
  });
  it("visent le dernier nom quand l'étiquette est renommée deux fois, et s'effacent si elle reprend le premier", () => {
    expect(suivreRenommages([q("A", "B")], [q("B", "C")])).toEqual([q("A", "C"), q("B", "C")]);
    expect(suivreRenommages([q("A", "B")], [q("B", "A")])).toEqual([q("A", "A", "laisse"), q("B", "A")]);
  });
});

describe("ce qui est caché à un équipier se dit, sans dire quoi", () => {
  const c: CatalogueEtiquettes = { categories: [{ ...cat("allergies", "Allergies", ["Arachides"]), reservee: true }, { ...cat("clients", "Clients", ["Malouin"]), reservee: false }] };
  it("vrai pour une étiquette réservée ou hors catalogue, jamais pour un manager", () => {
    expect(etiquettesMasquees(c, ["Malouin", "arachides"], false)).toBe(true);
    expect(etiquettesMasquees(c, ["Allergènes"], false)).toBe(true);
    expect(etiquettesMasquees(c, ["malouin", " "], false)).toBe(false);
    expect(etiquettesMasquees(c, null, false)).toBe(false);
    expect(etiquettesMasquees(c, ["Arachides", "Allergènes"], true)).toBe(false);
  });
});

describe("étiquettes changées depuis l'ouverture de la fiche", () => {
  it("compare les listes sans regarder l'ordre", () => {
    expect(etiquettesOntChange(["A", "B"], ["B", "A"])).toBe(false);
    expect(etiquettesOntChange([], [])).toBe(false);
    expect(etiquettesOntChange(["A"], ["A", "Arachides"])).toBe(true);
    expect(etiquettesOntChange(["A", "B"], ["A"])).toBe(true);
    expect(etiquettesOntChange(["vip"], ["VIP"])).toBe(true);
  });
  it("la liste de départ est contrôlée, et ne suffit pas à enregistrer", () => {
    expect(validerFicheClient({ etiquettes: ["A"], etiquettes_depart: [] }, { manager: true })).toEqual({ valeurs: { etiquettes: ["A"], etiquettes_depart: [] } });
    expect(validerFicheClient({ etiquettes: ["A"], etiquettes_depart: [3] }, { manager: true })).toHaveProperty("erreur");
    expect(validerFicheClient({ etiquettes_depart: ["A"] }, { manager: true })).toEqual({ erreur: "Rien à enregistrer." });
  });
});

describe("saisie d'une catégorie dans les réglages", () => {
  const c = { ...cat("vip", "VIP", ["VIP 4", "VIP 5"]), reservee: false };
  const b = brouillonDe(c);
  const pris = (r: ReturnType<typeof integrerSaisie>) => { if ("erreur" in r) throw new Error(r.erreur); return r.brouillon; };
  it("emporte ce qui est tapé sans « Renommer » ni « Ajouter »", () => {
    const s = pris(integrerSaisie(b, { rang: 1, nom: "VIP 5", texte: " VIP  Or " }, " Voisin "));
    expect(categorieDuBrouillon("vip", s).etiquettes).toEqual(["VIP 4", "VIP Or", "Voisin"]);
    expect(s.etiquettes[1].origine).toBe("VIP 5");
    expect(brouillonInchange(c, s)).toBe(false);
    expect(memeCategorie(s.base, c)).toBe(true);
  });
  it("ne change rien pour un champ vide, inchangé, ou ouvert sur une étiquette qui n'est plus là", () => {
    expect(pris(integrerSaisie(b, { rang: 1, nom: "VIP 5", texte: " " }, " "))).toBe(b);
    expect(pris(integrerSaisie(b, { rang: 1, nom: "VIP 5", texte: "VIP 5" }, ""))).toBe(b);
    expect(pris(integrerSaisie(b, { rang: 0, nom: "VIP 5", texte: "VIP Or" }, ""))).toBe(b);
  });
  it("refuse un nom déjà dans la catégorie, mais accepte un changement d'écriture", () => {
    expect(integrerSaisie(b, null, "vip 4")).toHaveProperty("erreur");
    expect(integrerSaisie(b, { rang: 1, nom: "VIP 5", texte: "vip 4" }, "")).toHaveProperty("erreur");
    expect(pris(integrerSaisie(b, { rang: 1, nom: "VIP 5", texte: "Vip 5" }, "")).etiquettes[1].nom).toBe("Vip 5");
  });
  it("repose sur la catégorie enregistrée ce qui a été changé pendant l'envoi", () => {
    const envoye = pris(integrerSaisie(b, { rang: 1, nom: "VIP 5", texte: "VIP Or" }, "Voisin"));
    const enregistree = categorieDuBrouillon("vip", envoye);
    const repose = reposerBrouillon({ ...envoye, reservee: true }, envoye, enregistree);
    expect(memeCategorie(repose.base, enregistree)).toBe(true);
    // Le renommage déjà enregistré n'est pas proposé une seconde fois
    expect(repose.etiquettes.every((e) => e.origine === e.nom)).toBe(true);
    expect(brouillonInchange(enregistree, repose)).toBe(false);
  });
  it("voit qu'une catégorie a changé ailleurs, quel que soit le champ", () => {
    expect(memeCategorie(c, { ...c, etiquettes: [...c.etiquettes] })).toBe(true);
    for (const autre of [{ ...c, reservee: true }, { ...c, nom: "V" }, { ...c, couleur: "prune" as const }, { ...c, etiquettes: ["VIP 4"] }, { ...c, etiquettes: ["VIP 5", "VIP 4"] }]) expect(memeCategorie(c, autre)).toBe(false);
  });
});

describe("un nom quitté ne se reprend pas avant la fin de son renommage", () => {
  const e = (nom: string, origine: string | null) => ({ nom, origine });
  it("refuse la chaîne, l'échange et l'ajout sous un nom qui vient d'être quitté", () => {
    expect(nomReprisTropTot([e("VIP 5", "VIP 4"), e("VIP Or", "VIP 5")], [])).toContain("VIP 5");
    expect(nomReprisTropTot([e("B", "A"), e("A", "B")], [])).not.toBeNull();
    expect(nomReprisTropTot([e("B", "A"), e("a", null)], [])).not.toBeNull();
  });
  it("laisse passer les renommages simples et les changements d'écriture", () => {
    expect(nomReprisTropTot([e("B", "A"), e("C", "C"), e("D", null), e("Vip", "VIP")], [])).toBeNull();
  });
  it("refuse aussi tant que le renommage sur les fiches n'est pas fini, sauf si on a choisi de les laisser", () => {
    const suite = (etat: string, sautees = 0) => [{ ancien: "VIP 5", nouveau: "VIP Or", etat, sautees }];
    const reprise = [e("VIP 5", "VIP 4"), e("VIP Or", "VIP Or")];
    for (const etat of ["question", "cours", "erreur"]) expect(nomReprisTropTot(reprise, suite(etat))).not.toBeNull();
    expect(nomReprisTropTot(reprise, suite("fait", 2))).not.toBeNull();
    expect(nomReprisTropTot(reprise, suite("fait"))).toBeNull();
    expect(nomReprisTropTot(reprise, suite("laisse"))).toBeNull();
    // Revenir à son propre ancien nom reste possible
    expect(nomReprisTropTot([e("VIP 5", "VIP Or")], suite("question"))).toBeNull();
  });
});

describe("contraste des étiquettes", () => {
  const rvb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const clarte = (c: number[]) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contraste = (a: number[], b: number[]) => { const [x, y] = [clarte(a), clarte(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const teinte = (c: string, fond: string) => rvb(c).map((v, i) => v * 0.12 + rvb(fond)[i] * 0.88);
  it("chaque teinte se lit sur sa pilule, posée sur un cadre blanc, et en blanc sur la pilule pleine", () => {
    for (const t of TEINTES) {
      const c = COULEUR_TEINTE[t];
      expect(contraste(rvb(c), teinte(c, "#ffffff")), t).toBeGreaterThanOrEqual(4.5);
      expect(contraste(rvb(c), [255, 255, 255]), t).toBeGreaterThanOrEqual(4.5);
    }
    expect(contraste(rvb(COULEUR_TEINTE.ocre), teinte(COULEUR_TEINTE.ocre, "#f7f3ec"))).toBeGreaterThanOrEqual(4.5);
  });
});
