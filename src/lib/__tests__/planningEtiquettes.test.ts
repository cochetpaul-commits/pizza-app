import { describe, expect, it } from "vitest";
import { basculerPersonne, etiquetteProposee, etiquettesPour, nomEtiquettePropre, problemeNomEtiquette } from "@/lib/planning/etiquettes";

const E = [
  { id: "pizza", nom: "Pizza", equipe: "Cuisine", couleur: "#c00", employes_ids: ["gwendal", "paul"] },
  { id: "chaud", nom: "Chaud", equipe: "Cuisine", couleur: "#a00", employes_ids: ["jacques"] },
  { id: "froid", nom: "Froid", equipe: "Cuisine", couleur: "#0aa", employes_ids: [] },
  { id: "bar", nom: "Bar", equipe: "Salle", couleur: "#70c" },
];

describe("étiquettes de service", () => {
  it("met les étiquettes de la personne en premier, puis celles de son équipe", () => {
    const r = etiquettesPour(E, "gwendal", "Cuisine");
    expect(r.siennes.map((e) => e.id)).toEqual(["pizza"]);
    expect(r.autres.map((e) => e.id)).toEqual(["chaud", "froid", "bar"]);
  });
  it("sans personne, range tout par équipe", () => {
    const r = etiquettesPour(E, null, "Salle");
    expect(r.siennes).toEqual([]);
    expect(r.autres[0].id).toBe("bar");
  });
  it("propose la dernière étiquette utilisée, sinon la seule rattachée", () => {
    expect(etiquetteProposee("froid", [E[0]])).toBe("froid");
    expect(etiquetteProposee("", [E[0]])).toBe("pizza");
    expect(etiquetteProposee("", [E[0], E[1]])).toBe("");
    expect(etiquetteProposee("", [])).toBe("");
  });
  it("refuse un nom vide, sans équipe ou déjà pris dans l'équipe", () => {
    expect(problemeNomEtiquette("  ", "Cuisine", E)).toMatch(/nom/);
    expect(problemeNomEtiquette("Labo", null, E)).toMatch(/personne/);
    expect(problemeNomEtiquette("pizza", "Cuisine", E)).toMatch(/déjà/);
    expect(problemeNomEtiquette("Pizza", "Salle", E)).toBeNull();
    expect(problemeNomEtiquette("Labo", "Cuisine", E)).toBeNull();
  });
  it("retire les émojis du nom", () => {
    expect(nomEtiquettePropre("Pizza 🍕🍕")).toBe("Pizza");
  });
  it("ajoute puis retire une personne", () => {
    expect(basculerPersonne(["a"], "b")).toEqual(["a", "b"]);
    expect(basculerPersonne(["a", "b"], "a")).toEqual(["b"]);
    expect(basculerPersonne(null, "a")).toEqual(["a"]);
  });
});
