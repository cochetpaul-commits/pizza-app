import { describe, expect, it } from "vitest";
import { equipeDe, gereesDuCompte, normaliserGerees, peutGerer } from "@/lib/planning/equipesGerees";

describe("équipes gérées par un responsable", () => {
  it("lit une liste propre, et rien quand elle est vide", () => {
    expect(normaliserGerees([" Cuisine ", "Cuisine", "", 3])).toEqual(["Cuisine"]);
    expect(normaliserGerees([])).toBeNull();
    expect(normaliserGerees(null)).toBeNull();
  });
  it("réunit les fiches d'un même compte", () => {
    expect(gereesDuCompte([{ equipes_gerees: ["Cuisine"] }, { equipes_gerees: ["Shop"] }])).toEqual(["Cuisine", "Shop"]);
    expect(gereesDuCompte([{ equipes_gerees: null }])).toBeNull();
    expect(gereesDuCompte([])).toBeNull();
  });
  it("prend l'équipe du métier avant celle de la fiche", () => {
    expect(equipeDe("Salle", ["Cuisine"])).toBe("Salle");
    expect(equipeDe(null, ["Cuisine", "Salle"])).toBe("Cuisine");
    expect(equipeDe(null, [])).toBeNull();
  });
  it("laisse tout faire sans limite, et seulement ses équipes avec", () => {
    expect(peutGerer(null, "Salle")).toBe(true);
    expect(peutGerer(["Cuisine"], "Cuisine")).toBe(true);
    expect(peutGerer(["Cuisine"], "Salle")).toBe(false);
    expect(peutGerer(["Cuisine"], null)).toBe(false);
  });
});
