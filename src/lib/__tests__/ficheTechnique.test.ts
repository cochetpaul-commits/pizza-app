import { describe, expect, it } from "vitest";
import { clairCategorie, couleurCategorie, decouperProcede, grouperIngredients, quantite } from "@/lib/ficheTechnique";

describe("fiche technique PDF", () => {
  it("couleurs par catégorie", () => {
    expect(couleurCategorie("plat_cuisine")).toBe("#0F4C81");
    expect(couleurCategorie("dessert")).toBe("#F0C05A");
    expect(couleurCategorie("preparation")).toBe("#6667AB");
    // Les sauces suivent les préparations, une catégorie inconnue aussi
    expect(couleurCategorie("sauce")).toBe("#6667AB");
    expect(couleurCategorie("inconnue")).toBe("#6667AB");
    // La table des catégories passe avant la copie de secours
    expect(couleurCategorie("dessert", { dessert: "#123456" })).toBe("#123456");
    expect(couleurCategorie("sauce", { preparation: "#abcdef", sauce: "#000000" })).toBe("#abcdef");
    expect(clairCategorie("plat_cuisine")).toBe("#e7edf2");
    expect(clairCategorie("dessert", { dessert: "#000000" })).toBe("#e6e6e6");
  });
  it("découpe le procédé en phases, numérotation continue", () => {
    const p = decouperProcede(["PESTO : Mettre basilic dans le robot.", "Mixer.", "BASE : Chauffer l'huile.", "FAÇONNAGE : Remplir les moules."]);
    expect(p.map((x) => x.phase)).toEqual(["Pesto", "Base", "Façonnage"]);
    expect(p[0].etapes).toEqual([{ n: 1, texte: "Mettre basilic dans le robot." }, { n: 2, texte: "Mixer." }]);
    expect(p[2].etapes[0].n).toBe(4);
  });
  it("sans phase : un seul bloc ; une phrase ordinaire avec deux-points n'ouvre pas de phase", () => {
    const p = decouperProcede(["Former des boules de 80 g : poser la plaque sur la balance.", "Cuire."]);
    expect(p).toHaveLength(1);
    expect(p[0].phase).toBeNull();
    expect(p[0].etapes).toHaveLength(2);
  });
  it("ingrédients avant / après cuisson seulement quand il y a les deux", () => {
    expect(grouperIngredients([{ nom: "a", qte: 1, unite: "g", stage: "pre" }])).toHaveLength(1);
    const g = grouperIngredients([{ nom: "a", qte: 1, unite: "g", stage: "pre" }, { nom: "b", qte: 2, unite: "g", stage: "post" }]);
    expect(g.map((x) => x.titre)).toEqual(["Avant cuisson", "Après cuisson"]);
  });
  it("quantités lisibles", () => {
    expect(quantite(5000, "g")).toEqual({ q: "5", u: "kg" });
    expect(quantite(2500, "g")).toEqual({ q: "2,5", u: "kg" });
    expect(quantite(125, "g")).toEqual({ q: "125", u: "g" });
    expect(quantite(150, "cl")).toEqual({ q: "1,5", u: "l" });
    expect(quantite(28, "pcs")).toEqual({ q: "28", u: "pièces" });
  });
});

import { nomLisible, titreFiche } from "@/lib/ficheTechnique";
describe("noms lisibles (brief V3)", () => {
  it("titre sans préfixe de travail", () => {
    expect(titreFiche("PM Nov24 - Poivrons Rôtis")).toBe("Poivrons Rôtis");
    expect(titreFiche("PM Nov24 Bolognese")).toBe("Bolognese");
    expect(titreFiche("Tiramisù")).toBe("Tiramisù");
  });
  it("ingrédients sans poids, calibres ni codes", () => {
    expect(nomLisible("EPINARD BRANCHE600G ROCHAMBEAU")).toBe("Epinard branche rochambeau");
    expect(nomLisible("MASCARPONE DE VACHE 41% 500 G")).toBe("Mascarpone de vache 41%");
    expect(nomLisible("POIVRON ROUGE ESPAGNE C1 ~200 G")).toBe("Poivron rouge espagne");
    expect(nomLisible("OIGNON JAUNE 50/80 FRANCE C1")).toBe("Oignon jaune france");
    expect(nomLisible("BISCUIT CUILLÈRE")).toBe("Biscuit cuillère");
  });
});

describe("couleur des familles de préparations", () => {
  it("reprend la couleur du poste servi, sinon la couleur propre de la famille", async () => {
    const { couleurFiche, couleurFamillePrep, COULEUR_A_CLASSER } = await import("../ficheTechnique");
    const palette = { dessert: "#111111", pizza: "#222222", antipasti: "#333333", plat_cuisine: "#444444", preparation: "#555555" };
    expect(couleurFiche("preparation", "Desserts", palette)).toBe("#111111");
    expect(couleurFiche("preparation", "Pizza", palette)).toBe("#222222");
    expect(couleurFiche("preparation", "Entrées", palette)).toBe("#333333");
    expect(couleurFiche("preparation", " Plats et garnitures ", palette)).toBe("#444444");
    expect(couleurFiche("preparation", "Sauces et crèmes", palette)).toBe("#955251");
    expect(couleurFiche("sauce", null, palette)).toBe("#955251");
    expect(couleurFiche("preparation", "Pestos et condiments", palette)).toBe("#88B04B");
    expect(couleurFiche("preparation", null, palette)).toBe(COULEUR_A_CLASSER);
    expect(couleurFamillePrep("À classer", palette)).toBe(COULEUR_A_CLASSER);
    expect(couleurFiche("dessert", "Desserts", palette)).toBe("#111111");
    expect(couleurFiche("plat_cuisine", null, palette)).toBe("#444444");
  });
});
