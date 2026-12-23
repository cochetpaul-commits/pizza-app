import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));

import { coutAuKilo, poidsAEnregistrer, poidsChampManuel, poidsPourCout } from "@/lib/fiche/poids";
import { COLONNES_RECALCUL, calculerDepuis, majRecalcul } from "@/lib/fiche/recalculServeur";

const base = { existante: true, cuitAuChargement: null, cuitMaintenant: null };

describe("poids de la fiche à l'enregistrement", () => {
  it("garde un poids saisi à la main, même si les ingrédients changent", () => {
    const d = poidsAEnregistrer({ ...base, enregistre: 3545, cruAuChargement: 4545, cruMaintenant: 5000 });
    expect(d).toEqual({ poids: 3545, aDemander: null, raison: "manuel" });
  });
  it("garde l'ancien défaut de 1 000 g quand il diffère de la somme", () => {
    expect(poidsAEnregistrer({ ...base, enregistre: 1000, cruAuChargement: 4740, cruMaintenant: 4740 }).poids).toBe(1000);
  });
  it("poids égal à la somme et ingrédients inchangés : rien à demander", () => {
    expect(poidsAEnregistrer({ ...base, enregistre: 1500, cruAuChargement: 1500, cruMaintenant: 1500 })).toEqual({ poids: 1500, aDemander: null, raison: "inchange" });
  });
  it("poids égal à la somme et ingrédients modifiés : propose, ne change rien tant qu'on n'a pas choisi", () => {
    const d = poidsAEnregistrer({ ...base, enregistre: 1500, cruAuChargement: 1500, cruMaintenant: 1800 });
    expect(d.poids).toBe(1500);
    expect(d.aDemander).toEqual({ enregistre: 1500, propose: 1800 });
  });
  it("fiche sans poids : propose la somme, sans l'imposer", () => {
    const d = poidsAEnregistrer({ ...base, enregistre: 0, cruAuChargement: 900, cruMaintenant: 900 });
    expect(d.poids).toBe(0);
    expect(d.aDemander).toEqual({ enregistre: 0, propose: 900 });
  });
  it("tous les ingrédients retirés : le poids enregistré reste", () => {
    expect(poidsAEnregistrer({ ...base, enregistre: 1500, cruAuChargement: 1500, cruMaintenant: 0 }).poids).toBe(1500);
  });
  it("un poids après cuisson saisi dans la fiche devient le poids", () => {
    expect(poidsAEnregistrer({ existante: true, enregistre: 8190, cruAuChargement: 8190, cruMaintenant: 8190, cuitAuChargement: null, cuitMaintenant: 7116 })).toEqual({ poids: 7116, aDemander: null, raison: "cuit_saisi" });
  });
  it("un poids après cuisson déjà là ne force rien", () => {
    expect(poidsAEnregistrer({ existante: true, enregistre: 7000, cruAuChargement: 8190, cruMaintenant: 9000, cuitAuChargement: 7116, cuitMaintenant: 7116 }).poids).toBe(7000);
  });
  it("nouvelle fiche : somme des ingrédients", () => {
    expect(poidsAEnregistrer({ existante: false, enregistre: null, cruAuChargement: 0, cruMaintenant: 640, cuitAuChargement: null, cuitMaintenant: null }).poids).toBe(640);
  });
  it("coût au kilo sur le poids donné", () => {
    expect(coutAuKilo(12.98, 1500)).toBe(8.65);
    expect(coutAuKilo(12.98, 0)).toBeNull();
  });
});

describe("recalcul des coûts", () => {
  it("n'écrit que des coûts : ni poids ni quantité", () => {
    const maj = majRecalcul({ sell_price: 10 }, { total_cost: 5, cost_per_portion: 1, yield_grams: 999, cost_per_kg: 5, poids_cru: 1200, margin_rate: 0.9 });
    expect(Object.keys(maj).sort()).toEqual([...COLONNES_RECALCUL].sort());
    expect(maj).not.toHaveProperty("yield_grams");
    expect(maj).not.toHaveProperty("cooked_weight_g");
    expect(maj).not.toHaveProperty("portions_count");
  });
  it("une sous-recette au poids saisi à la main garde son poids, et le plat reprend son coût au kilo", () => {
    const ings = [
      { id: "tomate", name: "Tomate", category: "legumes", allergens: null, cost_per_unit: null, cost_per_kg: null, purchase_price: 2, purchase_unit: 1, purchase_unit_label: "kg", density_g_per_ml: null, piece_weight_g: null, piece_volume_ml: null, establishments: null, source: null },
      { id: "sauce", name: "Sauce", category: "preparation", allergens: null, cost_per_unit: null, cost_per_kg: null, purchase_price: 2, purchase_unit: 1, purchase_unit_label: "kg", density_g_per_ml: null, piece_weight_g: null, piece_volume_ml: null, establishments: null, source: "recette_maison" },
    ];
    const fiche = (id: string, yield_grams: number, output: string | null) => ({ id, name: id, category: "preparation", portions_count: 1, ball_weight_g: null, cooked_weight_g: null, sell_price: null, establishments: null, total_cost: 0, cost_per_kg: null, yield_grams, output_ingredient_id: output });
    const r = calculerDepuis(ings, [], [fiche("f-sauce", 500, "sauce"), fiche("f-plat", 300, null)], [
      { recipe_id: "f-sauce", ingredient_id: "tomate", qty: 1000, unit: "g" },
      { recipe_id: "f-plat", ingredient_id: "sauce", qty: 100, unit: "g" },
    ]);
    const sauce = r.couts.get("f-sauce")!, plat = r.couts.get("f-plat")!;
    expect(sauce.yield_grams).toBe(500);      // 1 000 g de tomates, 500 g enregistrés : le poids reste 500
    expect(sauce.cost_per_kg).toBe(4);        // 2 € sur 500 g
    expect(plat.total_cost).toBe(0.4);        // 100 g de sauce à 4 € le kilo
    expect(plat.yield_grams).toBe(300);
  });
});

describe("ancien formulaire cuisine : champ de poids saisi à la main", () => {
  it("champ vide sur une fiche existante : la colonne n'est pas écrite", () => {
    expect(poidsChampManuel({ existante: true, champ: "", cru: 1200 })).toBeUndefined();
  });
  it("champ à zéro sur une fiche existante : pas écrit non plus", () => {
    expect(poidsChampManuel({ existante: true, champ: 0, cru: 1200 })).toBeUndefined();
  });
  it("poids saisi : écrit tel quel, même différent de la somme", () => {
    expect(poidsChampManuel({ existante: true, champ: 3545, cru: 4545 })).toBe(3545);
  });
  it("nouvelle fiche sans saisie : somme des ingrédients", () => {
    expect(poidsChampManuel({ existante: false, champ: "", cru: 640.4 })).toBe(640);
  });
  it("le coût au kilo garde le poids enregistré quand le champ est vidé", () => {
    expect(poidsPourCout("", 1500)).toBe(1500);
    expect(poidsPourCout(800, 1500)).toBe(800);
    expect(poidsPourCout("", null)).toBeNull();
  });
});
