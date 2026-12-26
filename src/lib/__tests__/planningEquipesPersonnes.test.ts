import { describe, expect, it } from "vitest";
import { equipeDansEtablissement, equipeSelonFiche, normaliserEquipesPersonnes } from "@/lib/planning/equipesPersonnes";

const admin = { id: "a", equipeMetier: null, equipesAccess: ["Salle"] };

describe("équipe d'une personne par établissement", () => {
  it("ne garde que des choix lisibles", () => {
    expect(normaliserEquipesPersonnes(null)).toEqual({});
    expect(normaliserEquipesPersonnes(["Salle"])).toEqual({});
    expect(normaliserEquipesPersonnes({ a: " Shop ", b: "", c: 3 })).toEqual({ a: "Shop" });
  });
  it("prend l'équipe du métier d'ici, sinon une équipe de la fiche qui existe ici", () => {
    expect(equipeSelonFiche({ id: "x", equipeMetier: "Cuisine", equipesAccess: ["Salle"] }, ["Cuisine", "Salle"])).toBe("Cuisine");
    expect(equipeSelonFiche({ id: "x", equipeMetier: null, equipesAccess: ["Salle", "Shop"] }, ["Cuisine", "Shop"])).toBe("Shop");
    expect(equipeSelonFiche(admin, ["Cuisine", "Shop"])).toBe("Salle");
    expect(equipeSelonFiche({ id: "x", equipeMetier: null, equipesAccess: null }, ["Cuisine"])).toBeNull();
  });
  it("le choix fait pour l'établissement passe devant, tant que l'équipe existe", () => {
    expect(equipeDansEtablissement(admin, { a: "Shop" }, ["Cuisine", "Shop"])).toBe("Shop");
    expect(equipeDansEtablissement(admin, { a: "Bar" }, ["Cuisine", "Shop"])).toBe("Salle");
    expect(equipeDansEtablissement(admin, {}, ["Cuisine", "Salle"])).toBe("Salle");
  });
});
