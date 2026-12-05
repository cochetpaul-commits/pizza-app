import { describe, it, expect } from "vitest";
import { tvaFiche } from "@/lib/fiche/tva";
import type { IngredientRef, LigneIngredient } from "@/components/fiche/ficheTypes";

const ing = (prixAuGramme: number, tva: number | null): IngredientRef => ({ id: "x", nom_court: "x", nom_produit: "x", prix_base: prixAuGramme, unite_base: "g", allergenes: [], cpu: { g: prixAuGramme }, tva_achat: tva });
const ligne = (g: number, i: IngredientRef): LigneIngredient => ({ key: String(Math.random()), ingredient_id: "x", ingredient: i, quantite: g, unite: "g", zone: "principal" as LigneIngredient["zone"] });

describe("tvaFiche", () => {
  it("compare la TVA payée sur les ingrédients et la TVA collectée, par portion", () => {
    // 4 portions : 800 g à 0,01 €/g (8 € à 5,5 %) et 100 g à 0,02 €/g (2 € à 20 %)
    const t = tvaFiche([ligne(800, ing(0.01, 5.5)), ligne(100, ing(0.02, 20))], 4, 12, 10);
    expect(t.achat).toBe(0.21); // (0,44 + 0,40) / 4
    expect(t.tauxMoyenAchat).toBe(8.4);
    expect(t.vente).toBe(1.2);
    expect(t.aReverser).toBe(0.99);
    expect(t.lignesSansTaux).toBe(0);
  });
  it("compte un ingrédient sans taux à 5,5 % et le signale", () => {
    const t = tvaFiche([ligne(100, ing(0.1, null))], 1, 30, 10);
    expect(t.achat).toBe(0.55);
    expect(t.lignesSansTaux).toBe(1);
  });
  it("ne plante pas sur une fiche vide", () => {
    expect(tvaFiche([], 0, 0, 10)).toEqual({ achat: 0, tauxMoyenAchat: null, vente: 0, aReverser: 0, lignesSansTaux: 0 });
  });
});
