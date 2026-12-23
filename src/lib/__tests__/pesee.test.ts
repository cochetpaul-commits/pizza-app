import { describe, expect, it } from "vitest";
import { calculerPesee, mentionPoids } from "@/lib/fiche/pesee";

describe("pesée après cuisson", () => {
  it("applique le rendement au poids cru de la fiche quand on a fait la quantité de la fiche", () => {
    expect(calculerPesee(8190, 8190, 7116)).toEqual({ cuit_g: 7116, rendement: 7116 / 8190 });
  });
  it("marche quand on a fait une autre quantité que la fiche (demi-recette)", () => {
    const p = calculerPesee(4000, 2000, 1500);
    expect(p?.cuit_g).toBe(3000);
    expect(p?.rendement).toBeCloseTo(0.75);
  });
  it("accepte un poids qui augmente à la cuisson (polenta, riz)", () => {
    expect(calculerPesee(500, 500, 1400)?.cuit_g).toBe(1400);
  });
  it("sans poids cru connu, retient le poids obtenu", () => {
    expect(calculerPesee(0, 1500, 1200)?.cuit_g).toBe(1200);
  });
  it("refuse un poids manquant, nul ou un rendement invraisemblable", () => {
    expect(calculerPesee(1000, 0, 800)).toBeNull();
    expect(calculerPesee(1000, 1000, 0)).toBeNull();
    expect(calculerPesee(1000, NaN, 800)).toBeNull();
    expect(calculerPesee(1000, 1000, 10)).toBeNull();
    expect(calculerPesee(1000, 100, 1000)).toBeNull();
  });
  it("dit d'où vient le poids", () => {
    expect(mentionPoids(true)).toBe("poids pesé");
    expect(mentionPoids(false)).toBe("poids cru (non pesé)");
  });
});
