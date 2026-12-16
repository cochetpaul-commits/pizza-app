import { describe, it, expect } from "vitest";
import { voitFournisseur } from "@/lib/commandeEquipe";

describe("voitFournisseur", () => {
  it("équipier salle : salle et les deux, pas la cuisine", () => {
    expect(voitFournisseur("equipier", ["Salle"], "salle")).toBe(true);
    expect(voitFournisseur("equipier", ["Salle"], "les_deux")).toBe(true);
    expect(voitFournisseur("equipier", ["Salle"], "cuisine")).toBe(false);
  });
  it("équipier cuisine : cuisine et les deux, pas la salle", () => {
    expect(voitFournisseur("equipier", ["Cuisine"], "cuisine")).toBe(true);
    expect(voitFournisseur("equipier", ["Cuisine"], "salle")).toBe(false);
  });
  it("managers, administrateurs, équipier sans équipe ou d'une autre équipe : tout", () => {
    expect(voitFournisseur("manager", ["Cuisine"], "salle")).toBe(true);
    expect(voitFournisseur("group_admin", ["Salle"], "cuisine")).toBe(true);
    expect(voitFournisseur("equipier", [], "cuisine")).toBe(true);
    expect(voitFournisseur("equipier", ["Shop"], "salle")).toBe(true);
    expect(voitFournisseur("equipier", ["Salle", "Cuisine"], "cuisine")).toBe(true);
  });
  it("fournisseur inconnu : visible", () => {
    expect(voitFournisseur("equipier", ["Salle"], null)).toBe(true);
  });
});
