import { describe, expect, it } from "vitest";
import { avantApres, calculerPesee } from "@/lib/fiche/pesee";

describe("pesée après cuisson", () => {
  it("quantité exacte de la fiche", () => {
    expect(calculerPesee(8190, 8190, 7116)).toEqual({ cuit_g: 7116, rendement: 7116 / 8190 });
  });
  it("demi-recette : le rendement est ramené à la quantité de la fiche", () => {
    expect(calculerPesee(8000, 4000, 3000)?.cuit_g).toBe(6000);
  });
  it("fiche sans poids cru : le poids obtenu vaut pour la recette", () => {
    expect(calculerPesee(0, 1000, 800)?.cuit_g).toBe(800);
  });
  it("saisie incomplète ou aberrante : rien", () => {
    expect(calculerPesee(1000, 0, 800)).toBeNull();
    expect(calculerPesee(1000, 1000, 0)).toBeNull();
    expect(calculerPesee(1000, 1000, 10)).toBeNull();
    expect(calculerPesee(1000, 100, 1000)).toBeNull();
  });
  it("avant et après : poids et coût au kilo, sans rien changer", () => {
    expect(avantApres(20, 2000, 1600)).toEqual({ poids_avant: 2000, poids_apres: 1600, kg_avant: 10, kg_apres: 12.5, ecart_pct: 25 });
  });
  it("fiche sans poids avant la pesée : pas d'écart calculé", () => {
    const r = avantApres(20, 0, 1600);
    expect(r.kg_avant).toBeNull();
    expect(r.kg_apres).toBe(12.5);
    expect(r.ecart_pct).toBeNull();
  });
});
