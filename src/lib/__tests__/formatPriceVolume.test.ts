import { describe, it, expect } from "vitest";
import { fmtContent, formatIngredientPrice } from "@/lib/formatPrice";

describe("contenu d'une bouteille", () => {
  it("750 ml s'écrit 75 cl, pas 750cl", () => {
    expect(fmtContent(750, null)).toBe("75 cl");
    expect(fmtContent(330, null)).toBe("33 cl");
    expect(fmtContent(1500, null)).toBe(fmtContent(1500, null).replace("cl", "L"));
  });
  it("« piece » ne devient pas « piec »", () => {
    const prix = formatIngredientPrice(
      { piece_weight_g: null, piece_volume_ml: null, cost_per_kg: null, cost_per_unit: null, purchase_price: 27.2, purchase_unit_label: "piece" } as never,
      null,
    );
    expect(prix).not.toContain("piec");
  });
});
