import { describe, expect, it } from "vitest";
import { correspondRecherche } from "@/lib/planning/recherche";

describe("recherche d'une personne dans le planning", () => {
  it("ne filtre rien quand le champ est vide", () => {
    expect(correspondRecherche("Marie Dupont", "")).toBe(true);
    expect(correspondRecherche("Marie Dupont", "   ")).toBe(true);
  });
  it("ignore les accents, les majuscules et l'ordre des mots", () => {
    expect(correspondRecherche("Élodie Lefèvre", "elo")).toBe(true);
    expect(correspondRecherche("Élodie Lefèvre", "LEFEVRE é")).toBe(true);
    expect(correspondRecherche("Jean-Paul Martin", "paul")).toBe(true);
  });
  it("cherche au début des mots, et tous les mots tapés", () => {
    expect(correspondRecherche("Marie Dupont", "arie")).toBe(false);
    expect(correspondRecherche("Marie Dupont", "mar du")).toBe(true);
    expect(correspondRecherche("Marie Dupont", "mar le")).toBe(false);
  });
});
