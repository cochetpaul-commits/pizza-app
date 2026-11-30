import { describe, it, expect } from "vitest";
import { lireUnite, uniteStock, versUniteStock, libelleUniteStock } from "@/lib/stock/unites";

describe("lireUnite", () => {
  it("lit les unités de mesure seules", () => {
    expect(lireUnite("g")).toEqual({ nombre: 1, contenu: 1, mesure: "g" });
    expect(lireUnite("kg")).toEqual({ nombre: 1, contenu: 1000, mesure: "g" });
    expect(lireUnite("cL")).toEqual({ nombre: 1, contenu: 10, mesure: "ml" });
    expect(lireUnite("L")).toEqual({ nombre: 1, contenu: 1000, mesure: "ml" });
  });
  it("lit les conditionnements de commande", () => {
    expect(lireUnite("pièce 1,5 kg")).toEqual({ nombre: 1, contenu: 1500, mesure: "g" });
    expect(lireUnite("colis de 6 pots 500 g")).toEqual({ nombre: 6, contenu: 500, mesure: "g" });
    expect(lireUnite("colis 16 × 125 g")).toEqual({ nombre: 16, contenu: 125, mesure: "g" });
    expect(lireUnite("carton de 24 bouteilles 330 ml")).toEqual({ nombre: 24, contenu: 330, mesure: "ml" });
    expect(lireUnite("fût 30 l")).toEqual({ nombre: 1, contenu: 30000, mesure: "ml" });
    expect(lireUnite("colis de 100")).toEqual({ nombre: 100, contenu: null, mesure: null });
  });
  it("prend un mot sans chiffre pour une pièce", () => {
    for (const u of ["pc", "pcs", "bouteille", "carton", "sachet", "", null]) expect(lireUnite(u)).toEqual({ nombre: 1, contenu: null, mesure: null });
  });
});

describe("versUniteStock", () => {
  const jambon = { default_unit: "g", piece_weight_g: 7000 };
  const bouteille = { default_unit: "pc", piece_volume_ml: 700, purchase_unit_label: "bouteille" };
  const burrata = { default_unit: "pc", piece_weight_g: 125 };

  it("compte un produit au poids en kilos, quelle que soit la source", () => {
    expect(uniteStock(jambon)).toBe("kg");
    expect(versUniteStock(70, "g", jambon).quantite).toBeCloseTo(0.07); // une Crudo vendue
    expect(versUniteStock(1, "pc", jambon).quantite).toBeCloseTo(7); // un jambon facturé à la pièce
    expect(versUniteStock(6.8, "kg", jambon).quantite).toBeCloseTo(6.8); // facturé au poids réel
    expect(versUniteStock(2, "colis de 6 pots 500 g", jambon).quantite).toBeCloseTo(6);
  });
  it("compte une bouteille en bouteilles", () => {
    expect(versUniteStock(4, "cl", bouteille).quantite).toBeCloseTo(40 / 700); // une dose de cocktail
    expect(versUniteStock(2, "carton de 6 bouteilles 700 ml", bouteille).quantite).toBeCloseTo(12);
    expect(versUniteStock(0.25, "bouteille", bouteille).quantite).toBeCloseTo(0.25);
    expect(versUniteStock(3, "pc", bouteille).quantite).toBe(3);
    expect(libelleUniteStock(bouteille)).toBe("bouteille");
  });
  it("compte un produit à la pièce vendu au gramme", () => {
    expect(versUniteStock(250, "g", burrata).quantite).toBeCloseTo(2);
    expect(versUniteStock(1, "colis 16 × 125 g", burrata).quantite).toBeCloseTo(16);
  });
  it("signale ce qui ne se convertit pas au lieu de l'additionner", () => {
    expect(versUniteStock(250, "g", { default_unit: "pc" })).toEqual({ quantite: null, raison: "poids d'une pièce manquant sur la fiche" });
    expect(versUniteStock(2, "pc", { default_unit: "g" })).toEqual({ quantite: null, raison: "poids d'une pièce manquant sur la fiche" });
  });
  it("sans poids sur la fiche, un pot commandé reste une pièce", () => {
    expect(versUniteStock(2, "pièce 25 kg", { default_unit: "pc" }).quantite).toBe(2);
    expect(versUniteStock(1, "colis de 6 pots 500 g", { default_unit: "pc" }).quantite).toBe(6);
  });
  it("donne « pièce » quand la fiche n'a pas de mot pour l'unité", () => {
    expect(libelleUniteStock({ default_unit: "pc", purchase_unit_label: "kg" })).toBe("pièce");
    expect(libelleUniteStock({ default_unit: "g" })).toBe("kg");
  });
});
