import { describe, it, expect } from "vitest";
import { COLONNES_SYNTHESE, GROUPES_SYNTHESE, absencesHorsSynthese, feuillesComptables, heuresSupAuContrat, type LigneComptable } from "@/lib/planning/exportComptable";
import type { VariablesPaie } from "@/lib/planning/exportPaie";

const v = (o: Partial<VariablesPaie>): VariablesPaie => ({ employe_id: "e", nom: "", matricule: null, heures: 0, jours: 0, repas: 0, repasEstimes: false, autresRepas: 0, planifiees: 0, repasNature: {}, du: "2026-12-01", au: "2026-12-11", hs10: 0, hs20: 0, hs50: 0, comp10: 0, comp25: 0, manquantes: 0, absences: [], nuit: 0, nuitDetail: [], dimanches: [], feries: [], hs25: 0, points: [], lignes: [], ...o });
const f = (nom: string, prenom: string, heuresHebdo: number, o = {}) => ({ nom, prenom, siret: "91321738600014", contrat: "CDI", entree: "2026-03-02", sortie: null, poste: "Pizzaïolo", heuresHebdo, forfait: false, ...o });
const col = (libelle: string) => COLONNES_SYNTHESE.indexOf(libelle as (typeof COLONNES_SYNTHESE)[number]);

const lignes: LigneComptable[] = [
  { v: v({ matricule: "00001", heures: 80, planifiees: 80.5, jours: 9, manquantes: 1, repasNature: { AN: 17 } }), f: f("Tessier", "Jacques", 43) },
  { v: v({ matricule: "00046", heures: 73.42, planifiees: 73, jours: 9, hs20: 0.5, repasNature: { AN: 17 } }), f: f("Barbot", "Gwendal", 39) },
  { v: v({ matricule: "00043", heures: 63.58, planifiees: 67.5, jours: 9, manquantes: 2.33, repasNature: { AN: 16 }, absences: [{ type: "CP", libelle: "Congé payé", code: "AB-300", du: "2026-12-03", au: "2026-12-03", valeur: 0.5, unite: "jours" }] }), f: f("Jallow", "Ebrima", 39) },
  { v: v({ heures: 34.17, jours: 4, au: "2026-12-07", repasNature: { AN: 8 }, absences: [{ type: "absence_injustifiee", libelle: "Absence injustifiée", code: null, du: "2026-12-07", au: "2026-12-07", valeur: 5, unite: "heures" }, { type: "conge_special", libelle: "Autre congé", code: null, du: "2026-12-04", au: "2026-12-04", valeur: 7, unite: "heures" }] }), f: f("L'Affeach", "Mathieu", 39, { sortie: "2026-12-07" }) },
];

describe("export comptable au format de Combo", () => {
  it("reprend les colonnes et les groupes du classeur Combo", () => {
    expect(COLONNES_SYNTHESE).toHaveLength(69);
    expect(GROUPES_SYNTHESE.at(-1)).toEqual([65, 68, "Autres éléments variables"]);
    expect(col("Heures travaillées")).toBe(21); expect(col("Congé payé (j)")).toBe(33); expect(col("Repas: avantage en nature")).toBe(65);
  });
  it("calcule les heures supplémentaires comprises dans le contrat", () => {
    expect(heuresSupAuContrat(39)).toEqual({ mensuel: 169, s10: 17.33, s20: 0, s50: 0 });
    expect(heuresSupAuContrat(43)).toEqual({ mensuel: 186.33, s10: 17.33, s20: 17.33, s50: 0 });
    expect(heuresSupAuContrat(35)).toEqual({ mensuel: 151.67, s10: 0, s20: 0, s50: 0 });
  });
  it("écrit les éléments variables par personne, par ordre de nom, même sans matricule", () => {
    const { evp } = feuillesComptables(lignes);
    expect(evp[1]).toEqual(["BARBOT", "Gwendal", "00046", "Repas: avantage en nature", 17, "01/12/2026", "11/12/2026"]);
    expect(evp[2]).toEqual(["BARBOT", "Gwendal", "00046", "Heures supp. 20.0% (hors contrat)", 0.5, "01/12/2026", "11/12/2026"]);
    expect(evp.find((l) => l[0] === "L'AFFEACH")).toEqual(["L'AFFEACH", "Mathieu", null, "Repas: avantage en nature", 8, "01/12/2026", "07/12/2026"]);
    expect(evp.some((l) => String(l[3]).includes("manquantes"))).toBe(false);
  });
  it("écrit les absences avec leur rang et leur unité", () => {
    const { absences } = feuillesComptables(lignes);
    expect(absences).toContainEqual(["JALLOW", "Ebrima", "00043", "Congé payé", 1, "03/12/2026", "03/12/2026", 0.5, "jours"]);
    expect(absences).toContainEqual(["L'AFFEACH", "Mathieu", null, "Absence injustifiée - Non payé", 1, "07/12/2026", "07/12/2026", 5, "heures"]);
    expect(absencesHorsSynthese(lignes)).toEqual(["Autre congé"]);
  });
  it("remplit la synthèse et sa ligne de total, sans aucun salaire", () => {
    const { synthese } = feuillesComptables(lignes);
    expect(synthese[0][20]).toBe("Total heures");
    const tessier = synthese.find((l) => l[0] === "TESSIER")!;
    expect([tessier[9], tessier[10], tessier[11], tessier[12], tessier[20], tessier[21], tessier[22], tessier[23], tessier[65]]).toEqual([43, 186.33, 17.33, 17.33, 80.5, 80, 9, 1, 17]);
    expect([tessier[17], tessier[18], tessier[8]]).toEqual([null, null, null]);
    const jallow = synthese.find((l) => l[0] === "JALLOW")!;
    expect(jallow[33]).toBe(0.5);
    expect(synthese.find((l) => l[0] === "L'AFFEACH")![58]).toBe(5);
    const total = synthese.at(-1)!;
    expect(total[1]).toBe("TOTAL"); expect(total[21]).toBe(251.17); expect(total[65]).toBe(58); expect(total[9]).toBeNull();
  });
});
