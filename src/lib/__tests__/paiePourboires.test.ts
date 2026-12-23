import { describe, expect, it } from "vitest";
import { feuillePourboires, moisEntier } from "@/lib/planning/paiePourboires";

describe("pourboires dans la paie", () => {
  it("reconnaît un mois entier, et lui seul", () => {
    expect(moisEntier("2026-12-01", "2026-12-31")).toBe("2026-12");
    expect(moisEntier("2028-02-01", "2028-02-29")).toBe("2028-02");
    expect(moisEntier("2026-12-01", "2026-12-11")).toBeNull();
    expect(moisEntier("2026-12-02", "2026-12-31")).toBeNull();
    expect(moisEntier("2026-11-01", "2026-12-31")).toBeNull();
  });
  it("feuille du classeur : une ligne par personne, total et pot", () => {
    const f = feuillePourboires("2026-12", { carte: 300, especes: 100, total: 400 }, [
      { nom: "Zola", prenom: "Émile", matricule: "00012", jours: 10, part: 250, ajustements: [{ montant: -50, motif: "Acompte" }], net: 200, exclu: false },
      { nom: "Abel", prenom: "Anne", matricule: null, jours: 6, part: 150, ajustements: [], net: 150, exclu: false },
      { nom: "Dupont", prenom: "Léa", matricule: "00003", jours: 4, part: 0, ajustements: [], net: 0, exclu: true },
    ]);
    expect(f[1]).toEqual(["ABEL", "Anne", null, 6, 150, null, null, 150]);
    expect(f[2]).toEqual(["DUPONT", "Léa", "00003", 0, 0, null, "Non compté ce mois", 0]);
    expect(f[3]).toEqual(["ZOLA", "Émile", "00012", 10, 250, -50, "Acompte", 200]);
    expect(f[4]).toEqual([null, "TOTAL", null, 16, 400, -50, null, 350]);
    expect(f[6][0]).toBe("Pot de 12/2026");
    expect(f[6][4]).toBe(400);
  });
});
