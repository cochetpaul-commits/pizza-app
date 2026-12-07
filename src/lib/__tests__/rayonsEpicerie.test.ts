import { describe, it, expect } from "vitest";
import { RAYONS_EPICERIE, cleRayonEpicerie, devinerRayonEpicerie, rayonEpicerie, rayonEpicerieDeCle } from "@/lib/rayonsEpicerie";

describe("devinerRayonEpicerie", () => {
  it("range d'après la catégorie, la sous-catégorie et le nom", () => {
    expect(devinerRayonEpicerie({ category: "epicerie_salee", sub_category: "Pâtes, riz & céréales", name: "FETTUCCINE AU CITRON 250GR" })).toBe("pates_riz");
    expect(devinerRayonEpicerie({ category: "autre", name: "POMODORINI 12 X 400 STRIPE" })).toBe("tomates");
    expect(devinerRayonEpicerie({ category: "sauce", name: "CRÈME D'OLIVE NOIR 130 GR" })).toBe("sauces");
    expect(devinerRayonEpicerie({ category: "epicerie_salee", sub_category: "Épicerie", name: "CHIPS 100 GR SAVEUR PESTO" })).toBe("aperitif");
    expect(devinerRayonEpicerie({ category: "epicerie_sucree", name: "PANETTONE CHOCOLAT 500GR" })).toBe("biscuits");
    expect(devinerRayonEpicerie({ category: "fruit", name: "CONFITURES DE FIGUES EXTRA" })).toBe("douceurs");
    expect(devinerRayonEpicerie({ category: "liqueurs", name: "LIMONCELLO" })).toBe("cave_spiritueux");
    expect(devinerRayonEpicerie({ category: "soft", name: "ACQUA FRIZZANTE" })).toBe("cave_sans_alcool");
    expect(devinerRayonEpicerie({ category: "emballage", name: "SAC KRAFT" })).toBeNull();
  });
});

describe("rayons d'épicerie", () => {
  it("ont des codes uniques et un rayon de repli", () => {
    expect(new Set(RAYONS_EPICERIE.map((r) => r.code)).size).toBe(RAYONS_EPICERIE.length);
    expect(rayonEpicerie("inconnu").code).toBe("autres");
    expect(rayonEpicerie(null).code).toBe("autres");
  });
  it("code et relit une clé de groupe", () => {
    expect(rayonEpicerieDeCle(cleRayonEpicerie(rayonEpicerie("fromages")))?.libelle).toBe("Fromages");
    expect(rayonEpicerieDeCle("metro:boucherie")).toBeNull();
  });
});
