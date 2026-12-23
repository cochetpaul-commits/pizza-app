import { describe, expect, it } from "vitest";
import { avisPublication } from "../planning/publication";

describe("avis de publication du planning", () => {
  const semaine = [
    { id: "a", employe_id: "theo", statut: "brouillon" },
    { id: "b", employe_id: "theo", statut: "brouillon" },
    { id: "c", employe_id: "jacques", statut: "publié" },
    { id: "d", employe_id: "jacques", statut: "brouillon" },
    { id: "e", employe_id: "paul", statut: "publié" },
    { id: "f", employe_id: "ebrima", statut: "brouillon" },
  ];
  it("prévient seulement les personnes dont un shift vient d'être publié", () => {
    const avis = avisPublication(semaine, ["a", "b", "d"], "2026-12-14", "Bello Mio");
    expect(avis.map((a) => a.employe_id).sort()).toEqual(["jacques", "theo"]);
  });
  it("distingue une première publication d'une modification", () => {
    const avis = avisPublication(semaine, ["a", "b", "d"], "2026-12-14", "Bello Mio");
    const theo = avis.find((a) => a.employe_id === "theo")!;
    const jacques = avis.find((a) => a.employe_id === "jacques")!;
    expect(theo.titre).toBe("Ton planning est publié");
    expect(theo.corps).toBe("Bello Mio · semaine 51, du 14 décembre au 20 décembre : 2 shifts à voir.");
    expect(theo.lien).toBe("/mon-planning?semaine=2026-12-14");
    expect(jacques.titre).toBe("Ton planning a changé");
    expect(jacques.corps).toContain("1 shift modifié ou ajouté.");
  });
  it("ne prévient personne quand rien n'est publié", () => {
    expect(avisPublication(semaine, [], "2026-12-14", "Bello Mio")).toEqual([]);
  });
});
